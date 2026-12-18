# Upgrading to Storyteller 1.0

1.0 keeps what Storyteller does (one record per piece of work, logged once) and makes it simpler to write and harder to get wrong. Projects that don't upgrade keep working: npm never moves a project from 0.x to 1.0 by itself.

## With your agent

Give it this:

```
Upgrade Storyteller in this project to 1.0. Run npx @lovelaces-io/storyteller@1 upgrade --json, change each call it lists, then run the tests. What changed and why: https://github.com/lovelaces-io/storyteller/blob/main/UPGRADING.md
```

## By hand

```bash
npx @lovelaces-io/storyteller@1 upgrade
```

It lists every old call as `file:line` with what to write instead. It reads files and changes nothing.

To move one file at a time, change the calls it lists in that file, run its tests, then run the scan again.

## What changed

**One teller, one story per piece of work.** In 0.x one shared instance collected notes, so work running at the same time could mix. In 1.0 the teller only holds settings; every story is its own object.

```ts
// 0.x
const story = new Storyteller({ origin: { who: "shop" } });
story.report("Charged", { what: charge });
story.finish("Checkout");

// 1.0
const teller = storyteller({ who: "shop" });
await teller.story("Checkout", async (story) => {
  story("Charged", { what: charge });
});
```

`teller.story()` ends the story when the function returns, fails it when the function throws (then rethrows), and waits until every audience has it. For work that spans callbacks, `teller.begin("Import")` gives you a story to `end()` or `fail(error)` yourself.

**The record.** Every moment is `{ description, who, what, where, when, why }`, in that order, with absent fields left out. A moment with a `why` is a snag. A story has the same fields, then `status` (`ok`, `snag` or `failed`), `took` (milliseconds) and `moments`. Chapters are stories inside `moments`, not separate records.

| 0.x field | 1.0 field |
|---|---|
| `title` | `description`, given at the start |
| `notes` | `moments` |
| `note` | `description` |
| `timestamp` | `when` |
| `error` | `why` |
| `level`: `Information` / `Warning` / `Error` | `status`: `ok` / `snag` / `failed` |

Records already saved stay where they are. `@lovelaces-io/storyreader` reads 1.0 stories and counts older records apart: `storyreader legacy stories.jsonl` lists them as they were saved.

## Old to new

| 0.x | 1.0 |
|---|---|
| `new Storyteller({ origin: { who } })` | `storyteller({ who })` once, then `teller.story()` or `teller.begin()` |
| `useStoryteller()` | Import `teller` from your `storyteller.ts` |
| `report(text, { who, what, where })` | `story(text, { who, what, where })` |
| `report(text, { level: "warn", error })` | `story(text, { why: error })` |
| `finish(title)` | `story.end()`, or let `teller.story()` end it |
| `finish(title, { level: "oops", error })` | `story.fail(error)`, or let it throw inside `teller.story()` |
| `oops(title, error)` | `story.fail(error)` if the work stopped; `story(text, { why: error })` if it went on |
| `warn(title)` | `story(text, { why: "the reason" })` |
| `tell(title)`, `note(text, data)` | `story.end()`, `story(text, { what: data })` |
| `chapter({ origin })` | `story.chapter("description", (chapter) => { ... })` |
| `finish(...).to("db")` | Gone: every audience hears every story |
| `narrate("live")`, `STORYTELLER_NARRATION=live` | `storyteller({ live: true })`, `STORYTELLER_LIVE=1` (the old variable still works) |
| `STORYTELLER_FORMAT=ndjson` | `format: "json"` or `STORYTELLER_FORMAT=json` (`ndjson` still works) |
| `consoleAudience()`, `ndjsonAudience()` | Built in: `format: "text"`, `"json"` or `"none"` |
| `dbAudience(insert)` | `audiences: [(story) => insert(story)]`, or `insert(row(story))` for the standard columns |
| `storeAudience(store)`, `fileStore()` | An audience that saves it: `(story) => appendFile("stories.jsonl", JSON.stringify(story) + "\n")` |
| `formatStory(event)` | `retell(story)` |
| `stories(store)`, `writeStoryReport()` | `shelf()` and `recap()` from `@lovelaces-io/storyreader`, or `npx @lovelaces-io/storyreader recap stories.jsonl` |
| `@lovelaces-io/storyteller-view` | `read(story, { as: "html" })` or `read(story)` from `@lovelaces-io/storyreader` |
| `@lovelaces-io/storyteller-mcp` | Not part of 1.0. Keep 0.1, or have the agent run `npx @lovelaces-io/storyreader recap stories.jsonl --json` |

## Settings

A setting written in code always wins. `STORYTELLER_*` env vars only fill in what code leaves out.

```ts
storyteller({
  who: "shop",
  where: { region: "us-east" },
  live: true,
  format: "json",
  redact: maskWalletAddresses, // runs on every text value after the built-in rules
  audiences: [(story) => appendFile("stories.jsonl", JSON.stringify(story) + "\n")],
});
```
