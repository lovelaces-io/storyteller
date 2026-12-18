import { describe, expect, it } from "vitest";
import { isStory, momentRows, row, type Story as WrittenStory } from "@lovelaces-io/storyteller";
import { ref, turns } from "../src";
import { failingSync, snaggedCheckout, tell } from "./tell";

/** A story read back from JSON, as storyteller's own type, checked rather than cast */
function written(story: unknown): WrittenStory {
  if (!isStory(story)) throw new Error("not a story");
  return story;
}

// Storyteller writes rows; storyreader names stories and chapters. A saved row
// only helps if both give the same answers, so this holds them together.
describe("storyteller's rows and storyreader", () => {
  it("give a story the same ref", async () => {
    const [checkout] = await tell({ who: "checkout" }, (teller, wait) => snaggedCheckout(teller, wait));
    const [sync] = await tell({ who: { service: "sync", region: "us-east" } }, (teller, wait) => failingSync(teller, wait));
    expect(row(written(checkout)).ref).toBe(ref(checkout!));
    expect(row(written(sync)).ref).toBe(ref(sync!));
  });

  it("name repeated chapters the same way", async () => {
    const [sync] = await tell({ who: "sync" }, (teller, wait) => failingSync(teller, wait));
    const snagPaths = momentRows(written(sync)).filter((moment) => moment.why !== null).map((moment) => moment.path);
    const turnPaths = turns(sync!).filter((turn) => !turn.stopped).map((turn) => turn.path);
    expect(snagPaths).toEqual(turnPaths);
  });
});
