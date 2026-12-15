import classicJson from "./classic.json";
import japanJson from "./japan.json";
import pakistanJson from "./pakistan.json";
import { parseMap, type MapDefinition } from "./schema";

function load(json: unknown, file: string): MapDefinition {
  const result = parseMap(json);
  if (!result.ok) {
    const details = result.error.map((e) => `  ${e.path}: ${e.message}`).join("\n");
    throw new Error(`Built-in map ${file} is invalid:\n${details}`);
  }
  return result.value;
}

/** Built-in maps, validated at load time. */
export const BUILT_IN_MAPS: Readonly<Record<string, MapDefinition>> = Object.freeze({
  classic: load(classicJson, "classic.json"),
  pakistan: load(pakistanJson, "pakistan.json"),
  japan: load(japanJson, "japan.json"),
});

export function getBuiltInMap(id: string): MapDefinition | undefined {
  return BUILT_IN_MAPS[id];
}

export * from "./schema";
