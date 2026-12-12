#!/usr/bin/env node
/**
 * Harness-Agnostic Agentic Software Factory Runner (zero dependencies).
 *
 * Reads queued work items from `.sdlc/queue.json` (optionally syncing GitHub Issues),
 * provisions isolated git worktrees + ports via `worktree-manager.mjs`, and invokes
 * any agent CLI (Claude Code, Codex, Antigravity, or a custom command template)
 * up to `--concurrency N` workers in parallel.
 *
 * Usage:
 *   node factory-runner.mjs \
 *     --repo . \
 *     [--concurrency 2] \
 *     [--sync-github] \
 *     [--harness claude|codex|antigravity] \
 *     [--agent-cmd "claude -p {prompt}"] \
 *     [--dry-run]
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveGithubEnv } from './worktree-manager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKTREE_MANAGER = path.join(__dirname, 'worktree-manager.mjs');

const HARNESS_PRESETS = {
  claude: ['claude', '-p', '{prompt}'],
  codex: ['codex', 'exec', '{prompt}'],
  antigravity: ['agy', 'run', '{prompt}'],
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

function buildWorkerPrompt(item, port) {
  return [
    `Run the sdlc-workflow skill for work item "${item.work_id}".`,
    `Type: ${item.work_type || 'feature'}`,
    `Title: ${item.title}`,
    item.description ? `Details:\n${item.description}` : '',
    `Use assigned local dev-server port ${port} (env SDLC_PORT=${port}).`,
    `Follow all phases and deterministic validate-gate.mjs checks in .sdlc/${item.work_id}/.`,
  ]
    .filter(Boolean)
    .join('\n\n');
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

function resolveAgentInvocation(args, prompt, worktreePath, item, port) {
  const vars = {
    '{prompt}': prompt,
    '{cwd}': worktreePath,
    '{work_id}': item.work_id,
    '{port}': String(port),
  };
  const substitute = (str) =>
    Object.entries(vars).reduce((acc, [k, v]) => acc.replaceAll(k, v), str);

  if (args['agent-cmd']) {
    return {
      bin: '/bin/sh',
      cmdArgs: ['-c', substitute(args['agent-cmd'])],
    };
  }
  const presetName = String(args.harness || 'claude').toLowerCase();
  const preset = HARNESS_PRESETS[presetName];
  if (!preset) {
    throw new Error(`Unknown --harness "${presetName}". Use claude, codex, antigravity, or --agent-cmd.`);
  }
  return {
    bin: preset[0],
    cmdArgs: preset.slice(1).map(substitute),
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
        '[--harness claude|codex|antigravity] [--agent-cmd "..."] [--dry-run]'
    );
    process.exit(0);
  }

  const repoRoot = args.repo ? path.resolve(args.repo) : process.cwd();
  const concurrency = Math.max(1, Number(args.concurrency || 2));
  const projectCfg = await readJsonSafe(path.join(repoRoot, '.sdlc', 'project.json'), {});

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
      item.status = r.status === 'completed' ? 'completed' : r.status === 'awaiting_approval' ? 'in_progress' : 'failed';
      item.updated_at = doneAt;
    }
    await fs.writeFile(queuePath, JSON.stringify(queue, null, 2), 'utf8');
  }

  console.log(JSON.stringify({ ran: results.length, concurrency, results }, null, 2));
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
