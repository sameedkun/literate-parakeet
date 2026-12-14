import { z } from "zod";
import { mapSchema } from "./schema";

/** JSON Schema for map files (editor autocompletion; future map editor). */
export function mapJsonSchema(): unknown {
  return z.toJSONSchema(mapSchema, { io: "input" });
}
