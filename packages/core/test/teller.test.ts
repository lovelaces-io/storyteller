import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { storyteller, type Moment, type Story } from "../src/story";

/** A teller that prints nothing and keeps every finished story */
function quietTeller(settings: Parameters<typeof storyteller>[0] = {}) {
  const heard: Story[] = [];
  const teller = storyteller({ who: "shop", format: "none", audiences: [(story) => void heard.push(story)], ...settings });
  return { teller, heard };
}

/** The single story an audience heard, failing the test if there wasn't exactly one */
function only(heard: Story[]): Story {
  expect(heard).toHaveLength(1);
  return heard[0] as Story;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-17T14:30:00.000Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the record", () => {
  it("keeps every moment's fields in order: description, who, what, where, when, why", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", (story) => {
      story("Charging card", { why: "rate limited", where: "stripe", what: { total: 49.99 }, who: "worker" });
    });
    const moment = only(heard).moments[0] as Moment;
    expect(Object.keys(moment)).toEqual(["description", "who", "what", "where", "when", "why"]);
  });

  it("leaves out the fields a moment doesn't have", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", (story) => story("Started"));
    expect(only(heard).moments[0]).toEqual({ description: "Started", when: "2026-12-17T14:30:00.000Z" });
  });

  it("gives the story the same fields in the same order, then status, took and moments", async () => {
    const { teller, heard } = quietTeller({ where: "us-east" });
    await teller.story("Checkout", () => {});
    expect(Object.keys(only(heard))).toEqual(["description", "who", "where", "when", "status", "took", "moments"]);
  });

  it("sets when on every moment and how long the story took", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", (story) => {
      story("Started");
      vi.advanceTimersByTime(1500);
      story("Charged");
    });
    const story = only(heard);
    expect(story.moments.map((moment) => moment.when)).toEqual(["2026-12-17T14:30:00.000Z", "2026-12-17T14:30:01.500Z"]);
    expect(story.took).toBe(1500);
  });

  it("only writes a moment's who when it differs from the story's", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", (story) => {
      story("Started", { who: "shop" });
      story("Queued", { who: "worker" });
    });
    const [first, second] = only(heard).moments as [Moment, Moment];
    expect("who" in first).toBe(false);
    expect(second.who).toBe("worker");
  });
});

describe("adding moments", () => {
  it("takes a description with the Ws, or the Ws alone", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", (story) => {
      story("Charged", { what: { id: "ch_8f2" } });
      story({ what: { id: "ch_9a1" }, where: "stripe" });
    });
    const [first, second] = only(heard).moments as [Moment, Moment];
    expect(first.description).toBe("Charged");
    expect(second).toEqual({ what: { id: "ch_9a1" }, where: "stripe", when: "2026-12-17T14:30:00.000Z" });
  });

  it("files a bare object under what and a bare error under why, so nothing handed to it is lost", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", (story) => {
      // Not in the types: a runtime safety net for code that skips the Ws
      (story as unknown as (value: unknown) => void)({ status: 200, id: "ch_8f2" });
      (story as unknown as (value: unknown) => void)(new Error("gateway timeout"));
    });
    const [first, second] = only(heard).moments as [Moment, Moment];
    expect(first.what).toEqual({ status: 200, id: "ch_8f2" });
    expect(second.why).toMatchObject({ name: "Error", message: "gateway timeout" });
  });

  it("keeps an error's message, stack and cause in why", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", (story) => {
      story("Card declined", { why: new Error("gateway timeout", { cause: new Error("socket hang up") }) });
    });
    const why = (only(heard).moments[0] as Moment).why;
    expect(why).toMatchObject({ message: "gateway timeout", cause: { message: "socket hang up" } });
    expect(typeof (why as { stack?: unknown }).stack).toBe("string");
  });

  it("redacts secrets in the Ws", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Sign-in", (story) => story("Token issued", { what: { apiKey: "sk-live-abc123" } }));
    expect((only(heard).moments[0] as Moment).what).toEqual({ apiKey: "[redacted]" });
  });

  it("redacts environment-style secrets in text, by default", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Deploy", (story) => {
      story("Ran with API_KEY=abc", { what: "DB_PASSWORD=hunter2secret npm test", why: new Error("refused CLIENT_SECRET='a b'") });
    });
    const moment = only(heard).moments[0] as Moment;
    expect(moment.description).toBe("Ran with API_KEY=[redacted]");
    expect(moment.what).toBe("DB_PASSWORD=[redacted] npm test");
    expect((moment.why as { message: string }).message).toBe("refused CLIENT_SECRET=[redacted]");
  });

  it("runs a redact function on every text value, descriptions included", async () => {
    const mask = (text: string) => text.replace(/addr1\w+/g, "addr1…");
    const { teller, heard } = quietTeller({ redact: mask });
    await teller.story("Deposit addr1qxyz", (story) => story("From addr1qabc", { what: { wallet: "addr1qdef" } }));
    const story = only(heard);
    expect(story.description).toBe("Deposit addr1…");
    expect(story.moments[0]).toMatchObject({ description: "From addr1…", what: { wallet: "addr1…" } });
  });
});

describe("how a story ends", () => {
  it("ends as ok when the function returns, and passes its result through", async () => {
    const { teller, heard } = quietTeller();
    const total = await teller.story("Checkout", () => 49.99);
    expect(total).toBe(49.99);
    expect(only(heard).status).toBe("ok");
  });

  it("is a snag when any moment has a why", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", (story) => story("Retrying", { why: "rate limited" }));
    expect(only(heard).status).toBe("snag");
  });

  it("fails with the error as why when the function throws, then rethrows it unchanged", async () => {
    const { teller, heard } = quietTeller();
    const thrown = new Error("card declined");
    await expect(teller.story("Checkout", async () => { throw thrown; })).rejects.toBe(thrown);
    const story = only(heard);
    expect(story.status).toBe("failed");
    expect(story.why).toMatchObject({ message: "card declined" });
  });

  it("waits for every audience before it resolves", async () => {
    let saved = false;
    const teller = storyteller({ format: "none", audiences: [async () => { await Promise.resolve(); saved = true; }] });
    await teller.story("Checkout", () => {});
    expect(saved).toBe(true);
  });

  it("lets begin() be ended or failed by hand", async () => {
    const { teller, heard } = quietTeller();
    const first = teller.begin("Import", { what: { rows: 1204 } });
    first("Read rows");
    await first.end();
    const second = teller.begin("Sync");
    await second.fail(new Error("timeout"));
    expect(heard.map((story) => story.status)).toEqual(["ok", "failed"]);
    expect(heard[0]?.what).toEqual({ rows: 1204 });
  });

  it("ends only once, and ignores moments after the end with one note naming the story", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { teller, heard } = quietTeller();
    const story = teller.begin("Import");
    await story.end();
    await story.end();
    await story.fail(new Error("late"));
    story("Too late");
    story("Still too late");
    expect(only(heard).moments).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("Import");
  });

  it("keeps stories that run at the same time apart", async () => {
    const { teller, heard } = quietTeller();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const slow = teller.story("A", async (story) => { story("a started"); await gate; story("a charged"); });
    const fast = teller.story("B", (story) => { story("b started"); story("b charged"); });
    await fast;
    release();
    await slow;
    const byName = Object.fromEntries(heard.map((story) => [story.description, story.moments.map((moment) => moment.description)]));
    expect(byName).toEqual({ A: ["a started", "a charged"], B: ["b started", "b charged"] });
  });
});

describe("chapters", () => {
  it("lands a chapter inside its story, as a moment with its own moments", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", async (story) => {
      story("Charged");
      await story.chapter("Receipt", (receipt) => {
        receipt("Rendered");
        receipt("Sent");
      });
    });
    const chapter = only(heard).moments[1] as Story;
    expect(chapter.description).toBe("Receipt");
    expect(chapter.status).toBe("ok");
    expect(chapter.moments.map((moment) => moment.description)).toEqual(["Rendered", "Sent"]);
  });

  it("fails a chapter that throws, and the story with it unless the error is caught", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Checkout", async (story) => {
      await story.chapter("Receipt", () => { throw new Error("mailer down"); }).catch(() => {});
    });
    const story = only(heard);
    expect((story.moments[0] as Story).status).toBe("failed");
    expect(story.status).toBe("snag");
  });
});

describe("delivery", () => {
  it("never throws into the app when an audience breaks, and says which one", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const heard: Story[] = [];
    const teller = storyteller({
      format: "none",
      audiences: [{ name: "postgres", hear: () => { throw new Error("connection refused"); } }, (story) => void heard.push(story)],
    });
    await expect(teller.story("Checkout", () => {})).resolves.toBeUndefined();
    expect(heard).toHaveLength(1);
    expect(String(error.mock.calls[0]?.[0])).toContain("postgres");
  });

  it("hands audience failures to onAudienceError when one is given", async () => {
    const failures: string[] = [];
    const teller = storyteller({
      format: "none",
      audiences: [{ name: "postgres", hear: () => Promise.reject(new Error("down")) }],
      onAudienceError: (_error, audience) => void failures.push(audience),
    });
    await teller.story("Checkout", () => {});
    expect(failures).toEqual(["postgres"]);
  });

  it("drops deliveries past maxInFlight and counts them on the next story", async () => {
    const heard: Story[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const teller = storyteller({ format: "none", maxInFlight: 1, audiences: [async (story) => { heard.push(story); await gate; }] });
    const first = teller.begin("First");
    const second = teller.begin("Second");
    const firstEnded = first.end();
    await second.end();
    release();
    await firstEnded;
    await teller.story("Third", () => {});
    expect(heard.map((story) => story.description)).toEqual(["First", "Third"]);
    expect(heard[1]?.dropped).toBe(1);
  });

  it("flush() waits for everything still being delivered", async () => {
    let saved = 0;
    const teller = storyteller({ format: "none", audiences: [async () => { await new Promise((resolve) => setTimeout(resolve, 50)); saved++; }] });
    void teller.begin("A").end();
    void teller.begin("B").end();
    const flushed = teller.flush();
    await vi.advanceTimersByTimeAsync(50);
    await flushed;
    expect(saved).toBe(2);
  });
});

describe("settings", () => {
  it("prints one JSON line per story with format json", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const teller = storyteller({ who: "shop", format: "json" });
    await teller.story("Checkout", (story) => story("Started"));
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({ description: "Checkout", status: "ok" });
  });

  it("lets a setting in code win over an env var", async () => {
    vi.stubEnv("STORYTELLER_FORMAT", "json");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await storyteller({ format: "none" }).story("Checkout", () => {});
    expect(log).not.toHaveBeenCalled();
  });

  it("uses the env var when code leaves the setting out", async () => {
    vi.stubEnv("STORYTELLER_FORMAT", "json");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await storyteller({}).story("Checkout", () => {});
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("prints each moment as it happens with live, then the story as usual", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const teller = storyteller({ who: "shop", live: true, colors: false });
    await teller.story("Sync", (story) => {
      story("Fetching invoices");
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.mock.calls[0]?.[0])).toContain("Fetching invoices");
    });
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("labels live lines with the story's what, so stories running at once can be told apart", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const teller = storyteller({ who: "shop", live: true, colors: false });
    await Promise.all(["a41", "b07"].map((order) => teller.story("Checkout", { what: { order } }, (story) => story("Cart checked"))));
    const lines = log.mock.calls.map((call) => String(call[0]));
    expect(lines.some((line) => line.includes("Checkout {order=a41} › Cart checked") || line.includes("Checkout {order=a41}  Cart checked"))).toBe(true);
    expect(lines.some((line) => line.includes("{order=b07}"))).toBe(true);
  });
});

describe("every type is stored as JSON", () => {
  class Order {
    id = "a41";
    total = 4200n;
  }
  const circular: Record<string, unknown> = { name: "loop" };
  circular["self"] = circular;
  const zoo: Record<string, unknown> = {
    bigint: 12345678901234567890n,
    map: new Map<unknown, unknown>([["region", "us-east"], [{ shard: 1 }, "object key"]]),
    set: new Set([1, "two", 3n]),
    date: new Date("2026-12-17T14:30:00Z"),
    order: new Order(),
    error: new TypeError("bad input", { cause: new Error("root cause") }),
    symbol: Symbol("tag"),
    charge: function charge() {},
    nan: Number.NaN,
    regexp: /ab+c/gi,
    bytes: new Uint8Array([1, 2, 3]),
    circular,
    bare: Object.assign(Object.create(null), { bare: true }),
    boxed: new String("boxed"),
    promise: Promise.resolve(1),
  };

  it("never throws, never prints [object Object], and survives a JSON round trip", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Probe", (story) => {
      for (const [name, value] of Object.entries(zoo)) story(name, { what: value });
      story("Odd why", { why: { code: 7n, detail: { retry: true } } });
      story("Odd who", { who: 42n, where: new Map([["a", 1]]) });
    });
    const json = JSON.stringify(only(heard));
    expect(json).not.toContain("[object Object]");
    expect(JSON.parse(json)).toEqual(only(heard));
  });

  it("keeps an object given as why as the object, not as text", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Sync", (story) => story("Rejected", { why: { code: 7n, detail: { retry: true } } }));
    expect(only(heard).moments[0]?.why).toEqual({ code: "7n", detail: { retry: true } });
  });

  it("still reads an error-shaped object as an error", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Sync", (story) => story("Rejected", { why: { name: "HttpError", message: "503 from bank-api" } }));
    expect(only(heard).moments[0]?.why).toEqual({ name: "HttpError", message: "503 from bank-api" });
  });

  it("keeps null, which is an answer, and leaves out only what wasn't given", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Lookup", (story) => story("No match", { what: null }));
    expect(only(heard).moments[0]).toHaveProperty("what", null);
    expect(only(heard).moments[0]).not.toHaveProperty("where");
  });

  it("shows a boxed string as the string", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Probe", (story) => story("Boxed", { what: new String("boxed") }));
    expect(only(heard).moments[0]?.what).toBe("boxed");
  });

  it("names a Map's object keys by their contents", async () => {
    const { teller, heard } = quietTeller();
    await teller.story("Probe", (story) => story("Shards", { what: new Map([[{ shard: 1 }, "primary"]]) }));
    expect(only(heard).moments[0]?.what).toEqual({ "@type": "Map", entries: { '{"shard":1}': "primary" } });
  });
});
