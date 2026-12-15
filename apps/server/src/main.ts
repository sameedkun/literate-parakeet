import { configFromEnv } from "./config";
import { startServer } from "./server";

const config = configFromEnv();
const running = await startServer(config);
console.log(
  `Game server listening on port ${running.port}` +
    (config.dataDir ? `, saving games in ${config.dataDir}` : ", games in memory only") +
    (running.restored.length ? `; restored ${running.restored.length} game(s)` : ""),
);
