# Storyreader

Read [Storyteller](https://storyteller.lovelaces.io) stories as a person or an agent. Four views, from an hour down to one moment, each as text, HTML or JSON. Zero dependencies.

```sh
npx @lovelaces-io/storyreader stories.jsonl --since 1h
```

```
14:00:44  b86164  failed  Nightly sync          sync      36.4s  why: 503 from bank-api
14:01:51  2b6266  failed  Checkout {order=b07}  checkout   1.0s  why: card declined
```

## Install

```sh
npm install @lovelaces-io/storyreader
```

Storyreader reads stories as plain JSON. It doesn't need Storyteller installed, so it works on stories saved by another service or another machine.

## Four ways to read

| View | Answers | For |
| --- | --- | --- |
| `recap(stories)` | What happened over this period? | A shelf of stories |
| `skim(stories)` | What ran, one line each? | A shelf of stories |
| `gist(story)` | What mattered in this one? | One story |
| `read(story)` | Everything that happened in this one | One story |

`gist` is what you'd tell a teammate:

```
Nightly sync failed after 36.4s. sync, 3 chapters, 7 moments, 14:00:44.  [b86164]
  +25.2s  in Reconcile account #2: "Rate limited, backing off", because 429 from bank-api.
         just before: "Fetched statements"
  It stopped in Reconcile account #3 at +36.4s, because 503 from bank-api.
         last moment: "Fetched statements"
  Slowest chapter: Reconcile account #2, 19.0s.
```

`read` shows every moment, timed from the story's start:

```
failed  Nightly sync  sync · 14:00:44 · 36.4s  [b86164]
  +0.2s  Loaded accounts  {accounts=3}
  +0.2s  Reconcile account  11.0s
  +6.2s    Fetched statements  {account=acct-1}  @bank-api
 +11.2s    Matched payments
 +11.2s  Reconcile account  snag  19.0s
 +17.2s    Fetched statements  {account=acct-2}  @bank-api
 +25.2s    snag  Rate limited, backing off  @bank-api
           why: 429 from bank-api
 +30.2s    Matched payments
 +30.2s  Reconcile account  failed  6.2s
 +36.2s    Fetched statements  {account=acct-3}  @bank-api
 +36.4s  failed: 503 from bank-api
```

The six characters in brackets are the story's **ref**. Use it to name one story in a file of thousands: `storyreader gist stories.jsonl b86164`.

## In code

```ts
import { readFileSync } from "node:fs";
import { gist, recap, shelf, skim } from "@lovelaces-io/storyreader";

const stories = shelf(readFileSync("stories.jsonl", "utf8"));

console.log(recap(stories.since("1h")));
console.log(skim(stories.failed().newest().first(20)));
console.log(gist(stories.find("b86164")!));
```

`shelf()` loads JSON lines, one JSON array, log lines with a prefix before the JSON, or an array of values such as rows from a database. It skips anything that isn't a story and counts it in `skipped`.

Narrow a shelf before you read it. Each filter returns a new shelf:

| Filter | Keeps |
| --- | --- |
| `.failed()` `.snags()` `.ok()` | Stories that went this way |
| `.since("1h")` `.until(date)` | Stories that started in a period: a `Date`, or `90s`, `5m`, `1h`, `2d` back from now |
| `.about("bank-api")` | Stories that mention this text anywhere |
| `.by("billing")` | Stories told by this `who` |
| `.slowerThan("2s")` | Stories that took longer than this |
| `.newest()` `.oldest()` `.first(20)` `.last(20)` | An order, and how many |
| `.find("b86164")` | The one story with this ref |

## Text, HTML or JSON

Every view takes `{ as }`:

- **`text`** (the default) for a terminal or a chat. Add `colors: true` to color status words.
- **`html`** for a page. Plain HTML strings with `storyreader` class names, so they work in any framework. Chapters fold, and the ones that went wrong start open. Import `styles` for a small stylesheet. Every value is escaped.
- **`json`** for an agent or a program. A fixed shape, kept small: one failed story's `gist` is about 500 bytes, where the story itself is about 3,500.

```ts
const answer = recap(stories.since("1h"), { as: "json" });
// { stories: 197, ok: 181, snag: 9, failed: 7, threads: [...], slowest: [...], latestFailures: [...] }
```

## The command

```
storyreader [recap|skim|gist|read|legacy] [file] [ref] [options]
```

It reads the file, or what's piped in: `tail -n 500 app.log | storyreader --failed`. `skim` is the default view. The filters are flags: `--failed --snags --ok --since 1h --until 30m --about <text> --by <who> --slower-than 2s --newest --first 20`. Answer with `--as html` for a whole page you can open, or `--json` for an agent. JSON is indented and colored when you're reading it in a terminal, and one compact line when it's piped to a program or an agent. `--pretty` and `--compact` choose for you. Run `storyreader --help` for the full list.

For an agent, tell it:

```
Read our logs with npx @lovelaces-io/storyreader. Start with recap --json, then gist <ref> --json for any story that needs a closer look.
```

## Stories from somewhere else

When stories arrive from a file, a log or a request, check each one before you trust it:

```ts
import { check } from "@lovelaces-io/storyreader";

const result = check(request.body);
if ("reason" in result) return response.status(400).json({ error: result.reason });
await saveStory(result.story);
```

`check()` takes a value or its JSON text and never throws. A reason is one of `not a story`, `legacy`, `too large` (over 256 KiB unless you pass `{ maxBytes }`), `bad time` or `bad shape`.

## Older records

Records from Storyteller 0.x (a `title`, a `level` and `notes`) aren't 1.0 stories, so the views leave them out and say how many: `1 legacy record (0.x) not shown.` To see them, use the legacy view, which lists them as they were saved:

```
legacy  2026-11-02 09:14:22  Information  "Checkout complete"  (0.x record, shown as saved)
```

## Stories that read well

- **Use the same name every time.** Keep the description the same and put ids in `who`, `what` or `where`: `"Checkout"` with `{ what: { order: "a41" } }`, not `"Checkout a41"`. `recap` groups what kept going wrong by description and why, so a changing description splits one problem into many. `.about("a41")` still finds the order.
- **Give a snag a why.** A moment with a `why` is what `gist` and `recap` look for.
- **Use chapters for steps that repeat.** Storyreader numbers them (`Reconcile account #2`) and finds the slowest.

## License

MIT. Made by [Lovelaces.io](https://lovelaces.io).
