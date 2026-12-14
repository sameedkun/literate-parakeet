# 0004 — Internal packages are consumed as TypeScript source

**Status:** accepted (2026-12-14)

## Context

`packages/engine` is used by the web app now and by the server, desktop app and bots later.
Pre-building it to JS adds a build step, watch mode, and stale `dist/` problems in dev.

## Decision

Internal packages point `exports` at `src/index.ts`. Consumers compile them: Vite bundles them
for the web; the Node server (Phase 3) will bundle or run through a TS loader. Each package still
runs its own `tsc` typecheck.

## Alternatives

- Build each package to `dist/` with project references: more moving parts, slower dev loop.

## Consequences

- Instant HMR across packages in dev.
- Every consumer needs a TS-aware toolchain. Revisit if we ever publish packages or Node-side
  startup becomes a problem.
