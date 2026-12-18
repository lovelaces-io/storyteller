import { defineConfig } from "tsup";

export default defineConfig([
  {
    // The library runs anywhere JavaScript runs: no Node imports outside the CLI
    entry: { index: "src/index.ts" },
    format: ["esm", "cjs"],
    dts: true,
    splitting: false,
    clean: true,
  },
  {
    // The command, CommonJS like storyteller's own
    entry: ["src/cli.ts"],
    format: ["cjs"],
    dts: false,
    clean: false,
  },
]);
