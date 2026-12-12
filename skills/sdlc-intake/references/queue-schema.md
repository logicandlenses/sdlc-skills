# Queue Schema (`.sdlc/queue.json`)

Store local or synced work items at `.sdlc/queue.json` (gitignored under `.sdlc/*`).

```json
{
  "schemaVersion": 1,
  "items": [
    {
      "id": "gh-42",
      "work_id": "2026-12-12-gh-42-fix-tax-export",
      "title": "Fix CSV export rounding for multi-state tax rows",
      "description": "Totals drift by $0.01 when more than 3 jurisdictions apply.",
      "work_type": "bug",
      "priority": "high",
      "status": "queued",
      "source": {
        "type": "github",
        "repo": "dealerapp/new-century-tax-app",
        "issue_number": 42,
        "url": "https://github.com/dealerapp/new-century-tax-app/issues/42"
      },
      "worktree_path": null,
      "port": null,
      "created_at": "2026-12-12T13:00:00Z",
      "updated_at": "2026-12-12T13:00:00Z"
    }
  ]
}
```

## Status Values

- `"queued"` — Ready to be picked up by `sdlc-intake` or `factory-runner.mjs`.
- `"needs_clarification"` — Ambiguous; paused pending human input.
- `"in_progress"` — Assigned to an active worktree.
- `"completed"` — Merged / shipped and cleaned up.
- `"failed"` — Exhausted fix loops or blocked; requires human review.
