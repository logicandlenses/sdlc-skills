# SDLC State Schema (`state.json`)

Store at `.sdlc/<work-id>/state.json`. Update at every phase transition.

```json
{
  "work_id": "2026-12-12-short-kebab-slug",
  "title": "Short human-readable summary",
  "work_type": "feature",
  "risk_tier": "medium",
  "ui_impacted": false,
  "branch": "sdlc/2026-12-12-short-kebab-slug",
  "worktree_path": null,
  "port": null,
  "track": [
    "discover",
    "plan",
    "implement",
    "verify",
    "security",
    "review",
    "ship",
    "release"
  ],
  "current_phase": "discover",
  "completed_phases": [],
  "gates": {
    "discover_approved": false,
    "plan_approved": false,
    "ship_confirmed": false
  },
  "signoffs": {
    "builder": { "agent": "claude", "model": "sonnet", "session_id": "s1", "signed_at": "2026-12-12T12:10:00Z" },
    "reviewer": { "agent": "codex", "model": "gpt-5", "session_id": "s2", "signed_at": "2026-12-12T12:25:00Z" }
  },
  "loop_count": 0,
  "max_loops": 3,
  "metrics": {
    "started_at": "2026-12-12T12:00:00Z",
    "defects_caught_by": { "verify": 0, "security": 0, "review": 0 }
  },
  "status": "in_progress",
  "created_at": "2026-12-12T12:00:00Z",
  "updated_at": "2026-12-12T12:00:00Z"
}
```

## Field Notes

- `work_type`: `"feature"` | `"change"` | `"bug"`.
- `ui_impacted`: Set to `true` if any user-facing UI, layout, CSS, template, route, or client-side visual state is affected. Can be upgraded from `false` to `true` during `plan` or `implement` if UI files are touched; once `true`, `sdlc-verify` enforces the UI Screenshot Gate.
- `status`: `"in_progress"` | `"awaiting_approval"` | `"blocked"` | `"completed"`.
- `loop_count`: Incremented each time `verify`, `security`, or `review` sends work back to `implement`. Stop and ask the user if `loop_count >= max_loops`.
