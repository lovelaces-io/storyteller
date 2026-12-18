import { describe, expect, it } from "vitest";
import { formatJson } from "../src/json";

const answer = {
  ref: "c7f757",
  description: "Nightly sync",
  status: "failed",
  took: 53032,
  stopped: true,
  missing: null,
  turns: [
    { path: ["Reconcile account #2"], at: 34552, description: "Rate limited, backing off", why: "429 from bank-api", stopped: false, before: "Fetched statements" },
  ],
  slowestChapter: { description: "Reconcile account #2", took: 30576 },
};

describe("formatJson", () => {
  it("is still JSON, and reads back as the same value", () => {
    expect(JSON.parse(formatJson(answer))).toEqual(answer);
  });

  it("keeps short values on one line and breaks only the ones that don't fit", () => {
    const text = formatJson(answer);
    expect(text).toContain('    "path": ["Reconcile account #2"],');
    expect(text).toContain('  "slowestChapter": { "description": "Reconcile account #2", "took": 30576 }');
    expect(Math.max(...text.split("\n").map((line) => line.length))).toBeLessThanOrEqual(80);
  });

  it("colors keys, strings and numbers only when asked", () => {
    expect(formatJson(answer)).not.toContain("\u001b[");
    const colored = formatJson(answer, { colors: true });
    expect(colored).toContain("\u001b[");
    const withoutColors = ["36", "32", "33", "35", "0"].reduce((text, code) => text.split(`\u001b[${code}m`).join(""), colored);
    expect(JSON.parse(withoutColors)).toEqual(answer);
  });

  it("prints empty arrays and objects plainly", () => {
    expect(formatJson({ moments: [], what: {} })).toBe('{ "moments": [], "what": {} }');
  });
});
