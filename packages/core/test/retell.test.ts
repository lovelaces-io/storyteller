import { describe, expect, it } from "vitest";
import { isStory, retell, type Story } from "../src/story";

/** HH:MM:SS for an ISO time, in local time like the card */
function clock(iso: string): string {
  const date = new Date(iso);
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
}

const checkout: Story = {
  description: "Checkout",
  who: "shop",
  when: "2026-12-17T14:30:00.000Z",
  status: "snag",
  took: 4012,
  moments: [
    { description: "Started", what: { items: 3 }, when: "2026-12-17T14:30:00.140Z" },
    { description: "Card declined, retrying", where: "stripe", when: "2026-12-17T14:30:03.015Z", why: { name: "Error", message: "gateway timeout" } },
    {
      description: "Receipt",
      when: "2026-12-17T14:30:04.000Z",
      status: "ok",
      took: 300,
      moments: [{ description: "Sent", who: "mailer", when: "2026-12-17T14:30:04.300Z" }],
    },
  ],
};

describe("retell", () => {
  it("prints a header, one line per moment with its Ws, a why under a snag, and chapters indented", () => {
    expect(retell(checkout)).toBe(
      [
        "snag  Checkout  shop · 4.0s · 3 moments",
        `${clock("2026-12-17T14:30:00.140Z")}  Started  {items=3}`,
        `${clock("2026-12-17T14:30:03.015Z")}  snag  Card declined, retrying  @stripe`,
        "          why: gateway timeout",
        `${clock("2026-12-17T14:30:04.000Z")}  Receipt  0.3s`,
        `${clock("2026-12-17T14:30:04.300Z")}    Sent  mailer`,
      ].join("\n")
    );
  });

  it("shows why a failed story failed, on its last line", () => {
    const failed: Story = { description: "Sync", when: "2026-12-17T05:36:50.000Z", status: "failed", took: 100, moments: [], why: "rate limited" };
    expect(retell(failed).split("\n").at(-1)).toBe("          why: rate limited");
  });

  it("colors only when asked", () => {
    expect(retell(checkout)).not.toContain("\x1b[");
    expect(retell(checkout, { colors: true })).toContain("\x1b[");
  });
});

describe("isStory", () => {
  it("accepts a story record, including one parsed from JSON", () => {
    expect(isStory(JSON.parse(JSON.stringify(checkout)))).toBe(true);
  });

  it("rejects anything missing a story's fields", () => {
    expect(isStory(null)).toBe(false);
    expect(isStory({ description: "Checkout" })).toBe(false);
    expect(isStory({ ...checkout, status: "Error" })).toBe(false);
  });
});

describe("a why that isn't an error", () => {
  it("prints the value as compact JSON, not [object Object]", () => {
    const card = retell({ description: "Sync", when: "2026-12-17T14:30:00.000Z", status: "snag", took: 10, moments: [{ description: "Rejected", when: "2026-12-17T14:30:00.000Z", why: { code: "7n", retry: true } }] }, { colors: false });
    expect(card).toContain('why: {"code":"7n","retry":true}');
    expect(card).not.toContain("[object Object]");
  });
});

describe("the story's own what", () => {
  it("shows on the card's first line, so you can tell which order it was", () => {
    const card = retell({ description: "Checkout", who: "checkout", what: { order: "a41" }, when: "2026-12-17T14:30:00.000Z", status: "ok", took: 1200, moments: [] }, { colors: false });
    expect(card.split("\n")[0]).toBe("ok  Checkout {order=a41}  checkout · 1.2s · 0 moments");
  });
});
