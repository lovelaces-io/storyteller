import { afterEach, describe, expect, it, vi } from "vitest";
import { ref, threads, turns } from "../src";
import { failingSync, snaggedCheckout, tell } from "./tell";

afterEach(() => vi.useRealTimers());

describe("turns", () => {
  it("finds each moment with a why, with when it happened and what came just before", async () => {
    const [story] = await tell({ who: "checkout" }, (teller, wait) => snaggedCheckout(teller, wait));
    expect(turns(story!)).toEqual([
      { path: [], at: 3900, description: "Gateway timeout, retrying", why: "gateway timeout", stopped: false, before: "Charging card" },
    ]);
  });

  it("reports a failure once, at the deepest point, and tells repeated chapters apart", async () => {
    const [story] = await tell({ who: "sync" }, (teller, wait) => failingSync(teller, wait));
    expect(turns(story!)).toEqual([
      { path: ["Reconcile account #2"], at: 25_200, description: "Rate limited, backing off", why: "429 from bank-api", stopped: false, before: "Fetched statements" },
      { path: ["Reconcile account #3"], at: 36_400, description: "Stopped", why: "503 from bank-api", stopped: true, before: "Fetched statements" },
    ]);
  });

  it("finds where a story that failed on its own stopped", async () => {
    const [story] = await tell({}, (teller, wait) =>
      teller.story("Checkout", (story) => {
        story("Charging card", { where: "stripe" });
        wait(800);
        throw new Error("card declined");
      }).catch(() => {})
    );
    expect(turns(story!)).toEqual([{ path: [], at: 800, description: "Stopped", why: "card declined", stopped: true, before: "Charging card" }]);
  });

  it("finds nothing in a story that went fine", async () => {
    const [story] = await tell({}, (teller) => teller.story("Resize image", (story) => story("Saved")));
    expect(turns(story!)).toEqual([]);
  });
});

describe("threads", () => {
  it("groups the same description and the same why across stories, most often first", async () => {
    const stories = await tell({ who: "shop" }, async (teller, wait) => {
      for (const order of ["a41", "b07", "c19"]) {
        await snaggedCheckout(teller, wait, order);
        wait(10_000);
      }
      await failingSync(teller, wait);
    });
    const found = threads(stories);
    expect(found.map(({ description, status, why, count }) => ({ description, status, why, count }))).toEqual([
      { description: "Checkout", status: "snag", why: "gateway timeout", count: 3 },
      { description: "Nightly sync", status: "failed", why: "503 from bank-api", count: 1 },
      { description: "Nightly sync", status: "snag", why: "429 from bank-api", count: 1 },
    ]);
    expect(found[0]!.refs).toEqual(stories.slice(0, 3).map(ref));
    expect(found[0]!.last).toBe(stories[2]!.when);
  });
});
