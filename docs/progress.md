# Progress log

Newest entry first.

## 2026-12-14 — Session 1: scaffold

**Done**

- Checked tooling: gh authenticated (repo + workflow scopes), GitHub repo empty and public,
  Node 26.3.0. Node 25+ no longer ships corepack, so pnpm 12.29.0 was installed by the user via
  winget and pinned with `packageManager`.
- Agreed: original content instead of Monopoly's name, board, and deck names
  (`decisions/0002`).
- Scaffolded the pnpm monorepo: `packages/engine` (placeholder), `apps/web` (Vite + React
  placeholder that imports the engine), strict TS base config, ESLint with engine-purity rules
  (verified that they fire on `Math.random`, `Date` and `node:*` imports), Prettier, Vitest projects.
- Docs: CLAUDE.md, roadmap, progress, issues, architecture, decisions 0001–0004, game rules/maps
  skeletons, README.
- CI workflow: typecheck, lint, format check, tests, build.

**Next**

- User reviews the Phase 1 type and schema proposal (`docs/proposals/0001-phase-1-engine-types.md`).
- After approval: Phase 1 milestone 1 (engine core).

**Open questions for the user**

- Answer the open questions in the proposal doc.
