<!-- BEGIN:sdlc-skills -->
## Standard SDLC Workflow (`sdlc-skills`)

For any non-trivial **feature request**, **change/enhancement**, or **bug fix**, follow the `sdlc-workflow` skill and its phase skills (`sdlc-onboard`, `sdlc-intake`, `sdlc-triage`, `sdlc-discover`, `sdlc-plan`, `sdlc-implement`, `sdlc-verify`, `sdlc-security`, `sdlc-review`, `sdlc-ship`, `sdlc-release`, `sdlc-retro`):

1. **Repo Profile & File-Backed Handoffs**: Read `.sdlc/project.json` if present (or run `sdlc-onboard` once per repo). Store work-item artifacts in `.sdlc/<YYYY-MM-DD>-<slug>/` and keep `.gitignore` set to `.sdlc/*`, `!.sdlc/project.json`, and `.sdlc-worktrees/`.
2. **Deterministic Gate Checks**: Run `validate-gate.mjs` (from `sdlc-workflow/scripts/`) before advancing past `discover`, `plan`, `verify`, `security`, `review`, or `ship`.
3. **Gate Cadence & Risk Policy**:
   - Pause for user approval after **Discovery** (`01-spec.md`) and **Planning** (`02-plan.md`) unless `riskPolicy.autoApproveLowRiskGates` is explicitly `true` for a `low`-risk item.
   - Run **Implement → Verify → Security → Review** autonomously (looping back to `sdlc-implement` on defects, up to 3 iterations).
   - Pause for user confirmation before **Ship** pushes branches or opens PRs, and before any production action in **Release**.
4. **Mandatory Verification & UI Screenshot Gate**: Never declare a feature or fix complete without running `sdlc-verify`. Whenever UI is touched, capture and visually inspect screenshots (native/MCP browser → Playwright CLI fallback with overflow & error checks → hard block; never silently skip UI verification).
5. **Bug-Fix & Multi-Account Safety**: Always run `sdlc-triage` before fixing bugs. Never run `gh auth switch` globally during parallel worktree runs; use per-process `GH_TOKEN` via `github.account` in `.sdlc/project.json`.
<!-- END:sdlc-skills -->
