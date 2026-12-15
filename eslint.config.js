import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/dist/**", "**/node_modules/**", "**/coverage/**", "**/dev-dist/**"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  // Architecture rule: the engine is pure and runtime-agnostic.
  {
    files: ["packages/engine/src/**/*.ts"],
    ignores: ["packages/engine/src/**/*.test.ts"],
    languageOptions: { globals: {} },
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "Date", message: "Engine must be pure: pass time in through actions/config." },
        { name: "window", message: "Engine must not use browser APIs." },
        { name: "document", message: "Engine must not use browser APIs." },
        { name: "process", message: "Engine must not use Node APIs." },
        { name: "setTimeout", message: "Timers live on the server, not in the engine." },
        { name: "setInterval", message: "Timers live on the server, not in the engine." },
        { name: "fetch", message: "Engine must not do I/O." },
      ],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Use the seeded RNG stored in game state." },
      ],
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["node:*", "fs", "path", "os", "crypto", "react", "react-dom"],
              message: "Engine must stay pure and runtime-agnostic.",
            },
          ],
        },
      ],
    },
  },
  // Tests may assert on known fixtures.
  {
    files: ["**/*.test.ts", "**/__tests__/**/*.ts"],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  {
    files: ["apps/web/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ["*.{js,ts}", "**/*.config.{js,ts}", "scripts/**/*.{js,ts}"],
    languageOptions: { globals: globals.node },
  },
);
