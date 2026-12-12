<!-- BEGIN:sdlc-skills -->
## Standard SDLC Workflow (`sdlc-skills`)

For any non-trivial **feature request**, **change/enhancement**, or **bug fix**, follow the `sdlc-workflow` skill and its phase skills (`sdlc-triage`, `sdlc-discover`, `sdlc-plan`, `sdlc-implement`, `sdlc-verify`, `sdlc-security`, `sdlc-review`, `sdlc-ship`, `sdlc-release`):

1. **File-Backed Handoffs**: Store phase artifacts in `.sdlc/<YYYY-MM-DD>-<slug>/` (ensure `.sdlc/` is in `.gitignore`).
2. **Gate Cadence**:
   - Pause for user approval after **Discovery** (`01-spec.md`) and **Planning** (`02-plan.md`).
   - Run **Implement → Verify → Security → Review** autonomously (looping back to `sdlc-implement` on defects, up to 3 iterations).
   - Pause for user confirmation before **Ship** pushes branches or opens PRs, and before any production action in **Release**.
3. **Mandatory Verification & UI Screenshot Gate**: Never declare a feature or fix complete without running `sdlc-verify`. Whenever UI is touched, capture and visually inspect screenshots (native/MCP browser → Playwright CLI fallback → hard block; never silently skip UI verification).
4. **Bug-Fix Rule**: Always run `sdlc-triage` to prove the root cause and write a failing test/repro before applying a fix.
<!-- END:sdlc-skills -->
