// Starts the Vite dev server for the e2e tests (like scripts/check-layout.ts, so it runs next to a
// dev server you already have open).
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { port: 5198, strictPort: true },
  logLevel: "error",
});
await server.listen();
console.log("e2e server on http://localhost:5198/");
