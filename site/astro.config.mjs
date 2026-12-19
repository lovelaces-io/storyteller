import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://storyteller.lovelaces.io",
  output: "static",
  // One address per page, with no trailing slash, the same as each page's
  // canonical link. vercel.json's trailingSlash: false redirects the other form,
  // so search engines never see /docs/ai and /docs/ai/ as two pages.
  trailingSlash: "never",
  integrations: [sitemap()],
  vite: {
    // The agents page imports snippets/agents-section.md from the repo root as
    // raw text, so the block shown on the site is the canonical file itself
    server: { fs: { allow: [".."] } },
  },
});
