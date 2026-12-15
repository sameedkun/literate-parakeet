/** Regenerates src/games/estates/maps/map.schema.json from the zod schema. */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { mapJsonSchema } from "../src/games/estates/maps/json-schema";

const out = fileURLToPath(new URL("../src/games/estates/maps/map.schema.json", import.meta.url));
writeFileSync(out, JSON.stringify(mapJsonSchema(), null, 2) + "\n");
console.log(`Wrote ${out}`);
