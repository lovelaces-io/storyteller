import { afterEach, describe, expect, it, vi } from "vitest";
import { gist, legacy, read, recap, ref, shelf, skim, styles, type Story } from "../src";
import { failingSync, snaggedCheckout, tell } from "./tell";

afterEach(() => vi.useRealTimers());

/** A checkout with a snag, a failed sync and a resize that went fine, a minute apart */
async function threeStories(): Promise<Story[]> {
  return tell({ who: "shop" }, async (teller, wait) => {
    await snaggedCheckout(teller, wait);
    wait(60_000);
    await failingSync(teller, wait);
    wait(60_000);
    await teller.story("Resize image", (story) => story("Saved", { where: "cdn" }));
  });
}

const legacyRecord = { title: "Checkout complete", level: "Information", timestamp: "2026-11-02T09:14:22.000Z", notes: [] };

describe("read: all of one story", () => {
  it("shows every moment and chapter with its time from the start", async () => {
    const [story] = await tell({ who: "checkout" }, (teller, wait) => snaggedCheckout(teller, wait));
    expect(read(story!)).toBe(
      [
        `snag  Checkout {order=a41}  checkout · 14:00:00 · 4.8s  [${ref(story!)}]`,
        "  +0.2s  Cart checked  {items=3}",
        "  +0.6s  Charging card  @stripe",
        "  +3.9s  snag  Gateway timeout, retrying  @stripe",
        "         why: gateway timeout",
        "  +4.2s  Charge succeeded  {amount=4200}",
        "  +4.2s  Receipt  0.5s",
        "  +4.4s    Rendered",
        "  +4.7s    Sent  @mailer",
      ].join("\n")
    );
  });

  it("ends a failed story with why it stopped", async () => {
    const [, sync] = await threeStories();
    const lines = read(sync!).split("\n");
    expect(lines[0]).toBe(`failed  Nightly sync  shop · 14:01:04 · 36.4s  [${ref(sync!)}]`);
    expect(lines).toContain(" +11.2s  Reconcile account  snag  19.0s");
    expect(lines.at(-1)).toBe(" +36.4s  failed: 503 from bank-api");
  });

  it("gives the whole record as JSON, and a folding page as HTML", async () => {
    const [, sync] = await threeStories();
    expect(read(sync!, { as: "json" })).toEqual(sync);
    const html = read(sync!, { as: "html" });
    expect(html).toContain('<article class="storyreader sr-read sr-failed">');
    expect(html.match(/<details class="sr-chapter" open>/g)).toHaveLength(2);
    expect(html.match(/<details class="sr-chapter">/g)).toHaveLength(1);
  });
});

describe("gist: what mattered in one story", () => {
  it("says how it went and where it went wrong, in sentences", async () => {
    const [story] = await tell({ who: "checkout" }, (teller, wait) => snaggedCheckout(teller, wait));
    expect(gist(story!)).toBe(
      [
        `Checkout {order=a41} hit a snag after 4.8s. checkout, 1 chapter, 6 moments, 14:00:00.  [${ref(story!)}]`,
        '  +3.9s  "Gateway timeout, retrying", because gateway timeout.',
        '         just before: "Charging card"',
        "  It carried on and ended with a snag.",
      ].join("\n")
    );
  });

  it("names the chapter a failure happened in, once, and the slowest chapter", async () => {
    const [, sync] = await threeStories();
    expect(gist(sync!)).toBe(
      [
        `Nightly sync failed after 36.4s. shop, 3 chapters, 7 moments, 14:01:04.  [${ref(sync!)}]`,
        '  +25.2s  in Reconcile account #2: "Rate limited, backing off", because 429 from bank-api.',
        '         just before: "Fetched statements"',
        "  It stopped in Reconcile account #3 at +36.4s, because 503 from bank-api.",
        '         last moment: "Fetched statements"',
        "  Slowest chapter: Reconcile account #2, 19.0s.",
      ].join("\n")
    );
  });

  it("is one line for a story that went fine", async () => {
    const [, , resize] = await threeStories();
    expect(gist(resize!)).toBe(`Resize image went fine after 0.0s. shop, 1 moment, 14:02:41.  [${ref(resize!)}]`);
  });

  it("gives an agent the same facts as small JSON", async () => {
    const [, sync] = await threeStories();
    expect(gist(sync!, { as: "json" })).toEqual({
      ref: ref(sync!),
      description: "Nightly sync",
      who: "shop",
      status: "failed",
      took: 36_400,
      when: sync!.when,
      moments: 7,
      chapters: 3,
      turns: [
        { path: ["Reconcile account #2"], at: 25_200, description: "Rate limited, backing off", why: "429 from bank-api", stopped: false, before: "Fetched statements" },
        { path: ["Reconcile account #3"], at: 36_400, description: "Stopped", why: "503 from bank-api", stopped: true, before: "Fetched statements" },
      ],
      slowestChapter: { description: "Reconcile account #2", took: 19_000 },
    });
  });
});

describe("skim: one line per story", () => {
  it("lines up time, ref, status, description, who, how long and why", async () => {
    const stories = await threeStories();
    const [checkout, sync, resize] = stories.map(ref);
    expect(skim(stories)).toBe(
      [
        `14:00:00  ${checkout}  snag    Checkout {order=a41}  shop   4.8s  why: gateway timeout`,
        `14:01:04  ${sync}  failed  Nightly sync          shop  36.4s  why: 503 from bank-api`,
        `14:02:41  ${resize}  ok      Resize image          shop   0.0s`,
      ].join("\n")
    );
  });

  it("says how many legacy records it left out", async () => {
    const stories = await threeStories();
    const loaded = shelf([...stories, legacyRecord]);
    expect(skim(loaded).split("\n").at(-1)).toBe("1 legacy record (0.x) not shown.");
    expect(skim(loaded, { as: "json" })).toMatchObject({ legacy: 1 });
  });

  it("says so when there's nothing to show", () => {
    expect(skim([])).toBe("No stories.");
  });
});

describe("recap: what happened over a period", () => {
  it("counts, groups what kept happening, and lists the slowest and latest failures", async () => {
    const stories = await threeStories();
    const text = recap(stories);
    expect(text.split("\n")[0]).toBe("2026-12-17 14:00 to 14:02 · 3 stories · 1 ok · 1 snag · 1 failed");
    expect(text).toContain("What kept happening");
    expect(text).toContain("1×  failed  Nightly sync  503 from bank-api");
    expect(text).toContain("Slowest");
    expect(text).toContain(`36.4s  Nightly sync  ${ref(stories[1]!)}`);
    expect(text).toContain("Latest failures");
  });

  it("gives an agent the same answer as small JSON", async () => {
    const stories = await threeStories();
    const answer = recap(stories, { as: "json" });
    expect(answer).toMatchObject({ stories: 3, ok: 1, snag: 1, failed: 1 });
    expect(answer.threads).toHaveLength(3);
    expect(answer.slowest[0]).toEqual({ ref: ref(stories[1]!), description: "Nightly sync", took: 36_400 });
    expect(answer.latestFailures).toEqual([{ ref: ref(stories[1]!), when: stories[1]!.when, description: "Nightly sync", why: "503 from bank-api" }]);
  });
});

describe("recap names which one failed", () => {
  it("shows a failure's what, so the order that failed is right there", async () => {
    const stories = await tell({ who: "checkout" }, (teller) =>
      teller.story("Checkout", { what: { order: "b07" } }, () => {
        throw new Error("card declined");
      }).catch(() => {})
    );
    expect(recap(stories)).toContain(`${ref(stories[0]!)}  Checkout {order=b07}  card declined`);
    expect(recap(stories, { as: "json" }).latestFailures[0]).toMatchObject({ what: { order: "b07" } });
  });
});

describe("legacy: 0.x records, as they were saved", () => {
  it("lists them labeled and unformatted", () => {
    const loaded = shelf([legacyRecord]);
    expect(legacy(loaded)).toBe('legacy  2026-11-02 09:14:22  Information  "Checkout complete"  (0.x record, shown as saved)');
    expect(legacy(loaded, { as: "json" })).toEqual([legacyRecord]);
    expect(legacy(shelf([]))).toBe("No legacy records.");
  });
});

describe("every view", () => {
  it("escapes what it shows in HTML, since records come from places you can't trust", async () => {
    const [story] = await tell({}, (teller) => teller.story('<img src=x onerror="alert(1)">', (story) => story("<script>bad()</script>", { what: { note: "</div>" } })));
    for (const html of [read(story!, { as: "html" }), gist(story!, { as: "html" }), skim([story!], { as: "html" }), recap([story!], { as: "html" })]) {
      expect(html).not.toMatch(/<script|<img|<\/div>"/);
      expect(html).toContain("&lt;");
    }
  });

  it("colors status words for a terminal only when asked", async () => {
    const stories = await threeStories();
    expect(skim(stories, { colors: true })).toContain("\u001b[");
    expect(skim(stories)).not.toContain("\u001b[");
  });

  it("ships a small stylesheet for the HTML", () => {
    expect(styles).toContain(".storyreader");
  });
});
