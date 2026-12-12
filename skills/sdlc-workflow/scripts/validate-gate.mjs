#!/usr/bin/env node
/**
 * Deterministic SDLC phase gate validator (zero external dependencies).
 *
 * Usage:
 *   node validate-gate.mjs \
 *     --work-dir ".sdlc/2026-12-12-my-feature" \
 *     --phase <discover|plan|verify|security|review|ship> \
 *     [--repo .]
 *
 * Exit codes:
 *   0 = Gate passed
 *   1 = Gate failed (blocking errors printed as JSON)
 *   2 = Invalid CLI usage
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const DEFAULT_UI_EXTS = new Set([
  '.tsx',
  '.jsx',
  '.vue',
  '.svelte',
  '.html',
  '.htm',
  '.css',
  '.scss',
  '.sass',
  '.less',
  '.astro',
  '.dart',
  '.swift',
  '.ejs',
  '.hbs',
  '.twig',
  '.blade.php',
]);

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

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function readText(p) {
  return fs.readFile(p, 'utf8');
}

async function readJson(p) {
  return JSON.parse(await fs.readFile(p, 'utf8'));
}

function globToRegex(glob) {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '(?:.*/)?')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]');
  return new RegExp(`^${escaped}$`);
}

function getGitChangedFiles(repoRoot, cachedOnly = false) {
  try {
    const args = cachedOnly
      ? ['diff', '--cached', '--name-only']
      : ['status', '--porcelain', '-uall'];
    const out = execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (cachedOnly) {
      return out
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
    }
    return out
      .split('\n')
      .map((line) => line.slice(3).trim())
      .map((p) => (p.includes(' -> ') ? p.split(' -> ').pop().trim() : p))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function isUiFile(filePath, uiGlobs) {
  if (Array.isArray(uiGlobs) && uiGlobs.length > 0) {
    return uiGlobs.some((g) => globToRegex(g).test(filePath));
  }
  const ext = path.extname(filePath).toLowerCase();
  return DEFAULT_UI_EXTS.has(ext);
}

function extractAcceptanceCriteria(specText) {
  const matches = new Set();
  for (const m of specText.matchAll(/\b(AC-\d+)\b/g)) {
    matches.add(m[1]);
  }
  return [...matches].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)));
}

function extractFieldStatus(markdown, fieldRegex) {
  const m = markdown.match(fieldRegex);
  return m ? m[1].replace(/[`*]/g, '').trim() : null;
}

async function loadProjectConfig(repoRoot) {
  const cfgPath = path.join(repoRoot, '.sdlc', 'project.json');
  if (await fileExists(cfgPath)) {
    try {
      return await readJson(cfgPath);
    } catch {
      return null;
    }
  }
  return null;
}

async function validateDiscover(workDir, state, checks, errors) {
  const specPath = path.join(workDir, '01-spec.md');
  if (!(await fileExists(specPath))) {
    errors.push('Missing 01-spec.md');
    return;
  }
  const spec = await readText(specPath);
  const acs = extractAcceptanceCriteria(spec);
  if (acs.length === 0) {
    errors.push('01-spec.md must define at least one numbered Acceptance Criterion (e.g., AC-1)');
  } else {
    checks.push(`Found ${acs.length} Acceptance Criteria: ${acs.join(', ')}`);
  }
  if (typeof state.ui_impacted !== 'boolean') {
    errors.push('state.json must set boolean field "ui_impacted"');
  } else {
    checks.push(`state.json ui_impacted = ${state.ui_impacted}`);
  }
}

async function validatePlan(workDir, state, checks, errors) {
  const planPath = path.join(workDir, '02-plan.md');
  if (!(await fileExists(planPath))) {
    errors.push('Missing 02-plan.md');
    return;
  }
  const plan = await readText(planPath);
  if (!/verification matrix/i.test(plan)) {
    errors.push('02-plan.md must include a Verification Matrix section');
  } else {
    checks.push('02-plan.md includes Verification Matrix');
  }
  if (state.ui_impacted === true) {
    if (!/screenshot matrix/i.test(plan) || !/evidence\//i.test(plan)) {
      errors.push('ui_impacted is true, so 02-plan.md must define a UI Screenshot Matrix with evidence/ targets');
    } else {
      checks.push('02-plan.md includes UI Screenshot Matrix');
    }
  }
}

async function validateVerify(workDir, repoRoot, state, projectCfg, checks, errors) {
  const verifyPath = path.join(workDir, '04-verification.md');
  if (!(await fileExists(verifyPath))) {
    errors.push('Missing 04-verification.md');
    return;
  }
  const verifyText = await readText(verifyPath);

  const overallStatus = extractFieldStatus(
    verifyText,
    /Overall Status\*?\*?:\s*([^\n]+)/i
  );
  if (!overallStatus || overallStatus.toUpperCase() !== 'PASS') {
    errors.push(`04-verification.md Overall Status must be PASS (found: ${overallStatus || 'missing'})`);
  } else {
    checks.push('04-verification.md Overall Status = PASS');
  }

  // Cross-check all AC-N from 01-spec.md
  const specPath = path.join(workDir, '01-spec.md');
  if (await fileExists(specPath)) {
    const acs = extractAcceptanceCriteria(await readText(specPath));
    for (const ac of acs) {
      const lineRegex = new RegExp(`^.*\\b${ac}\\b.*$`, 'gm');
      const lines = verifyText.match(lineRegex);
      if (!lines || lines.length === 0) {
        errors.push(`Acceptance Criterion ${ac} from 01-spec.md is missing from 04-verification.md`);
      } else if (lines.some((l) => /\b(FAIL|BLOCKED)\b/i.test(l))) {
        errors.push(`Acceptance Criterion ${ac} is marked FAIL or BLOCKED in 04-verification.md`);
      }
    }
    if (acs.length > 0) {
      checks.push(`Cross-checked ${acs.length} Acceptance Criteria against 04-verification.md`);
    }
  }

  // Detect UI files in git diff even if state.json forgot ui_impacted
  const changedFiles = getGitChangedFiles(repoRoot, false);
  const uiGlobs = projectCfg?.ui?.fileGlobs || null;
  const touchedUiFiles = changedFiles.filter(
    (f) => !f.startsWith('.sdlc/') && isUiFile(f, uiGlobs)
  );
  const effectiveUiImpacted = state.ui_impacted === true || touchedUiFiles.length > 0;

  if (touchedUiFiles.length > 0 && state.ui_impacted !== true) {
    errors.push(
      `UI files were modified (${touchedUiFiles.slice(0, 5).join(', ')}), but state.json has ui_impacted != true`
    );
  }

  if (effectiveUiImpacted) {
    const evidenceDir = path.join(workDir, 'evidence');
    if (!(await fileExists(evidenceDir))) {
      errors.push('UI is impacted, but evidence/ directory is missing');
      return;
    }
    const entries = await fs.readdir(evidenceDir);
    const pngs = entries.filter((f) => f.toLowerCase().endsWith('.png'));
    if (pngs.length === 0) {
      errors.push('UI is impacted, but no .png screenshots were found in evidence/');
    } else {
      let validPngs = 0;
      for (const png of pngs) {
        const stat = await fs.stat(path.join(evidenceDir, png));
        if (stat.size === 0) {
          errors.push(`Screenshot evidence/${png} is empty (0 bytes)`);
        } else {
          validPngs++;
        }
      }
      if (validPngs > 0) {
        checks.push(`Found ${validPngs} non-empty PNG screenshot(s) in evidence/`);
      }
    }

    // Validate any .diagnostics.json files produced by capture-screenshots.mjs
    const diagFiles = entries.filter((f) => f.endsWith('.diagnostics.json'));
    for (const df of diagFiles) {
      const diag = await readJson(path.join(evidenceDir, df));
      if (Array.isArray(diag.consoleErrors) && diag.consoleErrors.length > 0) {
        errors.push(`evidence/${df} reported ${diag.consoleErrors.length} console error(s)`);
      }
      if (Array.isArray(diag.pageErrors) && diag.pageErrors.length > 0) {
        errors.push(`evidence/${df} reported ${diag.pageErrors.length} uncaught page error(s)`);
      }
      if (Array.isArray(diag.failedRequests) && diag.failedRequests.length > 0) {
        errors.push(`evidence/${df} reported ${diag.failedRequests.length} failed HTTP request(s)`);
      }
      if (diag.overflow && diag.overflow.horizontalOverflow === true) {
        errors.push(
          `evidence/${df} reported horizontal overflow (${diag.overflow.scrollWidth}px > ${diag.overflow.innerWidth}px)`
        );
      }
      if (diag.a11y && Number(diag.a11y.criticalCount || 0) > 0) {
        errors.push(
          `evidence/${df} reported ${diag.a11y.criticalCount} critical/serious accessibility violation(s) (${diag.a11y.engine || 'a11y'})`
        );
      }
      if (diag.baselineComparison && diag.baselineComparison.exceededThreshold === true) {
        errors.push(
          `evidence/${df} exceeded visual diff threshold (${diag.baselineComparison.diffPct ?? 'dimensions changed'}% > ${diag.baselineComparison.maxDiffPct}%)`
        );
      }
    }
    if (diagFiles.length > 0) {
      checks.push(`Checked ${diagFiles.length} browser diagnostics file(s)`);
    }
  }
}

async function validateSecurity(workDir, checks, errors) {
  const secPath = path.join(workDir, '04b-security.md');
  if (!(await fileExists(secPath))) {
    errors.push('Missing 04b-security.md');
    return;
  }
  const secText = await readText(secPath);
  const status = extractFieldStatus(secText, /Status\*?\*?:\s*([^\n]+)/i);
  if (!status || status.toUpperCase() !== 'PASS') {
    errors.push(`04b-security.md Status must be PASS (found: ${status || 'missing'})`);
  } else {
    checks.push('04b-security.md Status = PASS');
  }
}

function computeEffectiveRiskTier(state, changedFiles, projectCfg) {
  const highRiskGlobs = projectCfg?.riskPolicy?.highRiskGlobs || [];
  const touchedHighRisk = changedFiles.filter(
    (f) => !f.startsWith('.sdlc/') && highRiskGlobs.some((g) => globToRegex(g).test(f))
  );
  if (touchedHighRisk.length > 0) {
    return { tier: 'high', touchedHighRisk };
  }
  return { tier: state.risk_tier || 'medium', touchedHighRisk: [] };
}

async function validateReview(workDir, state, projectCfg, checks, errors) {
  const revPath = path.join(workDir, '05-review.md');
  if (!(await fileExists(revPath))) {
    errors.push('Missing 05-review.md');
    return;
  }
  const revText = await readText(revPath);
  const disposition = extractFieldStatus(revText, /Disposition\*?\*?:\s*([^\n]+)/i);
  if (!disposition || disposition.toLowerCase() !== 'approved') {
    errors.push(`05-review.md Disposition must be Approved (found: ${disposition || 'missing'})`);
  } else {
    checks.push('05-review.md Disposition = Approved');
  }

  if (projectCfg?.riskPolicy?.requireIndependentReview === true) {
    const builder = state.signoffs?.builder;
    const reviewer = state.signoffs?.reviewer;
    if (!builder || !reviewer) {
      errors.push('requireIndependentReview is enabled, but state.json is missing signoffs.builder or signoffs.reviewer');
    } else {
      const sameSession =
        builder.session_id && reviewer.session_id && builder.session_id === reviewer.session_id;
      const sameIdentity =
        !builder.session_id &&
        !reviewer.session_id &&
        builder.agent === reviewer.agent &&
        builder.model === reviewer.model;
      if (sameSession || sameIdentity) {
        errors.push('requireIndependentReview is enabled, but builder and reviewer sign-offs are not independent');
      } else {
        checks.push('Verified independent builder vs. reviewer sign-off');
      }
    }
  }
}

async function validateShip(workDir, repoRoot, state, projectCfg, riskInfo, checks, errors) {
  const shipPath = path.join(workDir, '06-ship.md');
  if (!(await fileExists(shipPath))) {
    errors.push('Missing 06-ship.md');
  } else {
    checks.push('06-ship.md exists');
  }

  await validateVerify(workDir, repoRoot, state, projectCfg, checks, errors);
  if (riskInfo.tier === 'high' && projectCfg?.riskPolicy?.requireSecurityOnHighRisk !== false) {
    checks.push(`High-risk tier enforced (${riskInfo.touchedHighRisk.slice(0, 3).join(', ') || 'state.risk_tier=high'}) — requiring security gate`);
    await validateSecurity(workDir, checks, errors);
  }
  await validateReview(workDir, state, projectCfg, checks, errors);

  const staged = getGitChangedFiles(repoRoot, true);
  const badSdlcStaged = staged.filter(
    (f) => f.startsWith('.sdlc/') && f !== '.sdlc/project.json'
  );
  if (badSdlcStaged.length > 0) {
    errors.push(
      `Ephemeral .sdlc/ work artifacts are staged for commit: ${badSdlcStaged.join(', ')}`
    );
  } else {
    checks.push('No ephemeral .sdlc/ artifacts staged for commit');
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const workDir = args['work-dir'] ? path.resolve(args['work-dir']) : null;
  const phase = args.phase ? String(args.phase).toLowerCase() : null;
  const repoRoot = args.repo ? path.resolve(args.repo) : process.cwd();

  const validPhases = new Set(['discover', 'plan', 'verify', 'security', 'review', 'ship']);
  if (!workDir || !phase || !validPhases.has(phase)) {
    console.error(
      'Usage: validate-gate.mjs --work-dir <path> --phase <discover|plan|verify|security|review|ship> [--repo <path>]'
    );
    process.exit(2);
  }

  const checks = [];
  const errors = [];

  const statePath = path.join(workDir, 'state.json');
  let state = {};
  if (!(await fileExists(statePath))) {
    errors.push('Missing state.json in work directory');
  } else {
    try {
      state = await readJson(statePath);
      checks.push(`Loaded state.json (work_id=${state.work_id || 'unknown'})`);
    } catch (err) {
      errors.push(`Invalid JSON in state.json: ${err.message}`);
    }
  }

  const projectCfg = await loadProjectConfig(repoRoot);
  if (projectCfg) {
    checks.push('Loaded .sdlc/project.json');
  }

  const changedFiles = getGitChangedFiles(repoRoot, false);
  const riskInfo = computeEffectiveRiskTier(state, changedFiles, projectCfg);

  if (errors.length === 0) {
    switch (phase) {
      case 'discover':
        await validateDiscover(workDir, state, checks, errors);
        break;
      case 'plan':
        await validatePlan(workDir, state, checks, errors);
        break;
      case 'verify':
        await validateVerify(workDir, repoRoot, state, projectCfg, checks, errors);
        break;
      case 'security':
        await validateSecurity(workDir, checks, errors);
        break;
      case 'review':
        await validateReview(workDir, state, projectCfg, checks, errors);
        break;
      case 'ship':
        await validateShip(workDir, repoRoot, state, projectCfg, riskInfo, checks, errors);
        break;
    }
  }

  const passed = errors.length === 0;
  console.log(JSON.stringify({ gate: phase, risk_tier: riskInfo.tier, passed, checks, errors }, null, 2));
  process.exit(passed ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
