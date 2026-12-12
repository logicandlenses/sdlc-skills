# Project Profile Schema (`.sdlc/project.json`)

Commit `.sdlc/project.json` at the repository root so all agents and CI runners share the same verification commands, UI auth hooks, and risk policies.

```json
{
  "schemaVersion": 1,
  "project": {
    "name": "my-app",
    "stack": ["typescript", "nextjs", "convex"]
  },
  "commands": {
    "build": "npm run build",
    "typecheck": "npx tsc --noEmit",
    "lint": "npm run lint",
    "test": "npm test",
    "e2e": null
  },
  "devServer": {
    "command": "npm run dev",
    "url": "http://localhost:3000",
    "healthcheckUrl": "http://localhost:3000",
    "backendPort": 4000,
    "startupTimeoutSeconds": 30
  },
  "ui": {
    "enabled": true,
    "fileGlobs": [
      "**/*.tsx",
      "**/*.jsx",
      "**/*.vue",
      "**/*.svelte",
      "**/*.html",
      "**/*.css",
      "**/*.scss",
      "**/*.dart"
    ],
    "defaultViewports": ["1440x900", "375x812"],
    "auth": {
      "mode": "none",
      "storageStatePath": null,
      "headersEnvVar": null,
      "loginNotes": null
    }
  },
  "riskPolicy": {
    "highRiskGlobs": [
      "**/auth/**",
      "**/billing/**",
      "**/payments/**",
      "**/migrations/**",
      "**/*.rules",
      "**/security/**"
    ],
    "requireSecurityOnHighRisk": true,
    "requireIndependentReview": false,
    "autoApproveLowRiskGates": false
  },
  "github": {
    "account": null,
    "repo": null,
    "intakeLabel": "sdlc:ready"
  },
  "worktree": {
    "setupCommand": null,
    "teardownCommand": null,
    "copyEnvFiles": [".env.local"],
    "envTemplate": {
      "PORT": "{port}",
      "BACKEND_PORT": "{backend_port}",
      "SDLC_DB_NAME": "sdlc_{work_slug}"
    }
  },
  "conventions": {
    "branchPrefix": "feat/|fix/|chore/",
    "commitStyle": "conventional"
  }
}
```

## Auth Mode Options (`ui.auth.mode`)

- `"none"`: Target routes are publicly accessible in local dev.
- `"storageState"`: Playwright storage state JSON at `storageStatePath` (must be gitignored, e.g., `.sdlc/auth-state.json`).
- `"headers"`: JSON object of HTTP headers read at runtime from the environment variable named in `headersEnvVar` (never hardcode secrets in `project.json`).
- `"manual"`: Documented in `loginNotes` (e.g., seed command or dev login route).
