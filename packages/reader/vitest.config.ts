import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // Tests tell real stories with storyteller's source, so the reader is tested
      // against what storyteller writes today. The reader itself never imports it.
      "@lovelaces-io/storyteller": fileURLToPath(new URL("../core/src/index.ts", import.meta.url)),
    },
  },
  test: {
    // Clock times in the views are local; pin the zone so expected output is stable
    env: { TZ: "UTC" },
  },
});
