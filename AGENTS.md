# HOP Operations

Monorepo layout:

- `backend/` — Express API, MySQL via mysql2 (`src/routes`, `src/lib`, `uploads/`)
- `frontend/` — Vite + React SPA (`src/pages`, `src/components`, `src/lib`)

Run `npm run dev` from the repo root to start both servers (web `:3022`, API `:3023`).

## UI

Follow the UI system: [frontend/DESIGN.md](frontend/DESIGN.md) and `.cursor/rules/premium-saas-ui.mdc` (forest `#004838`, light canvas, no grain, Archivo + Source Sans 3, logo `/hop-logo.webp`, no purple AI-kit UI).

For product UI/workflows, use the project skill [`.cursor/skills/hop-ops/SKILL.md`](.cursor/skills/hop-ops/SKILL.md) (say “use hop-ops” or work on frontend pages).
