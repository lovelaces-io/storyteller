# Storyteller: Agent Guide

## Overview

Storyteller (`@lovelaces-io/storyteller`) is a small TypeScript logging library with no production dependencies. Each piece of work is a story: you add a moment for each step, and the story is logged once, as one record, when the work ends. Dual output: ESM and CJS.

## The pattern

Make one teller for the app, usually in `storyteller.ts`, and tell a story for each piece of work:

```typescript
import { storyteller } from "@lovelaces-io/storyteller";

export const teller = storyteller({ who: "sync-agent", where: { service: "billing" } });

await teller.story("Sync invoices", async (story) => {
  story("Read config");
  story("Fetched invoices", { what: { source: "stripe", page: 1 } });
  story("Rate limited, backing off", { why: "429 from stripe" });
  story("Retry succeeded", { what: { attempt: 2 } });
});
```

`teller.story()` ends the story when the function returns. When it throws, the story fails with the error as its `why`, and the error is rethrown. Either way it resolves once every audience has the story.

For work that spans callbacks or events:

```typescript
const story = teller.begin("Import", { what: { file: "orders.csv" } });
story("Parsed rows", { what: { rows: 1200 } });
await story.end();            // or: await story.fail(error)
```

A story opened with `begin()` and never closed is listed once when the process exits.

## The record

A moment has these fields, in this order. Fields you leave out are left out.

| Field | What it holds |
|---|---|
| `description` | The name of the work, the same every time. Optional but encouraged |
| `who` | Who did it. Kept on a moment only when it differs from the story's `who` |
| `what` | What it was about: any value |
| `where` | Where it happened: any value |
| `when` | ISO time, added for you |
| `why` | Why it went wrong: a string, or an error with its cause chain |

A story has the same fields, then `status`, `took` (milliseconds) and `moments`. `status` is `ok`, `snag` or `failed`. A moment with a `why` makes the story a snag. If stories had to be dropped because too many were in delivery, the next story says how many in `dropped`.

## Good stories

- **One story per piece of work.** A request, a job, an agent's run. One teller for the whole app.
- **Use the same name every time.** Keep the description the same and put ids in `who`, `what` or `where`: `teller.story("Checkout", { what: { order: order.id } }, work)`, not `` `Checkout ${order.id}` ``. Readers group the same problem by description, and still find any order through `what`.
- **Use who, what and where.** `who` is who's doing the work: a service, a worker, an agent. `what` is what it's working on, or what came back. `where` is where it ran, or what it called. Use ids, not people's details.
- **Give every snag a why.** A retry, a fallback, a slow answer: say why. It's the first thing a reader looks for.
- **Use chapters for steps that repeat.** Each account, file or page gets its own status and time.
- **Read them back with storyreader.** `npx @lovelaces-io/storyreader recap stories.jsonl --json` for a period, then `gist <ref> --json` for one story. Cheaper than reading raw logs.

## Two ways to add a moment

```typescript
story("Charged card", { what: charge, where: "stripe" });   // description, then details
story({ what: charge });                                    // details only
```

Details are `who`, `what`, `where` and `why`. Hand over anything else by mistake and it's kept anyway: a plain object becomes `what`, an error becomes `why`.

## Chapters

A chapter is a story inside a story. It lands in its parent's `moments` with its own status and time.

```typescript
await teller.story("Nightly sync", async (story) => {
  for (const account of accounts) {
    await story.chapter("Reconcile account", async (chapter) => {
      chapter("Matched payments", { what: { account: account.id } });
    });
  }
});
```

A chapter that throws fails, and rethrows. Catch it and the parent goes on as a snag; don't, and the parent fails too. `story.chapter("Receipt")` without a function returns an open chapter to `end()` yourself.

## Hand it anything

`what`, `where` and `why` take any value: API responses, errors, Maps, Sets, class instances, circular references. Values are copied safely when the moment is added, so changing the object later doesn't change the record. Never `JSON.stringify` first: a string loses its structure.

## Secrets

Keys that look secret (`password`, `token`, `apiKey`, `authorization` and others) are masked, and so are tokens and settings such as `DB_PASSWORD=...` found inside text. This is best-effort, by name and pattern. Add your own rule with `redact: (text) => text.replace(...)`, which runs on every text value after the built-in rules. `redact: false` turns redaction off.

## Output

By default each finished story prints as a card for a person: colored at a terminal, plain in files and hosted logs. `format: "json"` prints one JSON object per story, for a program or an agent. `format: "none"` prints nothing, for when audiences do the work. `live: true` also prints each moment as soon as it's added.

## Environment variables

A setting in code always wins. These fill in only what code leaves out.

| Variable | Effect |
|---|---|
| `STORYTELLER_LIVE=1` | Print each moment as it happens. 0.x's `STORYTELLER_NARRATION=live` still works |
| `STORYTELLER_FORMAT` | `text`, `json` or `none`. `ndjson` means `json` |
| `STORYTELLER_COLOR` | `0` or `1`. Wins over `NO_COLOR` and `FORCE_COLOR` |
| `NO_COLOR`, `FORCE_COLOR` | The usual conventions |

## Audiences

An audience gets every finished story. It's a function, or `{ name, hear }` so errors name it.

```typescript
import { appendFile } from "node:fs/promises";

export const teller = storyteller({
  who: "checkout",
  audiences: [
    (story) => appendFile("stories.jsonl", JSON.stringify(story) + "\n"),
    { name: "alerts", hear: (story) => story.status === "failed" && notifyChannel(story.description) },
  ],
  onAudienceError: (error, audience) => metrics.count("storyteller.audience_failed", { audience }),
});
```

An audience that throws or rejects never reaches the app. Without `onAudienceError` the failure prints once, with the audience's name. In a short script, `await teller.flush()` before exit so every story is delivered.

## API

| Call | Returns |
|---|---|
| `storyteller(settings?)` | A teller |
| `teller.story(description, work)` | What `work` returns, once the story is delivered |
| `teller.story(description, details, work)` | The same, with details on the story itself |
| `teller.begin(description, details?)` | An open story |
| `teller.flush()` | A promise that resolves when every story is delivered |
| `story(description, details?)`, `story(details)` | Adds a moment |
| `story.chapter(description, work)` | What `work` returns |
| `story.chapter(description)` | An open chapter |
| `story.end()`, `story.fail(why)` | A promise; only the first close counts |
| `retell(story, { colors? })` | The story as a card of text |
| `isStory(value)` | Whether a value is a 1.0 story record |

## Things to avoid

- **A storyteller per request or per step.** Make one teller and import it. Each `teller.story()` is already separate from the others.
- **Catching an error only to log it.** Let it throw inside `teller.story()`: the story fails with the error and your handling still runs.
- **Moments after the work returns.** They're ignored, with one warning. Add them before.
- **Stringifying data.** Pass the object.
- **Printing the record yourself.** For output a program reads, use `format: "json"` or an audience.

## Upgrading from 0.x

`npx @lovelaces-io/storyteller@1 upgrade --json` lists every old call with its file, line and replacement. It changes nothing. What changed and why: https://github.com/lovelaces-io/storyteller/blob/main/UPGRADING.md
