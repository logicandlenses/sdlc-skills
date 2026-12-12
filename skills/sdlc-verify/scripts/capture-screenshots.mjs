#!/usr/bin/env node
/**
 * Harness-agnostic headless screenshot + console/network diagnostics capture script.
 * Used as Tier 2 fallback by `sdlc-verify` when no native/MCP browser tool is available.
 *
 * Single-shot usage:
 *   node capture-screenshots.mjs \
 *     --url "http://localhost:3000" \
 *     --out ".sdlc/work-id/evidence/01-desktop.png" \
 *     --viewport "1440x900" \
 *     [--wait-ms 500] \
 *     [--wait-selector "#app"] \
 *     [--click "button.submit"] \
 *     [--full-page]
 *
 * Batch usage:
 *   node capture-screenshots.mjs --config shots.json
 *   where shots.json is:
 *   [
 *     { "url": "http://localhost:3000", "out": "evidence/01-desktop.png", "viewport": "1440x900", "fullPage": true },
 *     { "url": "http://localhost:3000", "out": "evidence/02-mobile.png", "viewport": "375x812", "click": "button#menu" }
 *   ]
 */

import fs from 'node:fs/promises';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

function parseViewport(raw = '1440x900') {
  const match = String(raw).match(/^(\d+)x(\d+)$/i);
  if (!match) {
    throw new Error(`Invalid viewport "${raw}". Expected "<width>x<height>", e.g. "1440x900".`);
  }
  return { width: Number(match[1]), height: Number(match[2]) };
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    try {
      return await import('playwright-core');
    } catch {
      console.error(
        'ERROR: Neither "playwright" nor "playwright-core" could be imported.\n' +
          'Install Playwright (e.g., `npm i -D playwright && npx playwright install chromium`) ' +
          'or run with a harness that provides browser automation.'
      );
      process.exit(2);
    }
  }
}

async function captureShot(browser, shot) {
  const viewport = parseViewport(shot.viewport || '1440x900');
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push({ url: res.url(), status: res.status() });
    }
  });

  await page.goto(shot.url, { waitUntil: 'networkidle', timeout: shot.timeoutMs || 30000 });

  if (shot.waitSelector) {
    await page.waitForSelector(shot.waitSelector, { timeout: shot.timeoutMs || 15000 });
  }
  if (shot.click) {
    await page.click(shot.click);
  }
  if (shot.waitMs) {
    await page.waitForTimeout(Number(shot.waitMs));
  }

  const outPath = path.resolve(shot.out);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await page.screenshot({ path: outPath, fullPage: Boolean(shot.fullPage) });

  const diagnostics = {
    url: shot.url,
    out: outPath,
    viewport,
    capturedAt: new Date().toISOString(),
    consoleErrors,
    pageErrors,
    failedRequests,
  };

  const diagPath = `${outPath}.diagnostics.json`;
  await fs.writeFile(diagPath, JSON.stringify(diagnostics, null, 2), 'utf8');
  await context.close();

  return diagnostics;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let shots = [];

  if (args.config) {
    const raw = await fs.readFile(path.resolve(args.config), 'utf8');
    shots = JSON.parse(raw);
    if (!Array.isArray(shots) || shots.length === 0) {
      throw new Error('Config file must contain a non-empty JSON array of shot definitions.');
    }
  } else if (args.url && args.out) {
    shots = [
      {
        url: args.url,
        out: args.out,
        viewport: args.viewport || '1440x900',
        waitMs: args['wait-ms'] ? Number(args['wait-ms']) : 300,
        waitSelector: args['wait-selector'] || undefined,
        click: args.click || undefined,
        fullPage: Boolean(args['full-page']),
      },
    ];
  } else {
    console.error('Usage: capture-screenshots.mjs --url <url> --out <file.png> [--viewport 1440x900] | --config <shots.json>');
    process.exit(1);
  }

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ headless: true });

  try {
    const results = [];
    for (const shot of shots) {
      const diag = await captureShot(browser, shot);
      results.push(diag);
      console.log(
        JSON.stringify({
          out: diag.out,
          consoleErrors: diag.consoleErrors.length,
          pageErrors: diag.pageErrors.length,
          failedRequests: diag.failedRequests.length,
        })
      );
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
