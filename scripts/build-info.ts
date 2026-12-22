import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** What a build is: baked into the web app and the server, and shown to players. */
export interface BuildInfo {
  /** SemVer without a leading "v", from the root package.json (release-please bumps it). */
  version: string;
  /** The first 7 characters of the commit SHA, or "dev" when unknown. */
  commit: string;
}

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function read(path: string): string {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return "";
  }
}

/** The checked-out commit, read from the files in .git: the Docker images have no git command. */
function headCommit(root: string): string {
  const head = read(`${root}/.git/HEAD`);
  if (!head.startsWith("ref: ")) return head; // detached, as when a tag is cloned
  const ref = head.slice("ref: ".length);
  const packed = read(`${root}/.git/packed-refs`)
    .split("\n")
    .find((line) => line.endsWith(` ${ref}`));
  return read(`${root}/.git/${ref}`) || (packed?.split(" ")[0] ?? "");
}

/** The build's version, and its commit: GIT_COMMIT if set, else the checkout's. */
export function readBuildInfo(root = ROOT, env: NodeJS.ProcessEnv = process.env): BuildInfo {
  const pkg = JSON.parse(readFileSync(`${root}/package.json`, "utf8")) as { version?: string };
  const commit = env.GIT_COMMIT?.trim() || headCommit(root) || "dev";
  return { version: pkg.version ?? "0.0.0", commit: commit.slice(0, 7) };
}
