import { defineConfig } from "vitest/config";

// The view (0.6) renders 0.x records and isn't part of 1.0. Its tests drive the
// 0.4 release it was written for; storyreader replaces it for 1.0 stories.
export default defineConfig({
  test: {
    environment: "jsdom",
  },
});
