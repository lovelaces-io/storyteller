import { defineConfig } from "tsup";

export default defineConfig([
  {
    // The library runs anywhere JavaScript runs. Types for both import and require.
    entry: { index: "src/index.ts" },
    format: ["esm", "cjs"],
    dts: true,
    splitting: false,
    clean: true,
  },
  {
    // CommonJS only: the CLI reads its snippet relative to __dirname
    entry: ["src/cli.ts"],
    format: ["cjs"],
    dts: false,
    sourcemap: false,
    clean: false,
  },
]);
