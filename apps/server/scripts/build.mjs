// Bundles the server into dist/main.mjs. The workspace engine is TypeScript source (decision 0004),
// so it is bundled in; other npm packages stay external and are installed next to the bundle.
import { build } from "esbuild";
import { readBuildInfo } from "../../../scripts/build-info.ts";

await build({
  entryPoints: ["src/main.ts"],
  outfile: "dist/main.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: true,
  define: { __BUILD_INFO__: JSON.stringify(readBuildInfo()) },
  plugins: [
    {
      name: "external-npm-packages",
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (args) =>
          args.path.startsWith("@game/") ? undefined : { path: args.path, external: true },
        );
      },
    },
  ],
  logLevel: "info",
});
