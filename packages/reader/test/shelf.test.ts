import { describe, expect, it, vi, afterEach } from "vitest";
import { check, ref, shelf, type Story } from "../src";
import { failingSync, snaggedCheckout, tell } from "./tell";

afterEach(() => vi.useRealTimers());

/** A 0.x story record, as Allora and Diffusion saved them */
const legacyRecord = { title: "Checkout complete", level: "Information", timestamp: "2026-11-02T09:14:22.000Z", notes: [{ note: "Charged", timestamp: "2026-11-02T09:14:21.000Z" }] };

describe("check", () => {
  it("accepts a story storyteller wrote, as an object or as JSON text", async () => {
    const [story] = await tell({ who: "checkout" }, (teller, wait) => snaggedCheckout(teller, wait));
    expect(check(story)).toEqual({ story });
    expect(check(JSON.stringify(story))).toEqual({ story });
  });

  it("says why a value isn't a story", () => {
    expect(check("not json")).toEqual({ reason: "not a story" });
    expect(check(42)).toEqual({ reason: "not a story" });
    expect(check({ description: "Checkout", when: "yesterday", status: "ok", took: 1, moments: [] })).toEqual({ reason: "bad time" });
    expect(check({ description: "Checkout", when: "2026-12-17T14:00:00.000Z", status: "fine", took: 1, moments: [] })).toEqual({ reason: "bad shape" });
    expect(check({ description: "Checkout", when: "2026-12-17T14:00:00.000Z", status: "ok", took: 1, moments: [{ description: "Started" }] })).toEqual({ reason: "bad time" });
  });

  it("names a 0.x record as legacy, not as broken", () => {
    expect(check(legacyRecord)).toEqual({ reason: "legacy" });
  });

  it("refuses a record over the size limit", async () => {
    const [story] = await tell({}, (teller) => teller.story("Import", (story) => story("Parsed", { what: { rows: "x".repeat(5000) } })));
    expect(check(story, { maxBytes: 1000 })).toEqual({ reason: "too large" });
    expect(check(story)).toHaveProperty("story");
  });
});

describe("ref", () => {
  it("is six characters, made from the story itself, the same every time", async () => {
    const [story] = await tell({ who: "checkout" }, (teller, wait) => snaggedCheckout(teller, wait));
    expect(ref(story!)).toMatch(/^[0-9a-f]{6}$/);
    expect(ref(JSON.parse(JSON.stringify(story)) as Story)).toBe(ref(story!));
  });

  it("differs for stories told at different times", async () => {
    const stories = await tell({ who: "checkout" }, async (teller, wait) => {
      await snaggedCheckout(teller, wait);
      await snaggedCheckout(teller, wait);
    });
    expect(ref(stories[0]!)).not.toBe(ref(stories[1]!));
  });
});

describe("shelf", () => {
  it("loads stories from JSON lines and keeps legacy records and other lines apart", async () => {
    const stories = await tell({ who: "checkout" }, async (teller, wait) => {
      await snaggedCheckout(teller, wait);
      await teller.story("Checkout", (story) => story("Cart checked"));
    });
    const text = [JSON.stringify(stories[0]), "server listening on :3000", JSON.stringify(legacyRecord), "", JSON.stringify(stories[1])].join("\n");
    const loaded = shelf(text);
    expect(loaded.size).toBe(2);
    expect(loaded.legacy).toEqual([legacyRecord]);
    expect(loaded.skipped).toBe(1);
  });

  it("finds stories inside hosted log lines that put a prefix before the JSON", async () => {
    const [story] = await tell({}, (teller) => teller.story("Resize image", (story) => story("Saved")));
    const loaded = shelf(`2026-12-17T14:00:00.012Z [info] ${JSON.stringify(story)}`);
    expect(loaded.stories).toEqual([story]);
  });

  it("loads an array of values, such as rows read from a database", async () => {
    const stories = await tell({}, async (teller) => {
      await teller.story("One", (story) => story("Done"));
      await teller.story("Two", (story) => story("Done"));
    });
    expect(shelf(stories.map((story) => ({ story })).map((row) => row.story)).size).toBe(2);
    expect(shelf(JSON.stringify(stories)).size).toBe(2);
  });

  it("narrows by status, time, text, who and speed, without changing the original", async () => {
    const stories = await tell({ who: "shop" }, async (teller, wait) => {
      await snaggedCheckout(teller, wait);
      wait(60_000);
      await failingSync(teller, wait);
      wait(60_000);
      await teller.story("Resize image", (story) => story("Saved", { where: "cdn" }));
    });
    const all = shelf(stories);
    expect(all.failed().stories.map((story) => story.description)).toEqual(["Nightly sync"]);
    expect(all.snags().stories.map((story) => story.description)).toEqual(["Checkout"]);
    expect(all.ok().stories.map((story) => story.description)).toEqual(["Resize image"]);
    expect(all.about("BANK-API").stories.map((story) => story.description)).toEqual(["Nightly sync"]);
    expect(all.about("a41").stories.map((story) => story.description)).toEqual(["Checkout"]);
    expect(all.by("shop").size).toBe(3);
    expect(all.by("someone else").size).toBe(0);
    expect(all.slowerThan("10s").stories.map((story) => story.description)).toEqual(["Nightly sync"]);
    expect(all.newest().first(1).stories.map((story) => story.description)).toEqual(["Resize image"]);
    expect(all.since(new Date(Date.parse(stories[2]!.when) - 1)).size).toBe(1);
    expect(all.until(new Date(Date.parse(stories[0]!.when) + 1)).size).toBe(1);
    expect(all.size).toBe(3);
  });

  it("reads durations like 90s, 5m, 1h and 2d from now", async () => {
    const stories = await tell({}, (teller) => teller.story("Recent", (story) => story("Done")), new Date(Date.now() - 30 * 60_000).toISOString());
    expect(shelf(stories).since("1h").size).toBe(1);
    expect(shelf(stories).since("5m").size).toBe(0);
    expect(() => shelf(stories).since("soon")).toThrow(/duration/);
  });

  it("finds a story by its ref", async () => {
    const stories = await tell({}, async (teller, wait) => {
      await teller.story("One", (story) => story("Done"));
      wait(1000);
      await teller.story("Two", (story) => story("Done"));
    });
    expect(shelf(stories).find(ref(stories[1]!))?.description).toBe("Two");
    expect(shelf(stories).find("000000")).toBeUndefined();
  });
});
