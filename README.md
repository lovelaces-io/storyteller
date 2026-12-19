<p align="left"><img src="site/public/storyteller-logo.svg" alt="" width="56" height="56" /></p>

# Storyteller

[![npm](https://img.shields.io/npm/v/@lovelaces-io/storyteller)](https://www.npmjs.com/package/@lovelaces-io/storyteller)
[![license](https://img.shields.io/npm/l/@lovelaces-io/storyteller)](LICENSE)
[![zero deps](https://img.shields.io/badge/dependencies-0-brightgreen)](package.json)

Storyteller is a logging library for TypeScript and JavaScript. Instead of lines from every request mixed together, it writes one entry per request, with everything that happened in it.

Each request, job or agent run adds a moment for each step. When the work ends, the story is logged once, as one record you can read top to bottom, store as one row, and build tools on. It has no dependencies.

| Package | What it does | |
|---|---|---|
| [`@lovelaces-io/storyteller`](https://github.com/lovelaces-io/storyteller/tree/main/packages/core) | Writes the stories. | [![npm](https://img.shields.io/npm/v/@lovelaces-io/storyteller)](https://www.npmjs.com/package/@lovelaces-io/storyteller) |
| [`@lovelaces-io/storyreader`](https://github.com/lovelaces-io/storyteller/tree/main/packages/reader) | Reads them back, as a person or an agent: `recap`, `skim`, `gist`, `read`. | [![npm](https://img.shields.io/npm/v/@lovelaces-io/storyreader)](https://www.npmjs.com/package/@lovelaces-io/storyreader) |

## Why

When lots of people use an app at once, their log lines mix together. Here are three checkouts running at the same time:

```
14:30:00.140  [a41] checkout started
14:30:00.152  [b07] checkout started
14:30:00.388  [a41] cart valid, 3 items
14:30:00.402  [c19] checkout started
14:30:01.010  [a41] charging card via stripe
14:30:01.640  [b07] charged, 2 items
14:30:03.015  [a41] ERROR gateway timeout
14:30:03.020  [c19] cart valid, 1 item
14:30:04.122  [a41] charge succeeded
```

To learn what happened to a41, you read every line. With Storyteller, a41 is one story:

```
snag  Checkout {order=a41}  checkout · 4.0s · 4 moments
14:30:00  Cart checked  {items=3}
14:30:01  Charging card  @stripe
14:30:03  snag  Gateway timeout, retrying
          why: gateway timeout
14:30:04  Charge succeeded  {amount=4200}
```

That's what you see in the terminal. Your database, a file or an agent gets the same story as one JSON object.

## Install

```sh
npx @lovelaces-io/storyteller init
```

This installs the package, writes a `storyteller.ts` (or `.js`) with one `teller` for your project, and adds a short guide to `AGENTS.md` so the agents in your repo log the same way. It's safe to run again.

To install only the package: `npm install @lovelaces-io/storyteller`.

## Your first story

Make one teller for the app. Then tell a story for each piece of work.

```ts
import { storyteller } from "@lovelaces-io/storyteller";

export const teller = storyteller({ who: "checkout" });

export async function checkout(cart: Cart) {
  await teller.story("Checkout", { what: { order: cart.orderId } }, async (story) => {
    story("Cart checked", { what: { items: cart.size } });
    story("Charging card", { where: "stripe" });
    await charge(cart);
  });
}
```

The story ends when the function returns. If it throws, the story fails with the error as its `why`, and the error is rethrown, so your own handling still runs. Work running at the same time stays in separate stories.

## What a story is

Every moment has the same fields, in the same order: `description`, `who`, `what`, `where`, `when` and `why`. `when` is added for you, and fields you leave out are left out. The description is optional but worth writing: it's the line a person reads first.

```json
{
  "description": "Checkout",
  "who": "checkout",
  "what": { "order": "a41" },
  "when": "2026-12-17T14:30:00.140Z",
  "status": "snag",
  "took": 3982,
  "moments": [
    { "description": "Cart checked", "what": { "items": 3 }, "when": "2026-12-17T14:30:00.388Z" },
    { "description": "Charging card", "where": "stripe", "when": "2026-12-17T14:30:01.010Z" },
    { "description": "Gateway timeout, retrying", "when": "2026-12-17T14:30:03.015Z", "why": "gateway timeout" },
    { "description": "Charge succeeded", "what": { "amount": 4200 }, "when": "2026-12-17T14:30:04.122Z" }
  ]
}
```

A story's `status` is `ok`, `snag` or `failed`. A moment with a `why` is a snag: the work went on, but something is worth a look. `took` is in milliseconds.

## Hand it anything

`what`, `where` and `why` take any value. No flattening, and no `JSON.stringify` first.

```ts
story("Stripe answered", { what: await response.json() });
story("Retrying", { why: error });          // the cause chain comes too
story("Routed", { where: new Map([["region", "us-east"]]) });
```

Circular references, very large values and secret-looking keys are handled for you. Logging never throws, so a strange object can't break your app.

## Bigger work

A chapter is a story inside a story. It lands in its parent's moments, with its own status and time.

```ts
await teller.story("Nightly sync", async (story) => {
  for (const account of accounts) {
    await story.chapter("Reconcile account", async (chapter) => {
      chapter("Matched payments", { what: { account: account.id } });
    });
  }
});
```

For work that spans callbacks or events, open the story yourself and close it once:

```ts
const story = teller.begin("Import");
// ...later
await story.end();             // or: await story.fail(error)
```

## Watch it as it happens

```sh
STORYTELLER_LIVE=1 node sync.js
```

```
05:36:50  Sync invoices  Fetching invoices  {source=stripe}
05:36:50  Sync invoices  snag  Rate limited, backing off
          why: 429 from stripe
```

Each moment prints as soon as you add it, and the whole story still prints at the end. For a program to read, `STORYTELLER_FORMAT=json` prints one JSON object per story.

## Send it anywhere

An audience is a function that gets every finished story. `teller.story()` waits until each one has it.

```ts
import { appendFile } from "node:fs/promises";

export const teller = storyteller({
  who: "checkout",
  audiences: [
    (story) => appendFile("stories.jsonl", JSON.stringify(story) + "\n"),
    (story) => story.status === "failed" && notifyChannel(story.description),
  ],
});
```

If an audience fails, the error is reported once, named, and the app keeps going. In a short script, `await teller.flush()` before exit.

Saving to a database? Save the story as one JSON column, any shape you like, or use the standard columns: `db.insert("stories", row(story))`. `momentRows(story)` gives one row per moment. Both are in the [API](docs/API.md).

## Good stories

A few habits get the most out of every story, for the people and the agents who read them later.

- **One story per piece of work.** A request, a job, an agent's run. One teller for the whole app.
- **Use the same name every time.** Keep the description the same and put ids in `who`, `what` or `where`: `teller.story("Checkout", { what: { order: order.id } }, work)`, not `` `Checkout ${order.id}` ``. Then the same problem is counted as one, and you can still find any order.
- **Use who, what and where.** `who` is who's doing the work: a service, a worker, an agent. `what` is what it's working on, or what came back. `where` is where it ran, or what it called. Use ids, not people's details.
- **Give every snag a why.** A retry, a fallback, a slow answer: say why. It's the first thing a reader looks for.
- **Pass errors as they are.** Don't `JSON.stringify` them, and don't `catch` them just to log.
- **Use chapters for steps that repeat.** Each account, file or page gets its own status and time, so the slow one stands out.
- **Read them back with storyreader.** `recap` for a period, `gist` for one story, `read` for all of it.

## Settings

Every setting is optional. A setting in code always wins; `STORYTELLER_*` env vars fill in what code leaves out.

| Setting | What it does | Env var |
|---|---|---|
| `who` | Who tells these stories: an app, a service, a job | |
| `where` | Where they run, on every story | |
| `live` | Print each moment as it happens | `STORYTELLER_LIVE=1` |
| `format` | `"text"`, `"json"` or `"none"` | `STORYTELLER_FORMAT` |
| `colors` | Color the text output. Default: only at a terminal | `STORYTELLER_COLOR`, `NO_COLOR` |
| `redact` | `false` to turn off redaction, or a function run on every text value after the built-in rules | |
| `audiences` | Functions that get every finished story | |
| `onAudienceError` | Called with the error and the audience's name | |

## For agents

`init` adds this guide to `AGENTS.md`. Or paste it in yourself.

<details>
<summary>The guide agents read</summary>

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

</details>

Agents can also read [`llms.txt`](https://storyteller.lovelaces.io/llms.txt) and the guide that ships inside the package.

### A skill for coding agents

The `storyteller` skill teaches an agent when Storyteller fits, how to set it up, and how to move existing logging over. Agents that support skills load it when the work calls for it, even in a project that doesn't use Storyteller yet. In Claude Code:

```
/plugin install storyteller --marketplace lovelaces-io/storyteller
```

For other agents, the skill is [`packages/core/skills/storyteller/SKILL.md`](https://github.com/lovelaces-io/storyteller/blob/main/packages/core/skills/storyteller/SKILL.md), and it ships in the package at `node_modules/@lovelaces-io/storyteller/skills/storyteller/SKILL.md`. Copy the folder into your agent's skills folder.

## Read them back

Stories saved as JSON lines can be read by `@lovelaces-io/storyreader`, by a person or an agent:

```bash
npx @lovelaces-io/storyreader recap stories.jsonl
npx @lovelaces-io/storyreader gist stories.jsonl b86164
```

An agent can ask for `--json` and read the answer instead of the raw log.

## Coming from an older version?

0.x still works, and npm won't move you to 1.0 on its own. To upgrade, give your agent this:

```
Upgrade Storyteller in this project to 1.0. Run npx @lovelaces-io/storyteller@1 upgrade --json, change each call it lists, then run the tests. What changed and why: https://github.com/lovelaces-io/storyteller/blob/main/UPGRADING.md
```

Or read [UPGRADING.md](UPGRADING.md) and run `npx @lovelaces-io/storyteller@1 upgrade` yourself. It lists every old call and changes nothing.

## More

[Docs](https://storyteller.lovelaces.io/docs) · [API](docs/API.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

## License

MIT, by [Lovelaces.io](https://lovelaces.io).
