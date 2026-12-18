# Storyteller — repository guide

This is a workspace. People install two packages from it: storyteller writes stories, storyreader reads them back.

```
packages/core/       @lovelaces-io/storyteller — the library. Zero dependencies. Ships as-is.
  src/               source
  test/              vitest suites
  AGENTS.md          the guide that ships in the package, for agents using the library
  llms.txt           the compressed version
  snippets/          the block `storyteller init` writes into a consumer's AGENTS.md
packages/reader/     @lovelaces-io/storyreader — reads stories back: recap, skim, gist, read, as text, HTML or JSON, plus a CLI. Zero dependencies.
packages/view/       @lovelaces-io/storyteller-view 0.6 — renders 0.x stories. Not part of 1.0, and parked: not linked from the site.
packages/mcp/        @lovelaces-io/storyteller-mcp 0.1 — the Librarian, an MCP server over 0.x stores. Not part of 1.0. Depends on the MCP SDK and zod.
packages/            further add-ons land here; ones with real dependencies (sqlite, mcp) are opt-in
site/                storyteller.lovelaces.io — Astro, deployed by Vercel from this folder
docs/                API reference
scripts/             repo-level checks (docs drift, snippet sync, package contents)
```

## The one rule

`packages/core` has zero runtime dependencies and must stay that way (so do `packages/reader` and `packages/view`). `npm run check:package`
fails CI if its `package.json` gains a dependency or its tarball gains an unexpected file.
Anything that needs a dependency is a separate package under `packages/`, opt-in, never
imported by core.

## Commands (from the root)

```
npm ci                 install everything (workspaces)
npm run typecheck      every package
npm run lint           whole repo
npm test               every package's suites
npm run build          every package → packages/*/dist
npm run check:docs     no 0.x calls in docs or site samples
npm run check:snippet  the guidance block is identical everywhere it appears
npm run check:links    every link into this repository's files resolves
npm run check:package  zero dependencies, intended files only
npm run release        publish storyteller; release:reader for storyreader (npm asks you to approve each)
cd site && npm run build   the site, with Pagefind indexing
```

## Working on the library

Read `packages/core/AGENTS.md` — it is the guide for using the library and it doubles as
the architecture reference. Coding standards are the Lovelaces ones: descriptive names,
JSDoc on every export, no `as any`, comments explain why.

## Working on the site

`site/` is its own npm project. Page content lives in `site/src/pages`; shared code
samples in `site/src/content/samples.ts`; the design system in `site/src/styles/global.css`.
The agents page and `/llms*.txt` import the shipped files from `packages/core` as raw text,
so they cannot drift from what ships.
