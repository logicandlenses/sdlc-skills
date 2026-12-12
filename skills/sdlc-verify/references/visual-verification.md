# Visual & UI Verification Guide

Use this reference whenever `ui_impacted` is `true` or any UI/styling/template files are modified.

## 3-Tier Harness-Agnostic Screenshot Strategy

### Tier 1: Native or MCP Browser Automation (Preferred)
If your current agent harness provides browser tools (built-in browser, Chrome DevTools MCP, Playwright MCP, etc.):
1. Ensure the app's dev/preview server is running locally.
2. Navigate to each route in the UI Screenshot Matrix (`02-plan.md`).
3. Resize to the target viewport (default desktop `1440x900`, mobile `375x812`).
4. Perform required interactions (clicks, form inputs, state transitions).
5. Check browser console logs and network requests for errors.
6. Save each screenshot to `.sdlc/<work-id>/evidence/<NN>-<slug>.png`.

### Tier 2: Scripted Headless Browser Fallback
If the harness has shell access but no native browser tool:
1. Start the app's dev/preview server in the background and wait until it responds.
2. Run the bundled helper script (requires Node.js + Playwright installed locally or available via `npx`):
   ```bash
   node <path-to-skill>/scripts/capture-screenshots.mjs \
     --url "http://localhost:3000/target-route" \
     --out ".sdlc/<work-id>/evidence/01-desktop-default.png" \
     --viewport "1440x900" \
     --project-config ".sdlc/project.json" \
     --fail-on-errors
   ```
   Useful flags:
   - `--project-config .sdlc/project.json`: auto-loads `ui.auth` (`storageState` or header env var) and default viewport.
   - `--storage-state <file.json>` / `--header "Key: Value"`: authenticate protected routes.
   - `--check-a11y`: runs `axe-core` WCAG 2A/2AA audit if installed, or built-in zero-dependency DOM accessibility checks (`html[lang]`, `img[alt]`, button names, form labels, duplicate IDs).
   - `--baseline <before.png> [--max-diff-pct 1.0]`: compares dimensions/hash (and pixel diff via `pngjs`+`pixelmatch` if installed) against a baseline screenshot.
   - `--config shots.json`: batch-capture multiple routes/viewports/clicks in one run.
   - `--fail-on-errors`: exits non-zero if console errors, page errors, 4xx/5xx responses, horizontal overflow, critical A11y violations, or visual diff thresholds fail.
3. Read the generated `.diagnostics.json` file alongside each screenshot to verify zero console/page/network errors, `overflow.horizontalOverflow === false`, and zero critical A11y violations.
4. Stop any background dev server you started when done.

### Tier 3: Hard Block (Never Silently Skip)
If neither Tier 1 nor Tier 2 can capture screenshots (e.g., no Chromium/Playwright binary available, CAPTCHA/human-only login wall, missing credentials, or unsupported native-only simulator without screenshot access):
- **Do NOT claim UI verification passed.**
- Set `04-verification.md` status to `BLOCKED` and `state.json` status to `"blocked"`.
- Report:
  1. Exactly what was attempted (Tier 1 & Tier 2).
  2. The exact error or blocker.
  3. The minimal action the user can take to unblock (e.g., install Playwright, provide test credentials, or run the app and share a screenshot).

## Visual Inspection Rubric

Inspect every saved screenshot image directly and verify:
- [ ] **Correctness**: The new or fixed UI element, text, data, and state match `01-spec.md`.
- [ ] **Layout & Geometry**: No clipped text, overlapping elements, misaligned grids, broken icons, or unintended horizontal scrollbars.
- [ ] **Contrast & Readability**: Text and interactive controls are legible in the active theme (check dark/light mode if supported).
- [ ] **Interactive & Edge States**: Default, active/mutated, empty, loading, and error states render cleanly as specified in `02-plan.md`.
- [ ] **Responsive Check**: Desktop and mobile viewports (when layout changed) both look intentional.
- [ ] **Runtime Hygiene**: Zero uncaught exceptions, console errors, or unexpected `4xx`/`5xx` network responses.
