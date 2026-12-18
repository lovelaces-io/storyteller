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
