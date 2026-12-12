#!/usr/bin/env node
/**
 * Harness-agnostic headless screenshot + diagnostics + A11y + visual diff script.
 * Used as Tier 2 fallback by `sdlc-verify` when no native/MCP browser tool is available.
 *
 * Single-shot usage:
 *   node capture-screenshots.mjs \
 *     --url "http://localhost:3000" \
 *     --out ".sdlc/work-id/evidence/01-desktop.png" \
 *     --viewport "1440x900" \
 *     [--project-config ".sdlc/project.json"] \
 *     [--storage-state ".sdlc/auth-state.json"] \
 *     [--header "Authorization: Bearer ..."] \
 *     [--baseline ".sdlc/work-id/evidence/00-before.png"] \
 *     [--max-diff-pct 1.0] \
 *     [--check-a11y] \
 *     [--wait-ms 500] \
 *     [--wait-selector "#app"] \
 *     [--click "button.submit"] \
 *     [--full-page] \
 *     [--fail-on-errors]
 *
 * Batch usage:
 *   node capture-screenshots.mjs --config shots.json [--project-config .sdlc/project.json] [--check-a11y] [--fail-on-errors]
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

function parseArgs(argv) {
  const args = { headers: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (key === 'header' && next && !next.startsWith('--')) {
      args.headers.push(next);
      i++;
    } else if (!next || next.startsWith('--')) {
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

function parseHeaders(headerList) {
  const result = {};
  for (const raw of headerList || []) {
    const idx = raw.indexOf(':');
    if (idx === -1) continue;
    const name = raw.slice(0, idx).trim();
    const value = raw.slice(idx + 1).trim();
    if (name) result[name] = value;
  }
  return result;
}

function readPngDimensions(buf) {
  if (buf.length < 24 || buf.toString('ascii', 12, 16) !== 'IHDR') {
    return null;
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

async function compareWithBaseline(outPath, baselinePath, maxDiffPct = null) {
  const resolvedBaseline = path.resolve(baselinePath);
  const [currentBuf, baselineBuf] = await Promise.all([
    fs.readFile(outPath),
    fs.readFile(resolvedBaseline),
  ]);
  const currentHash = crypto.createHash('sha256').update(currentBuf).digest('hex');
  const baselineHash = crypto.createHash('sha256').update(baselineBuf).digest('hex');
  const currentDims = readPngDimensions(currentBuf);
  const baselineDims = readPngDimensions(baselineBuf);
  const dimensionsChanged =
    Boolean(currentDims && baselineDims) &&
    (currentDims.width !== baselineDims.width || currentDims.height !== baselineDims.height);

  let diffPixels = null;
  let diffPct = null;
  let diffImagePath = null;

  // Optional pixel-level diff if `pngjs` and `pixelmatch` are installed in the project
  if (currentHash !== baselineHash && !dimensionsChanged && currentDims) {
    try {
      const [{ PNG }, { default: pixelmatch }] = await Promise.all([
        import('pngjs'),
        import('pixelmatch'),
      ]);
      const imgA = PNG.sync.read(baselineBuf);
      const imgB = PNG.sync.read(currentBuf);
      const diff = new PNG({ width: imgA.width, height: imgA.height });
      diffPixels = pixelmatch(imgA.data, imgB.data, diff.data, imgA.width, imgA.height, {
        threshold: 0.1,
      });
      diffPct = Math.round((diffPixels / (imgA.width * imgA.height)) * 10000) / 100;
      diffImagePath = `${outPath}.diff.png`;
      await fs.writeFile(diffImagePath, PNG.sync.write(diff));
    } catch {
      // Optional deps not installed; fall back to hash + dimension comparison
    }
  } else if (currentHash === baselineHash) {
    diffPixels = 0;
    diffPct = 0;
  }

  const threshold = maxDiffPct !== null && maxDiffPct !== undefined ? Number(maxDiffPct) : null;
  const exceededThreshold =
    threshold !== null &&
    (dimensionsChanged || (diffPct !== null && diffPct > threshold));

  return {
    baselinePath: resolvedBaseline,
    identical: currentHash === baselineHash,
    currentBytes: currentBuf.length,
    baselineBytes: baselineBuf.length,
    byteDelta: currentBuf.length - baselineBuf.length,
    currentDims,
    baselineDims,
    dimensionsChanged,
    diffPixels,
    diffPct,
    diffImagePath,
    maxDiffPct: threshold,
    exceededThreshold,
  };
}

async function runA11yAudit(page) {
  // Try axe-core if installed in the workspace
  try {
    const axeMod = await import('axe-core');
    const source = axeMod.source || axeMod.default?.source;
    if (source) {
      await page.addScriptTag({ content: source });
      const results = await page.evaluate(async () => {
        // eslint-disable-next-line no-undef
        return window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] });
      });
      const violations = (results.violations || []).map((v) => ({
        id: v.id,
        impact: v.impact || 'moderate',
        description: v.help || v.description,
        nodes: (v.nodes || []).length,
      }));
      const criticalCount = violations.filter((v) =>
        ['critical', 'serious'].includes(String(v.impact).toLowerCase())
      ).length;
      return { engine: 'axe-core', criticalCount, totalViolations: violations.length, violations };
    }
  } catch {
    // Fall back to built-in zero-dependency WCAG checks
  }

  const builtin = await page.evaluate(() => {
    const violations = [];
    if (!document.documentElement.getAttribute('lang')) {
      violations.push({ id: 'html-has-lang', impact: 'serious', description: '<html> element missing lang attribute', nodes: 1 });
    }
    const imgsMissingAlt = [...document.querySelectorAll('img')].filter(
      (img) =>
        img.getAttribute('aria-hidden') !== 'true' &&
        img.getAttribute('role') !== 'presentation' &&
        img.getAttribute('alt') === null
    );
    if (imgsMissingAlt.length > 0) {
      violations.push({ id: 'image-alt', impact: 'critical', description: '<img> missing alt attribute', nodes: imgsMissingAlt.length });
    }
    const unnamedButtons = [...document.querySelectorAll('button, [role="button"]')].filter((btn) => {
      if (btn.getAttribute('aria-hidden') === 'true') return false;
      const name =
        (btn.textContent || '').trim() ||
        btn.getAttribute('aria-label') ||
        btn.getAttribute('aria-labelledby') ||
        btn.getAttribute('title');
      return !name;
    });
    if (unnamedButtons.length > 0) {
      violations.push({ id: 'button-name', impact: 'critical', description: 'Interactive button missing accessible name', nodes: unnamedButtons.length });
    }
    const unlabeledInputs = [...document.querySelectorAll('input:not([type="hidden"]), select, textarea')].filter((el) => {
      if (el.getAttribute('aria-hidden') === 'true') return false;
      const id = el.getAttribute('id');
      const hasForLabel = id && document.querySelector(`label[for="${CSS.escape(id)}"]`);
      const hasWrappingLabel = Boolean(el.closest('label'));
      const hasAria = Boolean(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title'));
      return !hasForLabel && !hasWrappingLabel && !hasAria;
    });
    if (unlabeledInputs.length > 0) {
      violations.push({ id: 'label', impact: 'critical', description: 'Form control missing accessible label', nodes: unlabeledInputs.length });
    }
    const idCounts = new Map();
    for (const el of document.querySelectorAll('[id]')) {
      const id = el.getAttribute('id');
      if (id) idCounts.set(id, (idCounts.get(id) || 0) + 1);
    }
    const dupIds = [...idCounts.values()].filter((c) => c > 1).length;
    if (dupIds > 0) {
      violations.push({ id: 'duplicate-id', impact: 'serious', description: 'Duplicate id attributes found in DOM', nodes: dupIds });
    }
    return violations;
  });

  const criticalCount = builtin.filter((v) =>
    ['critical', 'serious'].includes(String(v.impact).toLowerCase())
  ).length;
  return { engine: 'builtin', criticalCount, totalViolations: builtin.length, violations: builtin };
}

async function loadProjectAuth(projectConfigPath) {
  if (!projectConfigPath) return { storageState: null, extraHTTPHeaders: {} };
  const resolved = path.resolve(projectConfigPath);
  const cfg = JSON.parse(await fs.readFile(resolved, 'utf8'));
  const auth = cfg?.ui?.auth || {};
  let storageState = null;
  let extraHTTPHeaders = {};

  if (auth.mode === 'storageState' && auth.storageStatePath) {
    storageState = path.resolve(path.dirname(resolved), '..', auth.storageStatePath);
  }
  if (auth.mode === 'headers' && auth.headersEnvVar) {
    const raw = process.env[auth.headersEnvVar];
    if (raw) {
      extraHTTPHeaders = JSON.parse(raw);
    }
  }
  return {
    storageState,
    extraHTTPHeaders,
    defaultViewport: cfg?.ui?.defaultViewports?.[0] || '1440x900',
  };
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

async function captureShot(browser, shot, defaults) {
  const viewport = parseViewport(shot.viewport || defaults.defaultViewport || '1440x900');
  const contextOpts = { viewport };

  const storageState = shot.storageState || defaults.storageState;
  if (storageState) {
    contextOpts.storageState = path.resolve(storageState);
  }

  const mergedHeaders = {
    ...(defaults.extraHTTPHeaders || {}),
    ...(shot.headers || {}),
  };
  if (Object.keys(mergedHeaders).length > 0) {
    contextOpts.extraHTTPHeaders = mergedHeaders;
  }

  const context = await browser.newContext(contextOpts);
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400) failedRequests.push({ url: res.url(), status: res.status() });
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

  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const innerWidth = window.innerWidth;
    const scrollWidth = doc.scrollWidth;
    let overflowingElements = 0;
    if (scrollWidth > innerWidth) {
      for (const el of document.querySelectorAll('body *')) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.right > innerWidth + 1) overflowingElements++;
      }
    }
    return {
      innerWidth,
      scrollWidth,
      overflowPx: Math.max(0, scrollWidth - innerWidth),
      horizontalOverflow: scrollWidth > innerWidth + 1,
      overflowingElements,
    };
  });

  const a11y = defaults.checkA11y || shot.checkA11y ? await runA11yAudit(page) : null;

  const outPath = path.resolve(shot.out);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await page.screenshot({ path: outPath, fullPage: Boolean(shot.fullPage) });

  let baselineComparison = null;
  if (shot.baseline) {
    baselineComparison = await compareWithBaseline(
      outPath,
      shot.baseline,
      shot.maxDiffPct ?? defaults.maxDiffPct
    );
  }

  const diagnostics = {
    url: shot.url,
    out: outPath,
    viewport,
    capturedAt: new Date().toISOString(),
    consoleErrors,
    pageErrors,
    failedRequests,
    overflow,
    a11y,
    baselineComparison,
  };

  const diagPath = `${outPath}.diagnostics.json`;
  await fs.writeFile(diagPath, JSON.stringify(diagnostics, null, 2), 'utf8');
  await context.close();

  return diagnostics;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      'Usage: capture-screenshots.mjs --url <url> --out <file.png> [--viewport 1440x900] ' +
        '[--project-config .sdlc/project.json] [--storage-state file.json] ' +
        '[--header "Key: Value"] [--baseline before.png] [--max-diff-pct 1.0] ' +
        '[--check-a11y] [--fail-on-errors] | --config <shots.json>'
    );
    process.exit(0);
  }

  const projectDefaults = await loadProjectAuth(args['project-config']);
  const defaults = {
    storageState: args['storage-state'] || projectDefaults.storageState,
    extraHTTPHeaders: {
      ...projectDefaults.extraHTTPHeaders,
      ...parseHeaders(args.headers),
    },
    defaultViewport: projectDefaults.defaultViewport || '1440x900',
    checkA11y: Boolean(args['check-a11y']),
    maxDiffPct: args['max-diff-pct'] !== undefined ? Number(args['max-diff-pct']) : null,
  };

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
        viewport: args.viewport || defaults.defaultViewport,
        waitMs: args['wait-ms'] ? Number(args['wait-ms']) : 300,
        waitSelector: args['wait-selector'] || undefined,
        click: args.click || undefined,
        fullPage: Boolean(args['full-page']),
        baseline: args.baseline || undefined,
        maxDiffPct: defaults.maxDiffPct,
        checkA11y: defaults.checkA11y,
      },
    ];
  } else {
    console.error(
      'Usage: capture-screenshots.mjs --url <url> --out <file.png> [--viewport 1440x900] | --config <shots.json>'
    );
    process.exit(1);
  }

  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({ headless: true });

  let hasErrors = false;
  try {
    for (const shot of shots) {
      const diag = await captureShot(browser, shot, defaults);
      const shotFailed =
        diag.consoleErrors.length > 0 ||
        diag.pageErrors.length > 0 ||
        diag.failedRequests.length > 0 ||
        diag.overflow.horizontalOverflow ||
        Boolean(diag.a11y && diag.a11y.criticalCount > 0) ||
        Boolean(diag.baselineComparison && diag.baselineComparison.exceededThreshold);
      if (shotFailed) hasErrors = true;

      console.log(
        JSON.stringify({
          out: diag.out,
          consoleErrors: diag.consoleErrors.length,
          pageErrors: diag.pageErrors.length,
          failedRequests: diag.failedRequests.length,
          horizontalOverflow: diag.overflow.horizontalOverflow,
          a11yCritical: diag.a11y ? diag.a11y.criticalCount : null,
          diffPct: diag.baselineComparison ? diag.baselineComparison.diffPct : null,
          exceededThreshold: diag.baselineComparison ? diag.baselineComparison.exceededThreshold : null,
        })
      );
    }
  } finally {
    await browser.close();
  }

  if (args['fail-on-errors'] && hasErrors) {
    process.exit(3);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
