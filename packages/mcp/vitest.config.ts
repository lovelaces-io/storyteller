import { defineConfig } from "vitest/config";

// The Librarian isn't part of 1.0. It's tested against the 0.4 release it was written for.
export default defineConfig({
  test: { environment: "node" },
});
