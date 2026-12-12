#!/usr/bin/env node
/**
 * Harness-Agnostic Agentic Software Factory Runner (zero dependencies).
 *
 * Supports two execution modes:
 *   - single: invokes one agent CLI for the full work item (`--mode single`)
 *   - phased: orchestrates phase-by-phase with independent builder/reviewer
 *             harnesses, deterministic `validate-gate.mjs` checks between phases,
 *             automatic fix loops, and human gate pause/resume (`--mode phased` or `--resume`)
 *
 * Usage:
 *   node factory-runner.mjs \
 *     --repo . \
 *     [--concurrency 2] \
 *     [--sync-github] \
 *     [--mode single|phased] \
 *     [--harness claude|codex|antigravity] \
 *     [--builder-harness claude] \
 *     [--reviewer-harness codex] \
 *     [--builder-cmd "..."] \
 *     [--reviewer-cmd "..."] \
 *     [--resume --work-id <id>] \
 *     [--dry-run]
 */

import crypto from 'node:crypto';
import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveGithubEnv } from './worktree-manager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKTREE_MANAGER = path.join(__dirname, 'worktree-manager.mjs');
const GATE_VALIDATOR = path.resolve(__dirname, '../../sdlc-workflow/scripts/validate-gate.mjs');
const METRICS_SCRIPT = path.resolve(__dirname, '../../sdlc-retro/scripts/factory-metrics.mjs');

const HARNESS_PRESETS = {
  claude: ['claude', '-p', '{prompt}'],
  codex: ['codex', 'exec', '{prompt}'],
  antigravity: ['agy', 'run', '{prompt}'],
};

const GATED_PHASES = new Set(['discover', 'plan', 'verify', 'security', 'review', 'ship']);
const LOOPABLE_PHASES = new Set(['verify', 'security', 'review']);
const REVIEWER_PHASES = new Set(['security', 'review']);
const PHASE_TO_SIGNOFF_ROLE = {
  implement: 'builder',
  verify: 'verifier',
  security: 'security',
  review: 'reviewer',
};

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

async function readJsonSafe(p, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(p, 'utf8'));
  } catch {
    return fallback;
  }
}

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function buildWorkerPrompt(item, port, phase = null) {
  const lines = [
    phase
      ? `Execute SDLC phase "sdlc-${phase}" for work item "${item.work_id}".`
      : `Run the sdlc-workflow skill for work item "${item.work_id}".`,
    `Type: ${item.work_type || 'feature'}`,
    `Title: ${item.title || item.work_id}`,
    item.description ? `Details:\n${item.description}` : '',
    `Use assigned local dev-server port ${port} (env SDLC_PORT=${port}).`,
    `Read and write phase artifacts under .sdlc/${item.work_id}/.`,
  ];
  return lines.filter(Boolean).join('\n\n');
}

function runCommandAsync(bin, cmdArgs, options) {
  return new Promise((resolve) => {
    const child = spawn(bin, cmdArgs, {
      cwd: options.cwd,
      env: options.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    child.on('error', (err) => resolve({ code: 1, stdout, stderr: String(err) }));
  });
}

function resolveAgentInvocation(args, prompt, worktreePath, item, port, phase = null) {
  const isReviewer = phase && REVIEWER_PHASES.has(phase);
  const vars = {
    '{prompt}': prompt,
    '{cwd}': worktreePath,
    '{work_id}': item.work_id,
    '{port}': String(port),
    '{phase}': phase || 'workflow',
  };
  const substitute = (str) =>
    Object.entries(vars).reduce((acc, [k, v]) => acc.replaceAll(k, v), str);

  const customCmd = isReviewer
    ? args['reviewer-cmd'] || args['builder-cmd'] || args['agent-cmd']
    : args['builder-cmd'] || args['agent-cmd'];

  if (customCmd) {
    return {
      agentLabel: isReviewer ? 'custom-reviewer' : 'custom-builder',
      bin: '/bin/sh',
      cmdArgs: ['-c', substitute(customCmd)],
    };
  }

  const presetName = String(
    (isReviewer
      ? args['reviewer-harness'] || args['builder-harness'] || args.harness
      : args['builder-harness'] || args.harness) || 'claude'
  ).toLowerCase();

  const preset = HARNESS_PRESETS[presetName];
  if (!preset) {
    throw new Error(`Unknown harness "${presetName}". Use claude, codex, antigravity, or --builder-cmd/--reviewer-cmd.`);
  }
  return {
    agentLabel: presetName,
    bin: preset[0],
    cmdArgs: preset.slice(1).map(substitute),
  };
}

function runGateCheck(workDir, phase, worktreePath) {
  const res = spawnSync(
    'node',
    [GATE_VALIDATOR, '--work-dir', workDir, '--phase', phase, '--repo', worktreePath],
    { encoding: 'utf8' }
  );
  let parsed = null;
  try {
    parsed = JSON.parse(res.stdout);
  } catch {
    parsed = { gate: phase, passed: false, errors: [res.stderr || res.stdout || 'Validator failed'] };
  }
  return { passed: res.status === 0, result: parsed };
}

function canAutoApproveGate(state, projectCfg) {
  return (
    state.risk_tier === 'low' &&
    projectCfg?.riskPolicy?.autoApproveLowRiskGates === true
  );
}

async function runPhasedWorker(repoRoot, item, worktreePath, port, projectCfg, args) {
  const workDir = path.join(worktreePath, '.sdlc', item.work_id);
  const statePath = path.join(workDir, 'state.json');
  const { env: ghEnv } = resolveGithubEnv(repoRoot, projectCfg);
  const executedPhases = [];

  for (let step = 0; step < 30; step++) {
    const state = await readJsonSafe(statePath);
    if (!state) throw new Error(`Missing state.json at ${statePath}`);

    const track = Array.isArray(state.track) && state.track.length > 0
      ? state.track
      : ['discover', 'plan', 'implement', 'verify', 'review', 'ship'];
    state.completed_phases = state.completed_phases || [];
    state.gates = state.gates || {};
    state.signoffs = state.signoffs || {};
    state.metrics = state.metrics || {
      started_at: state.created_at || new Date().toISOString(),
      defects_caught_by: { verify: 0, security: 0, review: 0 },
    };

    let phase = state.current_phase || track[0];

    // If resuming after a human approved a completed phase gate, advance to next phase
    if (
      state.completed_phases.includes(phase) &&
      ((phase === 'discover' && state.gates.discover_approved) ||
        (phase === 'plan' && state.gates.plan_approved))
    ) {
      const idx = track.indexOf(phase);
      if (idx >= 0 && idx + 1 < track.length) {
        phase = track[idx + 1];
        state.current_phase = phase;
        state.status = 'in_progress';
        state.updated_at = new Date().toISOString();
        await fs.writeFile(statePath, JSON.stringify(state, null, 2), 'utf8');
      }
    }

    // Pause BEFORE running `ship` unless human confirmed Gate 3
    if (phase === 'ship' && !state.gates.ship_confirmed) {
      state.status = 'awaiting_approval';
      state.updated_at = new Date().toISOString();
      await fs.writeFile(statePath, JSON.stringify(state, null, 2), 'utf8');
      return {
        work_id: item.work_id,
        worktree_path: worktreePath,
        port,
        phase,
        status: 'awaiting_approval',
        pending_gate: 'ship',
        executed_phases: executedPhases,
      };
    }

    const prompt = buildWorkerPrompt(item, port, phase);
    const { agentLabel, bin, cmdArgs } = resolveAgentInvocation(
      args,
      prompt,
      worktreePath,
      item,
      port,
      phase
    );
    const sessionId = `${item.work_id}-${phase}-${crypto.randomUUID().slice(0, 8)}`;

    if (args['dry-run']) {
      return {
        work_id: item.work_id,
        worktree_path: worktreePath,
        port,
        mode: 'phased',
        phase,
        status: 'dry_run',
        command: [bin, ...cmdArgs],
      };
    }

    const workerEnv = {
      ...ghEnv,
      SDLC_WORK_ID: item.work_id,
      SDLC_WORK_SLUG: state.work_slug || item.work_id.replace(/[^a-z0-9]+/gi, '_').toLowerCase(),
      SDLC_WORK_DIR: workDir,
      SDLC_PHASE: phase,
      SDLC_SESSION_ID: sessionId,
      SDLC_PORT: String(port),
      SDLC_BACKEND_PORT: String(state.backend_port || port + 1000),
      PORT: String(port),
    };

    const res = await runCommandAsync(bin, cmdArgs, { cwd: worktreePath, env: workerEnv });
    executedPhases.push({ phase, agent: agentLabel, exit_code: res.code });

    // Reload state in case the agent updated it (e.g., ui_impacted, risk_tier)
    const updatedState = (await readJsonSafe(statePath)) || state;
    updatedState.signoffs = updatedState.signoffs || {};
    updatedState.gates = updatedState.gates || {};
    updatedState.completed_phases = updatedState.completed_phases || [];
    updatedState.metrics = updatedState.metrics || state.metrics;
    updatedState.metrics.defects_caught_by = updatedState.metrics.defects_caught_by || {
      verify: 0,
      security: 0,
      review: 0,
    };

    const signoffRole = PHASE_TO_SIGNOFF_ROLE[phase];
    if (signoffRole) {
      updatedState.signoffs[signoffRole] = {
        agent: agentLabel,
        session_id: sessionId,
        signed_at: new Date().toISOString(),
      };
    }

    if (res.code !== 0) {
      updatedState.status = 'failed';
      updatedState.updated_at = new Date().toISOString();
      await fs.writeFile(statePath, JSON.stringify(updatedState, null, 2), 'utf8');
      return {
        work_id: item.work_id,
        worktree_path: worktreePath,
        port,
        phase,
        status: 'failed',
        exit_code: res.code,
        executed_phases: executedPhases,
      };
    }

    // Write signoff before running deterministic gate check
    await fs.writeFile(statePath, JSON.stringify(updatedState, null, 2), 'utf8');

    if (GATED_PHASES.has(phase)) {
      const gate = runGateCheck(workDir, phase, worktreePath);
      if (gate.result?.risk_tier) {
        updatedState.risk_tier = gate.result.risk_tier;
      }

      if (!gate.passed) {
        if (LOOPABLE_PHASES.has(phase)) {
          updatedState.loop_count = Number(updatedState.loop_count || 0) + 1;
          updatedState.metrics.defects_caught_by[phase] =
            Number(updatedState.metrics.defects_caught_by[phase] || 0) + 1;

          if (updatedState.loop_count >= Number(updatedState.max_loops || 3)) {
            updatedState.status = 'failed';
            updatedState.updated_at = new Date().toISOString();
            await fs.writeFile(statePath, JSON.stringify(updatedState, null, 2), 'utf8');
            return {
              work_id: item.work_id,
              worktree_path: worktreePath,
              port,
              phase,
              status: 'failed',
              reason: `Max fix loops reached at ${phase}`,
              gate_errors: gate.result?.errors || [],
              executed_phases: executedPhases,
            };
          }

          updatedState.current_phase = 'implement';
          updatedState.status = 'in_progress';
          updatedState.updated_at = new Date().toISOString();
          await fs.writeFile(statePath, JSON.stringify(updatedState, null, 2), 'utf8');
          continue;
        }

        updatedState.status = 'failed';
        updatedState.updated_at = new Date().toISOString();
        await fs.writeFile(statePath, JSON.stringify(updatedState, null, 2), 'utf8');
        return {
          work_id: item.work_id,
          worktree_path: worktreePath,
          port,
          phase,
          status: 'failed',
          gate_errors: gate.result?.errors || [],
          executed_phases: executedPhases,
        };
      }
    }

    if (!updatedState.completed_phases.includes(phase)) {
      updatedState.completed_phases.push(phase);
    }

    // Check human Gates 1 & 2 after discover / plan pass
    if (
      (phase === 'discover' && !updatedState.gates.discover_approved) ||
      (phase === 'plan' && !updatedState.gates.plan_approved)
    ) {
      if (canAutoApproveGate(updatedState, projectCfg)) {
        updatedState.gates[phase === 'discover' ? 'discover_approved' : 'plan_approved'] = true;
      } else {
        updatedState.status = 'awaiting_approval';
        updatedState.updated_at = new Date().toISOString();
        await fs.writeFile(statePath, JSON.stringify(updatedState, null, 2), 'utf8');
        return {
          work_id: item.work_id,
          worktree_path: worktreePath,
          port,
          phase,
          status: 'awaiting_approval',
          pending_gate: phase,
          executed_phases: executedPhases,
        };
      }
    }

    const idx = track.indexOf(phase);
    if (idx === -1 || idx + 1 >= track.length) {
      updatedState.status = 'completed';
      updatedState.updated_at = new Date().toISOString();
      await fs.writeFile(statePath, JSON.stringify(updatedState, null, 2), 'utf8');
      if (await fileExists(METRICS_SCRIPT)) {
        spawnSync('node', [METRICS_SCRIPT, 'record', '--repo', repoRoot, '--work-dir', workDir, '--outcome', 'shipped'], {
          stdio: 'ignore',
        });
      }
      return {
        work_id: item.work_id,
        worktree_path: worktreePath,
        port,
        phase,
        status: 'completed',
        executed_phases: executedPhases,
      };
    }

    updatedState.current_phase = track[idx + 1];
    updatedState.status = 'in_progress';
    updatedState.updated_at = new Date().toISOString();
    await fs.writeFile(statePath, JSON.stringify(updatedState, null, 2), 'utf8');
  }

  return {
    work_id: item.work_id,
    worktree_path: worktreePath,
    port,
    status: 'failed',
    reason: 'Exceeded maximum phase step limit',
    executed_phases: executedPhases,
  };
}

async function runWorker(repoRoot, item, projectCfg, args) {
  const createOut = execFileSync(
    'node',
    [
      WORKTREE_MANAGER,
      'create',
      '--repo',
      repoRoot,
      '--work-id',
      item.work_id,
      '--work-type',
      item.work_type || 'feature',
      '--title',
      item.title || item.work_id,
    ],
    { encoding: 'utf8' }
  );
  const created = JSON.parse(createOut);

  const usePhased =
    args.mode === 'phased' ||
    Boolean(args['builder-harness'] || args['reviewer-harness'] || args['builder-cmd'] || args['reviewer-cmd']);

  if (usePhased) {
    return runPhasedWorker(repoRoot, item, created.worktree_path, created.port, projectCfg, args);
  }

  const prompt = buildWorkerPrompt(item, created.port);
  const { bin, cmdArgs } = resolveAgentInvocation(args, prompt, created.worktree_path, item, created.port);

  if (args['dry-run']) {
    return {
      work_id: item.work_id,
      worktree_path: created.worktree_path,
      port: created.port,
      status: 'dry_run',
      command: [bin, ...cmdArgs],
    };
  }

  const { env: ghEnv } = resolveGithubEnv(repoRoot, projectCfg);
  const workerEnv = {
    ...ghEnv,
    SDLC_WORK_ID: item.work_id,
    SDLC_PORT: String(created.port),
    PORT: String(created.port),
  };

  const res = await runCommandAsync(bin, cmdArgs, {
    cwd: created.worktree_path,
    env: workerEnv,
  });

  const state = await readJsonSafe(
    path.join(created.worktree_path, '.sdlc', item.work_id, 'state.json'),
    {}
  );

  return {
    work_id: item.work_id,
    worktree_path: created.worktree_path,
    port: created.port,
    exit_code: res.code,
    phase: state.current_phase || null,
    status: res.code === 0 ? state.status || 'completed' : 'failed',
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      'Usage: factory-runner.mjs --repo . [--concurrency 2] [--sync-github] ' +
        '[--mode single|phased] [--harness claude|codex|antigravity] ' +
        '[--builder-harness claude] [--reviewer-harness codex] ' +
        '[--resume --work-id <id>] [--dry-run]'
    );
    process.exit(0);
  }

  const repoRoot = args.repo ? path.resolve(args.repo) : process.cwd();
  const projectCfg = await readJsonSafe(path.join(repoRoot, '.sdlc', 'project.json'), {});

  if (args.resume) {
    const workId = args['work-id'];
    if (!workId) throw new Error('--resume requires --work-id <id>');
    const wtPath = path.join(repoRoot, '.sdlc-worktrees', workId);
    const targetRoot = (await fileExists(path.join(wtPath, '.sdlc', workId, 'state.json')))
      ? wtPath
      : repoRoot;
    const state = await readJsonSafe(path.join(targetRoot, '.sdlc', workId, 'state.json'));
    if (!state) throw new Error(`Could not find state.json for ${workId}`);
    const result = await runPhasedWorker(
      repoRoot,
      { work_id: workId, title: state.title || workId, work_type: state.work_type || 'feature' },
      targetRoot,
      state.port || 3000,
      projectCfg,
      args
    );
    console.log(JSON.stringify({ resumed: true, result }, null, 2));
    return;
  }

  const concurrency = Math.max(1, Number(args.concurrency || 2));

  if (args['sync-github']) {
    execFileSync('node', [WORKTREE_MANAGER, 'sync-github', '--repo', repoRoot], {
      stdio: 'inherit',
    });
  }

  const queuePath = path.join(repoRoot, '.sdlc', 'queue.json');
  const queue = await readJsonSafe(queuePath);
  if (!queue || !Array.isArray(queue.items)) {
    console.log(JSON.stringify({ ran: 0, message: 'No .sdlc/queue.json found or queue is empty.' }, null, 2));
    process.exit(0);
  }

  const batch = queue.items.filter((i) => i.status === 'queued').slice(0, concurrency);
  if (batch.length === 0) {
    console.log(JSON.stringify({ ran: 0, message: 'No queued items ready to run.' }, null, 2));
    process.exit(0);
  }

  const now = new Date().toISOString();
  if (!args['dry-run']) {
    for (const item of batch) {
      item.status = 'in_progress';
      item.updated_at = now;
    }
    await fs.writeFile(queuePath, JSON.stringify(queue, null, 2), 'utf8');
  }

  const results = await Promise.all(
    batch.map((item) => runWorker(repoRoot, item, projectCfg, args))
  );

  if (!args['dry-run']) {
    const byId = new Map(results.map((r) => [r.work_id, r]));
    const doneAt = new Date().toISOString();
    for (const item of queue.items) {
      const r = byId.get(item.work_id);
      if (!r) continue;
      item.worktree_path = r.worktree_path;
      item.port = r.port;
      item.status =
        r.status === 'completed'
          ? 'completed'
          : r.status === 'awaiting_approval'
            ? 'in_progress'
            : 'failed';
      item.updated_at = doneAt;
    }
    await fs.writeFile(queuePath, JSON.stringify(queue, null, 2), 'utf8');
  }

  console.log(JSON.stringify({ ran: results.length, concurrency, results }, null, 2));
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
