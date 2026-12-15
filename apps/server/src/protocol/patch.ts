/**
 * A small JSON Patch (RFC 6902 subset: add, remove, replace) for plain JSON documents. The server
 * diffs consecutive game views; clients apply the patches. Arrays whose length changed are replaced
 * whole, which keeps the diff simple and the patches small enough for game views.
 */

export type PatchOp =
  | { op: "add"; path: string; value: unknown }
  | { op: "remove"; path: string }
  | { op: "replace"; path: string; value: unknown };

type Json = unknown;

const isObject = (v: Json): v is Record<string, Json> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const escape = (key: string) => key.replace(/~/g, "~0").replace(/\//g, "~1");
const unescape = (key: string) => key.replace(/~1/g, "/").replace(/~0/g, "~");

/** Operations that turn `from` into `to`. Keys listed in `skip` are ignored at the top level. */
export function diff(from: Json, to: Json, skip: readonly string[] = []): PatchOp[] {
  const ops: PatchOp[] = [];
  walk(from, to, "", ops, new Set(skip));
  return ops;
}

function walk(a: Json, b: Json, path: string, ops: PatchOp[], skip: Set<string> | null): void {
  if (a === b) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      ops.push({ op: "replace", path, value: b });
      return;
    }
    for (let i = 0; i < a.length; i++) walk(a[i], b[i], `${path}/${i}`, ops, null);
    return;
  }
  if (isObject(a) && isObject(b)) {
    for (const key of Object.keys(a)) {
      if (skip?.has(key)) continue;
      const p = `${path}/${escape(key)}`;
      if (!(key in b)) ops.push({ op: "remove", path: p });
      else walk(a[key], b[key], p, ops, null);
    }
    for (const key of Object.keys(b)) {
      if (skip?.has(key) || key in a) continue;
      ops.push({ op: "add", path: `${path}/${escape(key)}`, value: b[key] });
    }
    return;
  }
  ops.push({ op: "replace", path, value: b });
}

/** Applies `ops` to a copy of `doc` (the input is not modified). */
export function applyPatch<T>(doc: T, ops: readonly PatchOp[]): T {
  let root: Json = structuredClone(doc);
  for (const op of ops) {
    if (op.path === "") {
      if (op.op === "remove") throw new Error("Cannot remove the document root");
      root = structuredClone(op.value);
      continue;
    }
    const keys = op.path.slice(1).split("/").map(unescape);
    const last = keys.pop() as string;
    let parent: Json = root;
    for (const key of keys) {
      parent = (parent as Record<string, Json>)[key];
      if (typeof parent !== "object" || parent === null) {
        throw new Error(`Patch path not found: ${op.path}`);
      }
    }
    const target = parent as Record<string, Json>;
    if (op.op === "remove") {
      if (Array.isArray(target)) target.splice(Number(last), 1);
      else Reflect.deleteProperty(target, last);
    } else {
      target[last] = structuredClone(op.value);
    }
  }
  return root as T;
}
