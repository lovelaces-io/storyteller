import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { momentRows, row, storyteller, type OpenStory, type Story } from "../src/story";

/** Tell one story on a fake clock and hand back the record every audience gets */
async function tell(work: (story: OpenStory) => Promise<void> | void, failing = false): Promise<Story> {
  const heard: Story[] = [];
  const teller = storyteller({ who: "sync", format: "none", audiences: [(story) => void heard.push(story)] });
  await teller
    .story("Nightly sync", async (story) => {
      await work(story);
      if (failing) throw new Error("503 from bank-api");
    })
    .catch(() => undefined);
  return heard[0]!;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-17T14:30:00.000Z"));
});
afterEach(() => vi.useRealTimers());

describe("row", () => {
  it("gives the columns a stories table needs, and the whole story", async () => {
    const story = await tell((sync) => {
      vi.advanceTimersByTime(1200);
      sync("Fetched invoices", { what: { count: 42 } });
    });
    expect(row(story)).toEqual({
      ref: expect.stringMatching(/^[0-9a-f]{6}$/),
      description: "Nightly sync",
      who: "sync",
      status: "ok",
      when: "2026-12-17T14:30:00.000Z",
      took: 1200,
      why: null,
      story,
    });
  });

  it("says why a story failed, as text", async () => {
    const story = await tell(() => undefined, true);
    expect(row(story)).toMatchObject({ status: "failed", why: "503 from bank-api" });
  });

  it("says why a story snagged, from the first snag, even inside a chapter", async () => {
    const story = await tell(async (sync) => {
      await sync.chapter("Reconcile account", (chapter) => {
        chapter("Rate limited, backing off", { why: "429 from bank-api" });
      });
    });
    expect(row(story)).toMatchObject({ status: "snag", why: "429 from bank-api" });
  });

  it("keeps a who that isn't text as JSON text, so the column has one type", async () => {
    const heard: Story[] = [];
    await storyteller({ who: { service: "sync", region: "us-east" }, format: "none", audiences: [(story) => void heard.push(story)] }).story("Nightly sync", () => undefined);
    expect(row(heard[0]!).who).toBe('{"service":"sync","region":"us-east"}');
  });

  it("gives the same ref every time for the same story", async () => {
    const story = await tell(() => undefined);
    expect(row(story).ref).toBe(row(structuredClone(story)).ref);
  });
});

describe("momentRows", () => {
  it("gives one row per moment, in order, with chapters named the way storyreader names them", async () => {
    const story = await tell(async (sync) => {
      sync("Loaded accounts", { what: { accounts: 2 } });
      for (const account of ["acct-1", "acct-2"]) {
        await sync.chapter("Reconcile account", (chapter) => {
          vi.advanceTimersByTime(500);
          chapter("Fetched statements", { where: "bank-api", what: { account } });
        });
      }
    });
    const rows = momentRows(story);
    expect(rows.map((moment) => [moment.index, moment.path, moment.description])).toEqual([
      [0, [], "Loaded accounts"],
      [1, ["Reconcile account #1"], "Fetched statements"],
      [2, ["Reconcile account #2"], "Fetched statements"],
    ]);
    expect(rows[2]).toEqual({
      ref: row(story).ref,
      index: 2,
      path: ["Reconcile account #2"],
      description: "Fetched statements",
      who: null,
      what: '{"account":"acct-2"}',
      where: "bank-api",
      when: "2026-12-17T14:30:01.000Z",
      at: 1000,
      why: null,
    });
  });

  it("keeps a snag's why as text", async () => {
    const story = await tell((sync) => {
      sync("Retrying", { why: new Error("gateway timeout") });
    });
    expect(momentRows(story)[0]).toMatchObject({ description: "Retrying", why: "gateway timeout" });
  });

  it("gives nothing for a story with no moments", async () => {
    expect(momentRows(await tell(() => undefined))).toEqual([]);
  });
});
