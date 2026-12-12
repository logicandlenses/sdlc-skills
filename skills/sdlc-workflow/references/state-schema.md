# SDLC State Schema (`state.json`)

Store at `.sdlc/<work-id>/state.json`. Update at every phase transition.

```json
{
  "work_id": "2026-12-12-short-kebab-slug",
  "title": "Short human-readable summary",
  "work_type": "feature",
  "ui_impacted": false,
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
  "loop_count": 0,
  "max_loops": 3,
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
