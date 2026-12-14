# 0003 — Toolchain: Node 26, pnpm 12 via winget, TypeScript 6.0

**Status:** accepted (2026-12-14)

## Context

The user's machine runs Node 26.3.0. Node 25+ no longer bundles corepack, so the planned
"pnpm via corepack" route was not available.

## Decision

- **Node:** major 26, pinned in `.nvmrc` (`26`) and `package.json` `engines` (`>=26 <27`).
  CI uses `actions/setup-node` with `node-version-file: .nvmrc`. `engineStrict: true` in
  `pnpm-workspace.yaml`.
- **pnpm:** installed by the user with `winget install -e --id pnpm.pnpm` (user-level, no
  admin). Pinned with `"packageManager": "pnpm@12.29.0"`; CI's `pnpm/action-setup` reads the same
  field.
- **TypeScript:** `~6.0.3`, not 7.x, because `typescript-eslint` 8.75 supports only
  `typescript <6.1`. Tracked as I-002.
- pnpm 12 added `minimumReleaseAgeExclude` entries to `pnpm-workspace.yaml` for packages
  released less than a day before install (supply-chain policy). These entries can be removed
  once the packages are older.

## Alternatives

- `npm i -g pnpm` / `npm i -g corepack`: writes to `C:\Program Files\nodejs` (needs admin).
- npm workspaces: no install needed, but weaker isolation of undeclared dependencies.

## Consequences

- Contributors need Node 26 and pnpm 12; `pnpm install` fails fast on the wrong Node.
