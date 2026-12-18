import { vi } from "vitest";
import { storyteller, type Story as WrittenStory } from "@lovelaces-io/storyteller";
import type { Story } from "../src";

/** Settings for one teller, minus what tests control */
type TellerSettings = Omit<NonNullable<Parameters<typeof storyteller>[0]>, "format" | "audiences">;

/**
 * Tell stories with the real storyteller on a fake clock that starts at `start`
 * and moves only when the work calls `wait`. Returns every story it heard.
 */
export async function tell(
  settings: TellerSettings,
  work: (teller: ReturnType<typeof storyteller>, wait: (milliseconds: number) => void) => Promise<unknown>,
  start = "2026-12-17T14:00:00.000Z"
): Promise<Story[]> {
  const heard: WrittenStory[] = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(start));
  try {
    const teller = storyteller({ ...settings, format: "none", audiences: [(story) => void heard.push(story)] });
    await work(teller, (milliseconds) => vi.setSystemTime(new Date(Date.now() + milliseconds)));
    await teller.flush();
  } finally {
    vi.useRealTimers();
  }
  // The reader's own types describe the same JSON; a round trip proves it's plain data
  return JSON.parse(JSON.stringify(heard)) as Story[];
}

/** A checkout that hits a gateway timeout, retries and succeeds */
export function snaggedCheckout(teller: ReturnType<typeof storyteller>, wait: (milliseconds: number) => void, order = "a41") {
  return teller.story("Checkout", { what: { order } }, async (story) => {
    wait(200);
    story("Cart checked", { what: { items: 3 } });
    wait(400);
    story("Charging card", { where: "stripe" });
    wait(3300);
    story("Gateway timeout, retrying", { where: "stripe", why: "gateway timeout" });
    wait(300);
    story("Charge succeeded", { what: { amount: 4200 } });
    await story.chapter("Receipt", (receipt) => {
      wait(200);
      receipt("Rendered");
      wait(300);
      receipt("Sent", { where: "mailer" });
    });
    wait(100);
  });
}

/** A nightly sync whose second account hits a rate limit and whose third fails */
export function failingSync(teller: ReturnType<typeof storyteller>, wait: (milliseconds: number) => void) {
  return teller
    .story("Nightly sync", async (story) => {
      wait(200);
      story("Loaded accounts", { what: { accounts: 3 } });
      for (const account of ["acct-1", "acct-2", "acct-3"]) {
        await story.chapter("Reconcile account", async (chapter) => {
          wait(6000);
          chapter("Fetched statements", { what: { account }, where: "bank-api" });
          if (account === "acct-2") {
            wait(8000);
            chapter("Rate limited, backing off", { where: "bank-api", why: "429 from bank-api" });
          }
          if (account === "acct-3") {
            wait(200);
            throw new Error("503 from bank-api");
          }
          wait(5000);
          chapter("Matched payments");
        });
      }
    })
    .catch(() => {});
}
