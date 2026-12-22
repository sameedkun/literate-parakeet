import { BUILD_INFO } from "./build-info";
import { configFromEnv, createKeyWarning } from "./config";
import { startServer } from "./server";

console.log(`WayPlay server v${BUILD_INFO.version} (${BUILD_INFO.commit})`);
const config = configFromEnv();
const keyWarning = createKeyWarning(config.createKey);
if (keyWarning) console.warn(`Warning: ${keyWarning}`);
const running = await startServer(config);
console.log(
  `Game server listening on port ${running.port}` +
    (config.dataDir ? `, saving games in ${config.dataDir}` : ", games in memory only") +
    (running.restored.length ? `; restored ${running.restored.length} game(s)` : "") +
    (config.createKey ? "; creating a room needs the invite key" : "; anyone can create a room"),
);
