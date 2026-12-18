import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findOldCalls, formatOldCalls } from "../src/upgrade";

let root: string;

/** Write a file into the scratch project, making folders as needed */
function write(path: string, content: string): void {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "storyteller-upgrade-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("findOldCalls", () => {
  it("lists each old call with its file, line and 1.0 replacement", () => {
    write(
      "src/lib/story.ts",
      [
        'import { Storyteller, dbAudience } from "@lovelaces-io/storyteller";',
        'export const story = new Storyteller({ origin: { who: "shop" } });',
        "story.audience.add(dbAudience(insert));",
      ].join("\n")
    );
    write(
      "src/checkout.ts",
      [
        'import { story } from "./lib/story";',
        'story.report("Charged", { what: charge });',
        'story.report("Retrying", { level: "warn", error });',
        'story.finish("Checkout failed", { level: "oops", error }).to("db");',
        'story.oops("Declined", error);',
      ].join("\n")
    );
    const calls = findOldCalls(root);
    expect(calls.map((call) => `${call.file}:${call.line} ${call.call}`)).toEqual([
      "src/checkout.ts:2 report()",
      "src/checkout.ts:3 report()",
      "src/checkout.ts:4 finish()",
      "src/checkout.ts:5 oops()",
      "src/lib/story.ts:2 new Storyteller()",
      "src/lib/story.ts:3 dbAudience()",
    ]);
    const byLine = Object.fromEntries(calls.map((call) => [`${call.file}:${call.line}`, call.replacement]));
    expect(byLine["src/checkout.ts:2"]).toContain('story("Charged"');
    expect(byLine["src/checkout.ts:3"]).toContain("why");
    expect(byLine["src/checkout.ts:4"]).toContain("story.fail(error)");
    expect(byLine["src/checkout.ts:4"]).toContain(".to()");
  });

  it("finds old calls through a project's own wrapper, without flagging console or other loggers", () => {
    write(
      "app/route.ts",
      [
        'import { log } from "@/lib/log";',
        'log.finish("Saved");',
        'console.warn("careful");',
        'logger.warn("from pino");',
        "export function formatStory(memory) { return memory.title; }",
      ].join("\n")
    );
    expect(findOldCalls(root).map((call) => `${call.line} ${call.call}`)).toEqual(["2 finish()"]);
  });

  it("leaves the 1.0 API alone", () => {
    write(
      "src/new.ts",
      [
        'import { storyteller } from "@lovelaces-io/storyteller";',
        'export const teller = storyteller({ who: "shop" });',
        'await teller.story("Checkout", async (story) => {',
        '  story("Started", { what: cart });',
        '  await story.chapter("Receipt", (receipt) => receipt("Sent"));',
        "  await story.end();",
        "});",
      ].join("\n")
    );
    expect(findOldCalls(root)).toEqual([]);
  });

  it("flags 0.x chapters, which take an object, but not 1.0 chapters, which take a description", () => {
    write("src/job.ts", ['const child = story.chapter({ origin: { what: "receipt" } });', 'story.chapter("Receipt", work);'].join("\n"));
    expect(findOldCalls(root).map((call) => call.line)).toEqual([1]);
  });

  it("skips comments, dependencies, build output and hidden folders", () => {
    write("src/a.ts", ['// story.report("example in a comment")', ' * story.finish("in a JSDoc block")'].join("\n"));
    write("node_modules/pkg/index.js", 'story.report("not ours");');
    write("dist/index.js", 'story.report("built");');
    write(".claude/worktrees/copy/src/a.ts", 'story.report("a copy");');
    expect(findOldCalls(root)).toEqual([]);
  });

  it("skips every line of a block comment, not just ones that start with *", () => {
    write("src/a.ts", ["/* A note on the mock:", "   report().finish() calls work against it. */", 'story.report("real");'].join("\n"));
    expect(findOldCalls(root).map((call) => call.line)).toEqual([3]);
  });

  it("reads a level given as a plain second argument, as project wrappers do", () => {
    write("src/a.ts", ["story.finish(`${title}: ${reason}`, 'oops');", "story.finish('Partly done', 'warn');"].join("\n"));
    const [failed, partly] = findOldCalls(root);
    expect(failed?.replacement).toContain("story.fail(error)");
    expect(partly?.replacement).toContain("story.end()");
  });

  it("flags storyteller-view imports, which move to storyreader", () => {
    write("src/admin.tsx", 'import { renderStory } from "@lovelaces-io/storyteller-view";');
    const [call] = findOldCalls(root);
    expect(call?.call).toBe("storyteller-view");
    expect(call?.replacement).toContain("@lovelaces-io/storyreader");
  });

  it("never changes a file", () => {
    write("src/checkout.ts", 'story.report("Charged");');
    findOldCalls(root);
    expect(readFileSync(join(root, "src/checkout.ts"), "utf8")).toBe('story.report("Charged");');
  });
});

describe("formatOldCalls", () => {
  it("says there's nothing to change when there isn't", () => {
    expect(formatOldCalls([])).toContain("No old Storyteller calls");
  });

  it("groups calls by file, says nothing was changed, and ends with a prompt for an agent", () => {
    write("src/checkout.ts", 'story.report("Charged");\nstory.finish("Done");');
    const text = formatOldCalls(findOldCalls(root));
    expect(text).toContain("2 old calls in 1 file");
    expect(text).toContain("Nothing was changed");
    expect(text).toContain("src/checkout.ts");
    expect(text).toContain("upgrade --json");
  });
});
