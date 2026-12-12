---
name: sdlc-onboard
description: >-
  Onboards a repository to the SDLC workflow by inspecting its stack, scripts,
  dev server, UI auth needs, and high-risk paths, generating a committed
  `.sdlc/project.json` profile and updating `.gitignore` so work-item scratch
  folders stay ignored while `project.json` is shared. Use once per repo or
  whenever build/test/dev commands change.
---

# SDLC Repository Onboarding

Create a single, committed `.sdlc/project.json` so every agent, model, and CI runner knows exact build/test/dev commands, UI auth hooks, and high-risk boundaries without rediscovering them on every task.

## Inputs

- Target repository root.
- [references/project-schema.md](references/project-schema.md).

## Procedure

1. **Inspect the Repository**:
   - Detect language/framework and package manager (`package.json`, `pnpm-lock.yaml`, `bun.lockb`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `pubspec.yaml`, `Makefile`, etc.).
   - Extract exact commands for:
     - `build`
     - `typecheck`
     - `lint`
     - `test`
     - `e2e` *(if present)*
   - Identify dev/preview server startup command, local URL, and healthcheck URL (if applicable).
2. **Detect UI Surface & Auth Needs**:
   - Check whether the repo has a frontend/UI and which file globs represent UI changes.
   - Check if local UI testing requires authentication (e.g., login screen, seed user, Playwright `storageState`, or auth header env var).
   - **Never store secrets or real credentials in `.sdlc/project.json`** — only store env var names or gitignored local storageState paths (e.g., `.sdlc/auth-state.json`).
3. **Identify High-Risk Paths**:
   - Map directories/files that should automatically trigger `sdlc-security` and human review gates (e.g., `**/auth/**`, `**/billing/**`, `**/migrations/**`, `**/*.rules`, `**/security/**`, `**/api/**`).
4. **Configure `.gitignore` Safely**:
   - Ensure `.gitignore` ignores ephemeral work items while allowing `.sdlc/project.json` to be committed:
     ```gitignore
     .sdlc/*
     !.sdlc/project.json
     ```
5. **Write `.sdlc/project.json`**:
   - Populate all fields following [references/project-schema.md](references/project-schema.md), setting inapplicable commands to `null`.
   - Briefly verify each discovered static command (or confirm with the user if any command/URL is ambiguous).
6. **Confirm With User**:
   - Present the generated `.sdlc/project.json` summary so the user can adjust high-risk paths, viewports, or auth settings before committing it.

## Exit Criteria

- `.sdlc/project.json` exists and is valid JSON matching the schema.
- `.gitignore` contains `.sdlc/*` and `!.sdlc/project.json`.
- Zero secrets or credentials are written into `.sdlc/project.json`.
