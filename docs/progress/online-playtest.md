# Online play-test (overnight, item 3)

## 2026-12-15

- Ran the production compose stack locally (nginx `/ws` proxy, `CREATE_KEY` on) and played complete
  online games with 3 people + a bot on desktop, laptop and phone. Report with screenshots:
  `docs/playtests/2026-12-15-online.md`.
- Fixed: I-023 (matchmaking errors as Cloudflare 52x statuses), I-024 (no in-game chat at
  1200–1399 px), I-013 (log/chat squeezed on laptop windows). Regression tests in
  `apps/server/test/limits.test.ts` and `apps/web/e2e/online.e2e.ts`.
- How to repeat in a cloud container: Docker builds need the proxy CA (a local compose override
  with `additional_contexts` and `NODE_EXTRA_CA_CERTS` in the build stage); scripts drove separate
  Playwright contexts against `http://localhost:8080`.
- Next: I-019 to I-022.
