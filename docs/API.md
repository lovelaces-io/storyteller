# API

Everything `@lovelaces-io/storyteller` 1.0 exports. For reading stories back, see [storyreader](../packages/reader/README.md).

```ts
import { storyteller, retell, row, momentRows, isStory, isChapter } from "@lovelaces-io/storyteller";
```

## storyteller(settings?)

Makes a teller. Make one for the whole app, usually in `storyteller.ts` (`npx @lovelaces-io/storyteller init` writes it), and import it wherever work begins. A teller holds settings, never moments, so it's safe to share.

| Setting | What it does |
|---|---|
| `who` | Who tells these stories, on every story: an app, a service, a job. Any value. |
| `where` | Where they happen, on every story: a region, a host. Any value. |
| `live` | `true` prints each moment as it happens, as well as the story when it ends. |
| `format` | `"text"` (default) prints a story card, `"json"` one JSON line per story, `"none"` nothing. |
| `colors` | Color the card. Left out, it follows the terminal and `NO_COLOR`. |
| `redact` | `false` keeps secrets as they are. A function runs on every text value after the built-in rules. |
| `audiences` | Where finished stories go: `(story) => ...` or `{ name, hear: (story) => ... }`. |
| `maxInFlight` | Stories in delivery at once before new ones are dropped and counted. Default 1000. |
| `onAudienceError` | `(error, audienceName) => ...` when an audience throws. Left out, it's printed. |

A setting written in code always wins. These env vars fill in what code leaves out:

| Variable | Same as |
|---|---|
| `STORYTELLER_FORMAT=json` | `format: "json"` (`text`, `json`, `none`) |
| `STORYTELLER_LIVE=1` | `live: true` |
| `STORYTELLER_COLOR=0` | `colors: false` (`1` turns color on) |
| `NO_COLOR`, `FORCE_COLOR` | Color off, or on even when output isn't a terminal |

## teller.story(description, details?, work)

Tells the story of one piece of work. The story ends when `work` returns and fails when it throws, then the error carries on to your code. It resolves with what `work` returned, once every audience has the story.

```ts
await teller.story("Checkout", { what: { order: cart.orderId } }, async (story) => {
  story("Cart checked", { what: { items: cart.items.length } });
  const charge = await stripe.charge(cart);
  story("Charged", { what: charge, where: "stripe" });
});
```

`details` are the story's own `who`, `what` and `where`. Keep `description` the same every time and put ids in the details, so the same problem counts once.

## teller.begin(description, details?)

Starts a story to end yourself, for work that spans callbacks or events. End it with `story.end()` or `story.fail(why)`. A story that never ends is named in a warning when the process exits.

## teller.flush()

Resolves when every story still being delivered has reached its audiences. Call it before a short script or a serverless function exits.

## The open story

The `story` you're handed is a function:

| Call | What it does |
|---|---|
| `story(description, details?)` | Adds a moment. `details` takes `who`, `what`, `where` and `why`. |
| `story(details)` | Adds a moment with only the Ws. |
| `story.chapter(description, work)` | Runs part of the work as a chapter inside this story, with its own status and time. |
| `story.chapter(description)` | Starts a chapter to end yourself. |
| `story.end()` | Ends the story. Ending twice does nothing. |
| `story.fail(why)` | Ends it as failed, with why. |

A moment with a `why` is a snag: the work went on, but something went wrong. Any value works in `who`, `what`, `where` and `why`, including errors, Maps, BigInts and class instances. Everything is stored as plain JSON, and secrets are redacted by key name and by value.

## The record

Every audience gets the same object, ready for `JSON.stringify`:

```ts
type Story = {
  description: string;
  who?: JsonValue; what?: JsonValue; where?: JsonValue;
  when: string;              // ISO time it began
  why?: Why;                 // why it failed
  status: "ok" | "snag" | "failed";
  took: number;              // milliseconds
  moments: (Moment | Story)[]; // chapters are stories inside moments
  dropped?: number;          // stories dropped before this one, when too many were in delivery
};

type Moment = { description?: string; who?: JsonValue; what?: JsonValue; where?: JsonValue; when: string; why?: Why };
```

`isStory(value)` checks that a value has a story's shape. `isChapter(moment)` tells a chapter from a moment.

## retell(story, { colors? })

The story card the terminal shows, as text. Useful in tests and audiences that send text.

## row(story) and momentRows(story)

The standard shape for a database. Save stories however you like; these are there if you want columns.

```ts
const teller = storyteller({
  audiences: [
    (story) => db.insert("stories", row(story)),
    (story) => db.insert("moments", momentRows(story)),
  ],
});
```

`row(story)` gives `ref`, `description`, `who`, `status`, `when`, `took`, `why` and the whole `story`. `momentRows(story)` gives one row per moment, with the story's `ref`, its `index`, its chapter `path`, the Ws as text, `when`, `at` (milliseconds since the story began) and `why`. The `ref` is the same one storyreader shows.

## normalizeValue(value) and normalizeError(error)

What every value goes through on its way into a story: any value in, plain JSON out, secrets redacted. Never throws.

## The command

```bash
npx @lovelaces-io/storyteller init
```

Installs the package, writes `storyteller.ts` (or `.js`) with your teller, and adds a short guide to `AGENTS.md` (or `CLAUDE.md` if you have one). `--no-install` skips the install. Running it again never overwrites your `storyteller.ts` and only refreshes its own section of the guide.

```bash
npx @lovelaces-io/storyteller upgrade
```

Lists every 0.x call in a project as `file:line`, with what to write instead. `--json` for agents. It reads files and changes nothing. See [UPGRADING.md](../UPGRADING.md).
