---
name: storyteller
description: Add or clean up logging in a TypeScript or JavaScript project with Storyteller, which logs each request, job or agent run as one story with every step in it. Use when the user asks to add logging, says the logs are hard to read or follow, wants to trace what a request, job or agent run did, or wants to replace scattered console.log calls. Covers setting it up in a new project and converting existing logging from console.log, pino or winston.
---

# Storyteller

Storyteller logs each piece of work (a request, a job, an agent run) as one story: a moment for each step, logged once, as one record, when the work ends. Concurrent work never mixes, and a person or an agent can read a story top to bottom. It has no dependencies and works with ESM and CommonJS.

## When it fits

- A Node, Bun, Deno or edge project in TypeScript or JavaScript.
- Logs are hard to read: lines from different requests interleave, errors arrive without the steps before them, or nobody can tell what one request or agent run did.
- The person wants logging added to work that has none.

Leave it out when the project isn't JavaScript or TypeScript, or the person wants to keep the logging they have. Don't swap a logging library in on your own initiative: suggest it, and say why.

## Set it up

1. From the project root, run `npx @lovelaces-io/storyteller init`. It installs the package, writes `storyteller.ts` (or `.js`) with one `teller`, and adds the guide below to `AGENTS.md` or `CLAUDE.md`. It's safe to run again. Add `--no-install` to skip the install.
2. Wrap each request handler, job and agent run in `teller.story()`. Start with the entry points: routes, queue consumers, cron jobs, the agent loop.
3. Run the work once and read the story it prints. `STORYTELLER_LIVE=1` shows each moment as it happens.
4. Show the person the change before going further. Converting a whole codebase is their call.

## Moving existing logging over

- **Log lines inside a piece of work** (`console.log("charging card", id)`, `logger.info(...)`) become moments in that work's story: `story("Charging card", { what: { order: id } })`.
- **A catch that only logs and rethrows** goes away. The story fails with the error and rethrows it.
- **A caught error the work recovers from** becomes a snag: `story("Card declined, trying the backup", { why: error })`.
- **Request ids and child loggers** (`logger.child({ requestId })`) aren't needed: everything in a story is already together. Put ids in `who`, `what` or `where`.
- **An existing log pipeline** (pino, winston, a log service) can stay. Add an audience that hands each finished story to it, so the stories go to the same place.
- **Leave alone** output that is the program's job: a CLI printing its results, a script's progress bar, test output.

The full guide ships in the package at `node_modules/@lovelaces-io/storyteller/AGENTS.md`, and the docs are at https://storyteller.lovelaces.io/docs.

## Logging with Storyteller

This project uses [Storyteller](https://github.com/lovelaces-io/storyteller). Wrap each piece of work in a story and add a moment for each step. The story is logged once, as one record, when the work ends.

```ts
import { teller } from "./storyteller";

await teller.story("Sync invoices", async (story) => {
  story("Fetched invoices", { what: { source: "stripe", count: invoices.length } });
  story("Rate limited, backing off", { why: "429 from stripe" });

  for (const account of accounts) {
    await story.chapter("Reconcile account", async (chapter) => {
      chapter("Matched payments", { what: { account: account.id } });
    });
  }
});
```

Each moment is `{ description, who, what, where, when, why }`. `when` is added for you. A moment with a `why` is a snag: the work went on, but something is worth a look.

Things that are easy to get wrong:

- **Pass values as they are.** `what` takes any value: errors, API responses, Maps, class instances. Never `JSON.stringify` it first.
- **One teller, one story per piece of work.** Import `teller` from `storyteller.ts`. Don't create a storyteller per request or per step.
- **Let it throw.** When the work throws, the story fails with the error as its `why`, and the error is rethrown. Don't catch an error just to log it.
- **Work that spans callbacks:** `const story = teller.begin("Import")`, then `story.end()` or `story.fail(error)`.
- **Add moments before the work returns.** A moment added after the story ends is ignored, with one warning.
- **Use the same name every time.** Keep the description the same. Ids go in `who`, `what` or `where`: `teller.story("Checkout", { what: { order: order.id } }, work)`.
- **Give every snag a why.** A retry or a fallback without a `why` is just another line.

Set `STORYTELLER_LIVE=1` to watch moments as they happen, or `STORYTELLER_FORMAT=json` for one JSON object per story. To read saved stories: `npx @lovelaces-io/storyreader recap stories.jsonl --json`, then `gist <ref> --json`.
