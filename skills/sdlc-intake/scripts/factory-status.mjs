#!/usr/bin/env node
/**
 * Multi-Repo Agentic Software Factory Control Plane CLI (zero dependencies).
 *
 * Commands:
 *   status   [--repos path1,path2] [--scan-dir dir] [--json]
 *   approve  --repo <path> --work-id <id> --gate <discover|plan|ship>
 *   reject   --repo <path> --work-id <id> --gate <discover|plan|ship> --reason "..."
 *   metrics  [--repos path1,path2] [--scan-dir dir] [--json]
 */

import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }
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

async function readJsonSafe(p, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(p, 'utf8'));
  } catch {
    return fallback;
  }
}

async function discoverRepos(args) {
  const repos = new Set();
  if (args.repos) {
    for (const r of String(args.repos).split(',').map((s) => s.trim()).filter(Boolean)) {
      repos.add(path.resolve(r));
    }
  }
  if (args['scan-dir']) {
    const root = path.resolve(args['scan-dir']);
    async function walk(dir, depth) {
      if (depth > 2) return;
      if (
        (await fileExists(path.join(dir, '.sdlc'))) ||
        (await fileExists(path.join(dir, '.sdlc-worktrees')))
      ) {
        repos.add(dir);
        return;
      }
      let entries = [];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of entries) {
        if (!ent.isDirectory() || ent.name.startsWith('.') || ent.name === 'node_modules') continue;
        await walk(path.join(dir, ent.name), depth + 1);
      }
    }
    await walk(root, 0);
  }
  if (repos.size === 0) {
    repos.add(path.resolve(args.repo || process.cwd()));
  }
  return [...repos].sort();
}

function getPendingGate(state) {
  if (!state) return null;
  if (state.status !== 'awaiting_approval') return null;
  if (state.current_phase === 'discover' && !state.gates?.discover_approved) return 'discover';
  if (state.current_phase === 'plan' && !state.gates?.plan_approved) return 'plan';
  if (state.current_phase === 'ship' && !state.gates?.ship_confirmed) return 'ship';
  return state.current_phase || null;
}

async function collectRepoItems(repoRoot) {
  const items = [];
  const seen = new Set();
  const repoName = path.basename(repoRoot);

  // 1. Scan active worktrees
  const wtBase = path.join(repoRoot, '.sdlc-worktrees');
  if (await fileExists(wtBase)) {
    const entries = await fs.readdir(wtBase, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const statePath = path.join(wtBase, ent.name, '.sdlc', ent.name, 'state.json');
      const state = await readJsonSafe(statePath);
      if (!state) continue;
      seen.add(ent.name);
      items.push({
        repo: repoName,
        repo_path: repoRoot,
        work_id: state.work_id || ent.name,
        title: state.title || ent.name,
        work_type: state.work_type || 'unknown',
        risk_tier: state.risk_tier || 'medium',
        current_phase: state.current_phase || 'unknown',
        status: state.status || 'unknown',
        pending_gate: getPendingGate(state),
        port: state.port ?? null,
        loop_count: Number(state.loop_count || 0),
        location: 'worktree',
        state_path: statePath,
      });
    }
  }

  // 2. Scan main workspace .sdlc/<work-id> folders
  const sdlcBase = path.join(repoRoot, '.sdlc');
  if (await fileExists(sdlcBase)) {
    const entries = await fs.readdir(sdlcBase, { withFileTypes: true });
    for (const ent of entries) {
      if (!ent.isDirectory() || seen.has(ent.name)) continue;
      const statePath = path.join(sdlcBase, ent.name, 'state.json');
      const state = await readJsonSafe(statePath);
      if (!state) continue;
      items.push({
        repo: repoName,
        repo_path: repoRoot,
        work_id: state.work_id || ent.name,
        title: state.title || ent.name,
        work_type: state.work_type || 'unknown',
        risk_tier: state.risk_tier || 'medium',
        current_phase: state.current_phase || 'unknown',
        status: state.status || 'unknown',
        pending_gate: getPendingGate(state),
        port: state.port ?? null,
        loop_count: Number(state.loop_count || 0),
        location: 'workspace',
        state_path: statePath,
      });
    }
  }

  return items;
}

async function resolveStatePath(repoRoot, workId) {
  const wtState = path.join(repoRoot, '.sdlc-worktrees', workId, '.sdlc', workId, 'state.json');
  if (await fileExists(wtState)) return wtState;
  const wsState = path.join(repoRoot, '.sdlc', workId, 'state.json');
  if (await fileExists(wsState)) return wsState;
  throw new Error(`Could not find state.json for work_id "${workId}" in ${repoRoot}`);
}

function formatTable(items) {
  if (items.length === 0) return 'No active SDLC work items found.';
  const headers = ['REPO', 'WORK_ID', 'TYPE', 'RISK', 'PHASE', 'STATUS', 'GATE', 'PORT', 'LOOPS'];
  const rows = items.map((i) => [
    i.repo,
    i.work_id,
    i.work_type,
    i.risk_tier,
    i.current_phase,
    i.status,
    i.pending_gate || '-',
    i.port ?? '-',
    String(i.loop_count),
  ]);
  const widths = headers.map((h, idx) =>
    Math.max(h.length, ...rows.map((r) => String(r[idx]).length))
  );
  const fmt = (row) => row.map((cell, idx) => String(cell).padEnd(widths[idx])).join('  ');
  return [fmt(headers), fmt(widths.map((w) => '-'.repeat(w))), ...rows.map(fmt)].join('\n');
}

async function cmdStatus(args) {
  const repos = await discoverRepos(args);
  const all = [];
  for (const r of repos) {
    all.push(...(await collectRepoItems(r)));
  }
  if (args.json) {
    console.log(JSON.stringify({ repos_scanned: repos.length, count: all.length, items: all }, null, 2));
  } else {
    console.log(formatTable(all));
  }
}

async function cmdApproveOrReject(args, approve) {
  const repoRoot = path.resolve(args.repo || process.cwd());
  const workId = args['work-id'];
  const gate = String(args.gate || '').toLowerCase();
  const gateFieldMap = {
    discover: 'discover_approved',
    plan: 'plan_approved',
    ship: 'ship_confirmed',
  };
  if (!workId || !gateFieldMap[gate]) {
    throw new Error('Usage: factory-status.mjs <approve|reject> --repo <path> --work-id <id> --gate <discover|plan|ship> [--reason "..."]');
  }

  const statePath = await resolveStatePath(repoRoot, workId);
  const state = JSON.parse(await fs.readFile(statePath, 'utf8'));
  state.gates = state.gates || {};
  state.gates[gateFieldMap[gate]] = approve;
  state.updated_at = new Date().toISOString();

  if (approve) {
    state.status = 'in_progress';
  } else {
    state.status = 'changes_requested';
    state.gate_feedback = state.gate_feedback || [];
    state.gate_feedback.push({
      gate,
      reason: args.reason || 'Revisions requested',
      at: state.updated_at,
    });
  }

  await fs.writeFile(statePath, JSON.stringify(state, null, 2), 'utf8');
  console.log(
    JSON.stringify(
      {
        action: approve ? 'approved' : 'rejected',
        work_id: workId,
        gate,
        status: state.status,
        state_path: statePath,
        resume_hint: approve
          ? `node ${path.join(path.dirname(fileURLToPath(import.meta.url)), 'factory-runner.mjs')} --repo "${repoRoot}" --resume --work-id "${workId}"`
          : null,
      },
      null,
      2
    )
  );
}

async function cmdMetrics(args) {
  const repos = await discoverRepos(args);
  const entries = [];
  for (const r of repos) {
    const histPath = path.join(r, '.sdlc', 'history.jsonl');
    if (!(await fileExists(histPath))) continue;
    const raw = await fs.readFile(histPath, 'utf8');
    for (const line of raw.split('\n').map((l) => l.trim()).filter(Boolean)) {
      try {
        entries.push({ repo: path.basename(r), ...JSON.parse(line) });
      } catch {
        // skip malformed line
      }
    }
  }

  const total = entries.length;
  const shipped = entries.filter((e) => e.outcome === 'shipped').length;
  const firstPass = entries.filter((e) => e.outcome === 'shipped' && Number(e.loop_count || 0) === 0).length;
  const avgLoops = total ? Math.round((entries.reduce((s, e) => s + Number(e.loop_count || 0), 0) / total) * 100) / 100 : 0;
  const defects = { verify: 0, security: 0, review: 0 };
  const byRepo = {};
  for (const e of entries) {
    defects.verify += Number(e.defects_caught_by?.verify || 0);
    defects.security += Number(e.defects_caught_by?.security || 0);
    defects.review += Number(e.defects_caught_by?.review || 0);
    byRepo[e.repo] = (byRepo[e.repo] || 0) + 1;
  }

  const summary = {
    repos_scanned: repos.length,
    total_runs: total,
    shipped_count: shipped,
    shipped_rate_pct: total ? Math.round((shipped / total) * 1000) / 10 : 0,
    first_pass_rate_pct: total ? Math.round((firstPass / total) * 1000) / 10 : 0,
    avg_loops: avgLoops,
    defects_caught_by: defects,
    runs_by_repo: byRepo,
  };

  console.log(JSON.stringify(summary, null, 2));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'status';

  switch (cmd) {
    case 'status':
      await cmdStatus(args);
      break;
    case 'approve':
      await cmdApproveOrReject(args, true);
      break;
    case 'reject':
      await cmdApproveOrReject(args, false);
      break;
    case 'metrics':
      await cmdMetrics(args);
      break;
    default:
      console.error(
        'Usage: factory-status.mjs <status|approve|reject|metrics> [--repos a,b] [--scan-dir dir] [--repo .] [--work-id id] [--gate discover|plan|ship]'
      );
      process.exit(2);
  }
}

const isDirectRun =
  process.argv[1] &&
  realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);

if (isDirectRun) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
