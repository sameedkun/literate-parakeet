import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { readBuildInfo } from "../../../scripts/build-info";

const SHA = "0123456789abcdef0123456789abcdef01234567";
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "build-info-"));
  mkdirSync(join(root, ".git/refs/heads"), { recursive: true });
  writeFileSync(join(root, "package.json"), '{ "version": "1.2.3" }');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const git = (file: string, text: string) => writeFileSync(join(root, ".git", file), `${text}\n`);
const commit = (env: NodeJS.ProcessEnv = {}) => readBuildInfo(root, env).commit;

it("reads the version from package.json, and the commit from a cloned tag or branch", () => {
  expect(readBuildInfo(root, {})).toEqual({ version: "1.2.3", commit: "dev" });
  git("HEAD", SHA);
  expect(commit()).toBe("0123456");
  git("HEAD", "ref: refs/heads/main");
  git("packed-refs", `# pack-refs with: peeled\n${SHA} refs/heads/main`);
  expect(commit()).toBe("0123456");
  git("refs/heads/main", "fedcba9876543210");
  expect(commit()).toBe("fedcba9");
});

it("prefers GIT_COMMIT, unless it's empty", () => {
  git("HEAD", SHA);
  expect(commit({ GIT_COMMIT: "abcdef0123" })).toBe("abcdef0");
  expect(commit({ GIT_COMMIT: "" })).toBe("0123456");
});
