import { type BuildInfo, readBuildInfo } from "../../../scripts/build-info";

/** Replaced by scripts/build.mjs in the bundle; missing when running from source. */
declare const __BUILD_INFO__: BuildInfo | undefined;

export const BUILD_INFO: BuildInfo =
  typeof __BUILD_INFO__ === "undefined" ? readBuildInfo() : __BUILD_INFO__;
