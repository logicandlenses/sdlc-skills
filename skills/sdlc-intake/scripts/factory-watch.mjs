#!/usr/bin/env node
/**
 * Autonomous PR Feedback Loop & Auto-Cleanup Watcher (zero dependencies).
 *
 * Inspects active `.sdlc-worktrees/*` branches against GitHub PRs (using
 * concurrency-safe per-process GH_TOKEN — never mutating `gh auth switch`):
 *   - MERGED PR -> records telemetry (`factory-metrics.mjs`) and optionally cleans up worktree
 *   - OPEN PR with failing CI or CHANGES_REQUESTED / review comments -> writes
 *     `.sdlc/<work-id>/pr-feedback.md`, resets phase to `implement`, and optionally resumes
 *     `factory-runner.mjs` (deduplicated via feedback hash so loops don't re-trigger)
 *   - OPEN PR with green CI -> waiting_on_merge
 *
 * Usage:
 *   node factory-watch.mjs check \
 *     --repo . \
 *     [--auto-cleanup] \
 *     [--auto-resume] \
 *     [--builder-harness claude] \
 *     [--reviewer-harness codex] \
 *     [--mock-prs prs.json] \
 *     [--dry-run]
 */

import crypto from 'node:crypto';
import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveGithubEnv } from './worktree-manager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKTREE_MANAGER = path.join(__dirname, 'worktree-manager.mjs');
const FACTORY_RUNNER = path.join(__dirname, 'factory-runner.mjs');
const METRICS_SCRIPT = path.resolve(__dirname, '../../sdlc-retro/scripts/factory-metrics.mjs');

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

function inferRepoSlug(repoRoot, projectCfg) {
  if (projectCfg?.github?.repo) return projectCfg.github.repo;
  try {
    const remote = execFileSync('git', ['remote', 'get-url', 'origin'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const m = remote.match(/github\.com[:/]([^/]+)\/([^/.]+)(?:\.git)?$/i);
    if (m) return `${m[1]}/${m[2]}`;
  } catch {
    // ignore
  }
  return null;
}

function fetchPrForBranch(repoRoot, ghRepo, branch, projectCfg, mockPrMap) {
  if (mockPrMap) {
    return mockPrMap[branch] || null;
  }
  if (!ghRepo) return null;
  const { env } = resolveGithubEnv(repoRoot, projectCfg);
  const raw = execFileSync(
    'gh',
    [
      'pr',
      'list',
      '--repo',
      ghRepo,
      '--head',
      branch,
      '--state',
      'all',
      '--limit',
      '1',
      '--json',
      'number,state,url,mergedAt,statusCheckRollup,reviewDecision,reviews,comments',
    ],
    { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const prs = JSON.parse(raw);
  return prs[0] || null;
}

function extractActionableFeedback(pr) {
  const failingChecks = (pr.statusCheckRollup || []).filter((c) => {
    const conclusion = String(c.conclusion || c.state || '').toUpperCase();
    return ['FAILURE', 'ERROR', 'TIMED_OUT', 'ACTION_REQUIRED'].includes(conclusion);
  });

  const changeReviews = (pr.reviews || []).filter(
    (r) => String(r.state || '').toUpperCase() === 'CHANGES_REQUESTED' && (r.body || '').trim()
  );

  const comments = (pr.comments || []).filter((c) => (c.body || '').trim());
  const needsChanges =
    failingChecks.length > 0 ||
    String(pr.reviewDecision || '').toUpperCase() === 'CHANGES_REQUESTED' ||
    changeReviews.length > 0;

  if (!needsChanges) return null;

  const payload = {
    prNumber: pr.number,
    failingChecks: failingChecks.map((c) => ({
      name: c.name || c.context || 'check',
      conclusion: c.conclusion || c.state,
      url: c.detailsUrl || c.targetUrl || null,
    })),
    changeReviews: changeReviews.map((r) => ({
      author: r.author?.login || 'reviewer',
      body: r.body.trim(),
    })),
    comments: comments.slice(-5).map((c) => ({
      author: c.author?.login || 'commenter',
      body: c.body.trim(),
    })),
  };

  const hash = crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
  return { ...payload, hash };
}

function renderFeedbackMarkdown(pr, fb) {
  const lines = [
    `# PR Feedback: #${pr.number}`,
    '',
    `- **PR URL**: ${pr.url || 'N/A'}`,
    `- **Feedback Hash**: \`${fb.hash}\``,
    `- **Captured At**: ${new Date().toISOString()}`,
    '',
  ];

  if (fb.failingChecks.length > 0) {
    lines.push('## Failing CI Checks');
    for (const c of fb.failingChecks) {
      lines.push(`- **${c.name}** (${c.conclusion})${c.url ? ` — ${c.url}` : ''}`);
    }
    lines.push('');
  }

  if (fb.changeReviews.length > 0) {
    lines.push('## Requested Changes');
    for (const r of fb.changeReviews) {
      lines.push(`- **@${r.author}**: ${r.body}`);
    }
    lines.push('');
  }

  if (fb.comments.length > 0) {
    lines.push('## Recent PR Comments');
    for (const c of fb.comments) {
      lines.push(`- **@${c.author}**: ${c.body}`);
    }
    lines.push('');
  }

  lines.push('## Action Required');
  lines.push('Address every failing check and requested change in `sdlc-implement`, then re-run `sdlc-verify` and `sdlc-review`.');
  return lines.join('\n');
}

async function cmdCheck(args, repoRoot) {
  const projectCfg = await readJsonSafe(path.join(repoRoot, '.sdlc', 'project.json'), {});
  const ghRepo = args['gh-repo'] || inferRepoSlug(repoRoot, projectCfg);
  const mockPrMap = args['mock-prs'] ? await readJsonSafe(path.resolve(args['mock-prs']), {}) : null;

  const wtBase = path.join(repoRoot, '.sdlc-worktrees');
  if (!(await fileExists(wtBase))) {
    console.log(JSON.stringify({ checked: 0, actions: [] }, null, 2));
    return;
  }

  const entries = await fs.readdir(wtBase, { withFileTypes: true });
  const actions = [];

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const workId = ent.name;
    const wtPath = path.join(wtBase, workId);
    const workDir = path.join(wtPath, '.sdlc', workId);
    const statePath = path.join(workDir, 'state.json');
    const state = await readJsonSafe(statePath);
    if (!state) continue;

    const branch = state.branch || `sdlc/${workId}`;
    const pr = fetchPrForBranch(repoRoot, ghRepo, branch, projectCfg, mockPrMap);
    if (!pr) {
      actions.push({ work_id: workId, branch, action: 'no_pr_found' });
      continue;
    }

    const prState = String(pr.state || '').toUpperCase();

    // Case 1: PR is MERGED
    if (prState === 'MERGED' || pr.mergedAt) {
      if (!args['dry-run']) {
        state.status = 'completed';
        state.updated_at = new Date().toISOString();
        await fs.writeFile(statePath, JSON.stringify(state, null, 2), 'utf8');

        if (await fileExists(METRICS_SCRIPT)) {
          spawnSync(
            'node',
            [METRICS_SCRIPT, 'record', '--repo', repoRoot, '--work-dir', workDir, '--outcome', 'shipped'],
            { stdio: 'ignore' }
          );
        }

        const queuePath = path.join(repoRoot, '.sdlc', 'queue.json');
        const queue = await readJsonSafe(queuePath);
        if (queue && Array.isArray(queue.items)) {
          for (const qi of queue.items) {
            if (qi.work_id === workId) {
              qi.status = 'completed';
              qi.updated_at = state.updated_at;
            }
          }
          await fs.writeFile(queuePath, JSON.stringify(queue, null, 2), 'utf8');
        }

        if (args['auto-cleanup']) {
          execFileSync(
            'node',
            [WORKTREE_MANAGER, 'cleanup', '--repo', repoRoot, '--work-id', workId, '--delete-branch'],
            { stdio: 'ignore' }
          );
        }
      }

      actions.push({
        work_id: workId,
        pr_number: pr.number,
        action: args['auto-cleanup'] ? 'merged_recorded_and_cleaned_up' : 'merged_and_recorded',
      });
      continue;
    }

    // Case 2: PR is OPEN — check for failing CI or requested changes
    if (prState === 'OPEN') {
      const fb = extractActionableFeedback(pr);
      if (!fb) {
        actions.push({ work_id: workId, pr_number: pr.number, action: 'waiting_on_merge' });
        continue;
      }

      if (state.last_pr_feedback_hash === fb.hash) {
        actions.push({ work_id: workId, pr_number: pr.number, action: 'feedback_already_handled', hash: fb.hash });
        continue;
      }

      const nextLoops = Number(state.loop_count || 0) + 1;
      if (nextLoops > Number(state.max_loops || 3)) {
        actions.push({
          work_id: workId,
          pr_number: pr.number,
          action: 'max_loops_exceeded_escalate_human',
          hash: fb.hash,
        });
        continue;
      }

      if (!args['dry-run']) {
        const fbPath = path.join(workDir, 'pr-feedback.md');
        await fs.writeFile(fbPath, renderFeedbackMarkdown(pr, fb), 'utf8');
        state.last_pr_feedback_hash = fb.hash;
        state.loop_count = nextLoops;
        state.current_phase = 'implement';
        state.status = 'in_progress';
        state.updated_at = new Date().toISOString();
        await fs.writeFile(statePath, JSON.stringify(state, null, 2), 'utf8');

        if (args['auto-resume']) {
          const resumeArgs = [FACTORY_RUNNER, '--repo', repoRoot, '--resume', '--work-id', workId];
          if (args['builder-harness']) resumeArgs.push('--builder-harness', args['builder-harness']);
          if (args['reviewer-harness']) resumeArgs.push('--reviewer-harness', args['reviewer-harness']);
          if (args['builder-cmd']) resumeArgs.push('--builder-cmd', args['builder-cmd']);
          if (args['reviewer-cmd']) resumeArgs.push('--reviewer-cmd', args['reviewer-cmd']);
          spawnSync('node', resumeArgs, { stdio: 'inherit' });
        }
      }

      actions.push({
        work_id: workId,
        pr_number: pr.number,
        action: args['auto-resume'] ? 'feedback_captured_and_resumed' : 'feedback_captured_ready_to_resume',
        hash: fb.hash,
        failing_checks: fb.failingChecks.length,
        requested_changes: fb.changeReviews.length,
      });
      continue;
    }

    actions.push({ work_id: workId, pr_number: pr.number, action: `pr_${prState.toLowerCase()}` });
  }

  console.log(JSON.stringify({ checked: actions.length, repo: ghRepo, actions }, null, 2));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0] || 'check';
  const repoRoot = path.resolve(args.repo || process.cwd());

  if (cmd === 'check') {
    await cmdCheck(args, repoRoot);
  } else {
    console.error(
      'Usage: factory-watch.mjs check --repo . [--auto-cleanup] [--auto-resume] [--mock-prs file.json] [--dry-run]'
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
