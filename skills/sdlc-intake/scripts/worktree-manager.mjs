#!/usr/bin/env node
/**
 * Isolated Git Worktree & Multi-Account GitHub Intake Manager (zero dependencies).
 *
 * Commands:
 *   create      --work-id <id> [--base main] [--repo .] [--work-type feature] [--title "..."]
 *   list        [--repo .]
 *   cleanup     --work-id <id> [--repo .] [--delete-branch]
 *   sync-github [--repo .] [--label sdlc:ready] [--limit 10]
 */

import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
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

function runGit(repoRoot, gitArgs) {
  return execFileSync('git', gitArgs, {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function parsePortFromUrl(urlStr) {
  if (!urlStr) return 3000;
  try {
    const u = new URL(urlStr);
    if (u.port) return Number(u.port);
    return u.protocol === 'https:' ? 443 : 80;
  } catch {
    return 3000;
  }
}

function inferGithubRepoFromRemote(repoRoot) {
  try {
    const remote = runGit(repoRoot, ['remote', 'get-url', 'origin']);
    const match = remote.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/i);
    if (match) {
      return { owner: match[1], repo: `${match[1]}/${match[2]}` };
    }
  } catch {
    // ignore
  }
  return { owner: null, repo: null };
}

/**
 * Resolves a concurrency-safe GH_TOKEN for the target repo's GitHub account
 * without mutating global `gh auth switch` state.
 */
export function resolveGithubEnv(repoRoot, projectCfg) {
  if (process.env.GH_TOKEN) {
    return { env: { ...process.env }, account: 'env:GH_TOKEN' };
  }
  const inferred = inferGithubRepoFromRemote(repoRoot);
  const account = projectCfg?.github?.account || inferred.owner;
  if (!account) {
    return { env: { ...process.env }, account: 'default' };
  }
  try {
    const token = execFileSync('gh', ['auth', 'token', '--user', account], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (token) {
      return { env: { ...process.env, GH_TOKEN: token }, account };
    }
  } catch {
    // Account not matched in gh keyring; fall back to default gh auth
  }
  return { env: { ...process.env }, account: 'default' };
}

function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function getDefaultBaseBranch(repoRoot) {
  try {
    const ref = runGit(repoRoot, ['symbolic-ref', '--short', 'HEAD']);
    if (ref) return ref;
  } catch {
    // ignore
  }
  return 'main';
}

async function listWorktrees(repoRoot) {
  const wtBase = path.join(repoRoot, '.sdlc-worktrees');
  if (!(await fileExists(wtBase))) return [];
  const entries = await fs.readdir(wtBase, { withFileTypes: true });
  const results = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const wtPath = path.join(wtBase, ent.name);
    const state = await readJsonSafe(path.join(wtPath, '.sdlc', ent.name, 'state.json'), {});
    results.push({
      work_id: ent.name,
      worktree_path: wtPath,
      branch: state.branch || `sdlc/${ent.name}`,
      port: state.port ?? null,
      work_type: state.work_type || null,
      current_phase: state.current_phase || null,
      status: state.status || 'unknown',
    });
  }
  return results;
}

function makeSafeSlug(str) {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
}

function substituteVars(template, vars) {
  return Object.entries(vars).reduce(
    (acc, [k, v]) => acc.replaceAll(`{${k}}`, String(v)),
    String(template)
  );
}

function runHookCommand(command, cwd, env) {
  execFileSync('/bin/sh', ['-c', command], {
    cwd,
    env,
    stdio: 'inherit',
  });
}

async function cmdCreate(args, repoRoot) {
  const workId = args['work-id'];
  if (!workId) {
    throw new Error('Missing required --work-id <id>');
  }
  const projectCfg = await readJsonSafe(path.join(repoRoot, '.sdlc', 'project.json'), {});
  const basePort = parsePortFromUrl(projectCfg?.devServer?.url);
  const existing = await listWorktrees(repoRoot);
  const usedPorts = new Set(existing.map((w) => w.port).filter(Boolean));
  let port = basePort;
  while (usedPorts.has(port)) port++;
  const portOffset = port - basePort;
  const baseBackendPort = Number(projectCfg?.devServer?.backendPort || basePort + 1000);
  const backendPort = baseBackendPort + portOffset;
  const workSlug = makeSafeSlug(workId);

  const baseBranch = args.base || getDefaultBaseBranch(repoRoot);
  const branch = `sdlc/${workId}`;
  const wtBase = path.join(repoRoot, '.sdlc-worktrees');
  const wtPath = path.join(wtBase, workId);
  await fs.mkdir(wtBase, { recursive: true });

  if (await fileExists(wtPath)) {
    throw new Error(`Worktree already exists at ${wtPath}`);
  }

  runGit(repoRoot, ['worktree', 'add', '-b', branch, wtPath, baseBranch]);

  const workType = args['work-type'] || 'feature';
  const defaultTrack =
    workType === 'bug'
      ? ['triage', 'discover', 'plan', 'implement', 'verify', 'review', 'ship']
      : ['discover', 'plan', 'implement', 'verify', 'security', 'review', 'ship'];

  const now = new Date().toISOString();
  const stateDir = path.join(wtPath, '.sdlc', workId);
  await fs.mkdir(path.join(stateDir, 'evidence'), { recursive: true });

  const wtCfg = projectCfg?.worktree || {};
  const templateVars = {
    work_id: workId,
    work_slug: workSlug,
    port,
    backend_port: backendPort,
    worktree_path: wtPath,
    repo_root: repoRoot,
  };

  // Copy configured gitignored env files (e.g. .env.local) from main repo into worktree
  const copiedEnvFiles = [];
  for (const relEnv of wtCfg.copyEnvFiles || []) {
    const src = path.join(repoRoot, relEnv);
    const dst = path.join(wtPath, relEnv);
    if ((await fileExists(src)) && !(await fileExists(dst))) {
      await fs.mkdir(path.dirname(dst), { recursive: true });
      await fs.copyFile(src, dst);
      copiedEnvFiles.push(relEnv);
    }
  }

  // Build isolated worktree environment map & write `.sdlc/<work-id>/worktree.env`
  const resolvedEnv = {
    SDLC_WORK_ID: workId,
    SDLC_WORK_SLUG: workSlug,
    SDLC_PORT: String(port),
    SDLC_BACKEND_PORT: String(backendPort),
    SDLC_WORKTREE_PATH: wtPath,
    SDLC_REPO_ROOT: repoRoot,
  };
  for (const [k, v] of Object.entries(wtCfg.envTemplate || {})) {
    resolvedEnv[k] = substituteVars(v, templateVars);
  }
  const envFileContent = Object.entries(resolvedEnv)
    .map(([k, v]) => `${k}=${JSON.stringify(String(v))}`)
    .join('\n') + '\n';
  await fs.writeFile(path.join(stateDir, 'worktree.env'), envFileContent, 'utf8');

  let setupHookRan = false;
  if (wtCfg.setupCommand && !args['skip-hooks']) {
    const cmd = substituteVars(wtCfg.setupCommand, templateVars);
    runHookCommand(cmd, wtPath, { ...process.env, ...resolvedEnv });
    setupHookRan = true;
  }

  const state = {
    work_id: workId,
    work_slug: workSlug,
    title: args.title || workId,
    work_type: workType,
    risk_tier: 'medium',
    ui_impacted: false,
    branch,
    base_branch: baseBranch,
    worktree_path: wtPath,
    port,
    backend_port: backendPort,
    copied_env_files: copiedEnvFiles,
    setup_hook_ran: setupHookRan,
    track: defaultTrack,
    current_phase: defaultTrack[0],
    completed_phases: [],
    gates: {
      discover_approved: false,
      plan_approved: false,
      ship_confirmed: false,
    },
    signoffs: {},
    loop_count: 0,
    max_loops: 3,
    metrics: {
      started_at: now,
      phase_timings: {},
      defects_caught_by: { verify: 0, security: 0, review: 0 },
    },
    status: 'in_progress',
    created_at: now,
    updated_at: now,
  };

  await fs.writeFile(path.join(stateDir, 'state.json'), JSON.stringify(state, null, 2), 'utf8');

  console.log(
    JSON.stringify(
      {
        created: true,
        work_id: workId,
        work_slug: workSlug,
        branch,
        worktree_path: wtPath,
        port,
        backend_port: backendPort,
        copied_env_files: copiedEnvFiles,
        setup_hook_ran: setupHookRan,
      },
      null,
      2
    )
  );
}

async function cmdCleanup(args, repoRoot) {
  const workId = args['work-id'];
  if (!workId) throw new Error('Missing required --work-id <id>');
  const wtPath = path.join(repoRoot, '.sdlc-worktrees', workId);
  if (!(await fileExists(wtPath))) {
    throw new Error(`Worktree not found: ${wtPath}`);
  }

  const projectCfg = await readJsonSafe(path.join(repoRoot, '.sdlc', 'project.json'), {});
  const state = await readJsonSafe(path.join(wtPath, '.sdlc', workId, 'state.json'), {});
  const wtCfg = projectCfg?.worktree || {};
  let teardownHookRan = false;

  if (wtCfg.teardownCommand && !args['skip-hooks']) {
    const workSlug = state.work_slug || makeSafeSlug(workId);
    const port = state.port ?? 3000;
    const backendPort = state.backend_port ?? port + 1000;
    const templateVars = {
      work_id: workId,
      work_slug: workSlug,
      port,
      backend_port: backendPort,
      worktree_path: wtPath,
      repo_root: repoRoot,
    };
    const hookEnv = {
      ...process.env,
      SDLC_WORK_ID: workId,
      SDLC_WORK_SLUG: workSlug,
      SDLC_PORT: String(port),
      SDLC_BACKEND_PORT: String(backendPort),
      SDLC_WORKTREE_PATH: wtPath,
      SDLC_REPO_ROOT: repoRoot,
    };
    for (const [k, v] of Object.entries(wtCfg.envTemplate || {})) {
      hookEnv[k] = substituteVars(v, templateVars);
    }
    const cmd = substituteVars(wtCfg.teardownCommand, templateVars);
    runHookCommand(cmd, wtPath, hookEnv);
    teardownHookRan = true;
  }

  runGit(repoRoot, ['worktree', 'remove', '--force', wtPath]);
  if (args['delete-branch']) {
    try {
      runGit(repoRoot, ['branch', '-D', `sdlc/${workId}`]);
    } catch {
      // ignore if branch already deleted
    }
  }
  console.log(
    JSON.stringify(
      { cleaned_up: true, work_id: workId, worktree_path: wtPath, teardown_hook_ran: teardownHookRan },
      null,
      2
    )
  );
}

async function cmdSyncGithub(args, repoRoot) {
  const projectCfg = await readJsonSafe(path.join(repoRoot, '.sdlc', 'project.json'), {});
  const inferred = inferGithubRepoFromRemote(repoRoot);
  const ghRepo = args['gh-repo'] || projectCfg?.github?.repo || inferred.repo;
  if (!ghRepo) {
    throw new Error('Could not determine GitHub repo. Set github.repo in .sdlc/project.json or pass --gh-repo owner/repo.');
  }
  const label = args.label || projectCfg?.github?.intakeLabel || 'sdlc:ready';
  const limit = String(args.limit || 10);
  const { env, account } = resolveGithubEnv(repoRoot, projectCfg);

  const raw = execFileSync(
    'gh',
    ['issue', 'list', '--repo', ghRepo, '--label', label, '--state', 'open', '--limit', limit, '--json', 'number,title,body,url,labels'],
    { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const issues = JSON.parse(raw);

  const queuePath = path.join(repoRoot, '.sdlc', 'queue.json');
  await fs.mkdir(path.dirname(queuePath), { recursive: true });
  const queue = (await readJsonSafe(queuePath)) || { schemaVersion: 1, items: [] };
  const existingIds = new Set(queue.items.map((i) => i.id));
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();

  let added = 0;
  for (const issue of issues) {
    const id = `gh-${issue.number}`;
    if (existingIds.has(id)) continue;
    const labelNames = (issue.labels || []).map((l) => String(l.name || '').toLowerCase());
    const workType = labelNames.some((l) => l.includes('bug'))
      ? 'bug'
      : labelNames.some((l) => l.includes('change') || l.includes('enhance'))
        ? 'change'
        : 'feature';
    queue.items.push({
      id,
      work_id: `${today}-gh-${issue.number}-${slugify(issue.title)}`,
      title: issue.title,
      description: issue.body || '',
      work_type: workType,
      priority: labelNames.some((l) => l.includes('high') || l.includes('p0') || l.includes('p1')) ? 'high' : 'medium',
      status: 'queued',
      source: {
        type: 'github',
        repo: ghRepo,
        issue_number: issue.number,
        url: issue.url,
      },
      worktree_path: null,
      port: null,
      created_at: now,
      updated_at: now,
    });
    added++;
  }

  await fs.writeFile(queuePath, JSON.stringify(queue, null, 2), 'utf8');
  console.log(JSON.stringify({ synced: true, repo: ghRepo, account, label, fetched: issues.length, added, total: queue.items.length }, null, 2));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  const repoRoot = args.repo ? path.resolve(args.repo) : process.cwd();

  switch (cmd) {
    case 'create':
      await cmdCreate(args, repoRoot);
      break;
    case 'list':
      console.log(JSON.stringify(await listWorktrees(repoRoot), null, 2));
      break;
    case 'cleanup':
      await cmdCleanup(args, repoRoot);
      break;
    case 'sync-github':
      await cmdSyncGithub(args, repoRoot);
      break;
    default:
      console.error(
        'Usage: worktree-manager.mjs <create|list|cleanup|sync-github> [--repo .] [--work-id <id>] [--base main]'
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
