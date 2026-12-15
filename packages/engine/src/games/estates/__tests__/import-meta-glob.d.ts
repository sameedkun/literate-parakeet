/**
 * Vitest (through Vite) supports `import.meta.glob` in tests; declared here for tests only, so the
 * engine's own code never relies on a bundler feature.
 */
interface ImportMeta {
  glob<T = unknown>(pattern: string, options: { eager: true; import?: string }): Record<string, T>;
}
