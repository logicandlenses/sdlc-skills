#!/usr/bin/env node
/**
 * SDLC Factory Telemetry Recorder & Aggregator (zero dependencies).
 *
 * Commands:
 *   record  --repo . --work-dir ".sdlc/<work-id>" [--outcome shipped|aborted|rolled_back]
 *   summary --repo . [--last 20]
 */

import fs from 'node:fs/promises';
import path from 'node:path';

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

async function cmdRecord(args, repoRoot) {
  const workDir = args['work-dir'] ? path.resolve(args['work-dir']) : null;
  if (!workDir) throw new Error('Missing required --work-dir <path>');

  const state = JSON.parse(await fs.readFile(path.join(workDir, 'state.json'), 'utf8'));
  const finishedAt = new Date().toISOString();
  const startedAt = state.metrics?.started_at || state.created_at || finishedAt;
  const durationMinutes = Math.max(
    0,
    Math.round(((Date.parse(finishedAt) - Date.parse(startedAt)) / 60000) * 10) / 10
  );

  const entry = {
    work_id: state.work_id || path.basename(workDir),
    work_type: state.work_type || 'unknown',
    risk_tier: state.risk_tier || 'medium',
    ui_impacted: Boolean(state.ui_impacted),
    loop_count: Number(state.loop_count || 0),
    defects_caught_by: state.metrics?.defects_caught_by || { verify: 0, security: 0, review: 0 },
    signoffs: Object.keys(state.signoffs || {}),
    outcome: args.outcome || (state.status === 'completed' ? 'shipped' : state.status || 'shipped'),
    duration_minutes: durationMinutes,
    recorded_at: finishedAt,
  };

  const historyPath = path.join(repoRoot, '.sdlc', 'history.jsonl');
  await fs.mkdir(path.dirname(historyPath), { recursive: true });
  await fs.appendFile(historyPath, `${JSON.stringify(entry)}\n`, 'utf8');

  console.log(JSON.stringify({ recorded: true, historyPath, entry }, null, 2));
}

async function cmdSummary(args, repoRoot) {
  const historyPath = path.join(repoRoot, '.sdlc', 'history.jsonl');
  let lines = [];
  try {
    const raw = await fs.readFile(historyPath, 'utf8');
    lines = raw.split('\n').map((l) => l.trim()).filter(Boolean);
  } catch {
    console.log(JSON.stringify({ total_runs: 0, message: 'No .sdlc/history.jsonl found.' }, null, 2));
    return;
  }

  const lastN = Number(args.last || 20);
  const entries = lines.slice(-lastN).map((l) => JSON.parse(l));
  const total = entries.length;
  const shipped = entries.filter((e) => e.outcome === 'shipped').length;
  const firstPass = entries.filter((e) => e.outcome === 'shipped' && Number(e.loop_count || 0) === 0).length;
  const avgLoops = total ? Math.round((entries.reduce((s, e) => s + Number(e.loop_count || 0), 0) / total) * 100) / 100 : 0;

  const defects = { verify: 0, security: 0, review: 0 };
  const byRisk = {};
  const byType = {};

  for (const e of entries) {
    defects.verify += Number(e.defects_caught_by?.verify || 0);
    defects.security += Number(e.defects_caught_by?.security || 0);
    defects.review += Number(e.defects_caught_by?.review || 0);
    byRisk[e.risk_tier || 'unknown'] = (byRisk[e.risk_tier || 'unknown'] || 0) + 1;
    byType[e.work_type || 'unknown'] = (byType[e.work_type || 'unknown'] || 0) + 1;
  }

  console.log(
    JSON.stringify(
      {
        total_runs: total,
        shipped_count: shipped,
        shipped_rate_pct: total ? Math.round((shipped / total) * 1000) / 10 : 0,
        first_pass_rate_pct: total ? Math.round((firstPass / total) * 1000) / 10 : 0,
        avg_loops: avgLoops,
        defects_caught_by: defects,
        by_risk_tier: byRisk,
        by_work_type: byType,
      },
      null,
      2
    )
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  const repoRoot = args.repo ? path.resolve(args.repo) : process.cwd();

  switch (cmd) {
    case 'record':
      await cmdRecord(args, repoRoot);
      break;
    case 'summary':
      await cmdSummary(args, repoRoot);
      break;
    default:
      console.error('Usage: factory-metrics.mjs <record|summary> --repo . [--work-dir <path>] [--last 20]');
      process.exit(2);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
