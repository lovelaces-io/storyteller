import { afterEach, describe, expect, it, vi } from "vitest";
import { runCommand, type CommandIo } from "../src/command";
import { ref, type Story } from "../src";
import { failingSync, snaggedCheckout, tell } from "./tell";

afterEach(() => vi.useRealTimers());

async function threeStories(): Promise<Story[]> {
  return tell({ who: "shop" }, async (teller, wait) => {
    await snaggedCheckout(teller, wait);
    wait(60_000);
    await failingSync(teller, wait);
    wait(60_000);
    await teller.story("Resize image", (story) => story("Saved", { where: "cdn" }));
  });
}

/** Run the command against files held in memory, collecting what it prints */
async function run(args: string[], files: Record<string, string> = {}, stdin?: string, stdoutIsTerminal = false) {
  let output = "";
  let errors = "";
  const io: CommandIo = {
    readFile: async (path) => {
      if (!(path in files)) throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
      return files[path]!;
    },
    readStdin: async () => stdin ?? "",
    stdinIsTerminal: stdin === undefined,
    stdoutIsTerminal,
    colors: false,
    write: (text) => void (output += text),
    writeError: (text) => void (errors += text),
  };
  const code = await runCommand(args, io);
  return { code, output, errors };
}

const legacyLine = JSON.stringify({ title: "Checkout complete", level: "Information", timestamp: "2026-11-02T09:14:22.000Z", notes: [] });

describe("storyreader", () => {
  it("skims a file by default and says on stderr what it skipped", async () => {
    const stories = await threeStories();
    const text = [...stories.map((story) => JSON.stringify(story)), "server listening on :3000"].join("\n");
    const { code, output, errors } = await run(["stories.jsonl"], { "stories.jsonl": text });
    expect(code).toBe(0);
    expect(output.trimEnd().split("\n")).toHaveLength(3);
    expect(output).toContain(`${ref(stories[1]!)}  failed  Nightly sync`);
    expect(errors).toBe("1 line that wasn't a story was skipped.\n");
  });

  it("reads stories piped in", async () => {
    const stories = await threeStories();
    const { output } = await run(["recap"], {}, stories.map((story) => JSON.stringify(story)).join("\n"));
    expect(output).toContain("3 stories · 1 ok · 1 snag · 1 failed");
  });

  it("narrows with filters before showing a view", async () => {
    const stories = await threeStories();
    const files = { "stories.jsonl": stories.map((story) => JSON.stringify(story)).join("\n") };
    expect((await run(["skim", "stories.jsonl", "--failed"], files)).output).not.toContain("Checkout");
    expect((await run(["skim", "stories.jsonl", "--about", "stripe"], files)).output.trimEnd().split("\n")).toHaveLength(1);
    expect((await run(["skim", "stories.jsonl", "--slower-than", "10s"], files)).output).toContain("Nightly sync");
    expect((await run(["skim", "stories.jsonl", "--newest", "--first", "1"], files)).output).toContain("Resize image");
    expect((await run(["skim", "stories.jsonl", "--by", "nobody"], files)).output).toBe("No stories.\n");
  });

  it("reads one story by its ref, as text, JSON or a whole HTML page", async () => {
    const stories = await threeStories();
    const files = { "stories.jsonl": stories.map((story) => JSON.stringify(story)).join("\n") };
    const sync = ref(stories[1]!);
    expect((await run(["gist", "stories.jsonl", sync], files)).output).toContain("Nightly sync failed after 36.4s");
    expect(JSON.parse((await run(["read", "stories.jsonl", sync, "--json"], files)).output)).toEqual(stories[1]);
    const page = (await run(["read", "stories.jsonl", sync, "--as", "html"], files)).output;
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain(".storyreader");
  });

  it("gists every story on the shelf when no ref is given", async () => {
    const stories = await threeStories();
    const files = { "stories.jsonl": stories.map((story) => JSON.stringify(story)).join("\n") };
    const { output } = await run(["gist", "stories.jsonl", "--failed", "--json"], files);
    expect(JSON.parse(output)).toHaveLength(1);
  });

  it("indents JSON for a person at a terminal and keeps it on one line for a program", async () => {
    const stories = await threeStories();
    const files = { "stories.jsonl": stories.map((story) => JSON.stringify(story)).join("\n") };
    const sync = ref(stories[1]!);
    const piped = (await run(["gist", "stories.jsonl", sync, "--json"], files)).output;
    const atTerminal = (await run(["gist", "stories.jsonl", sync, "--json"], files, undefined, true)).output;
    expect(piped.trimEnd().split("\n")).toHaveLength(1);
    expect(atTerminal).toContain('\n  "description": "Nightly sync",');
    expect(JSON.parse(atTerminal)).toEqual(JSON.parse(piped));
  });

  it("indents or compacts JSON when asked, wherever it goes", async () => {
    const stories = await threeStories();
    const files = { "stories.jsonl": stories.map((story) => JSON.stringify(story)).join("\n") };
    expect((await run(["recap", "stories.jsonl", "--json", "--pretty"], files)).output.split("\n").length).toBeGreaterThan(10);
    expect((await run(["recap", "stories.jsonl", "--json", "--compact"], files, undefined, true)).output.trimEnd().split("\n")).toHaveLength(1);
  });

  it("lists legacy records with the legacy view", async () => {
    const { output } = await run(["legacy", "old.jsonl"], { "old.jsonl": legacyLine });
    expect(output).toContain('legacy  2026-11-02 09:14:22  Information  "Checkout complete"');
  });

  it("says plainly what went wrong, with exit code 1", async () => {
    const stories = await threeStories();
    const files = { "stories.jsonl": JSON.stringify(stories[0]) };
    expect(await run(["skim", "missing.jsonl"], files)).toMatchObject({ code: 1, errors: "Can't read missing.jsonl.\n" });
    expect(await run(["read", "stories.jsonl", "000000"], files)).toMatchObject({ code: 1, errors: "No story with ref 000000.\n" });
    expect(await run(["skim", "stories.jsonl", "--since", "soon"], files)).toMatchObject({ code: 1 });
    expect(await run(["skim", "stories.jsonl", "--as", "pdf"], files)).toMatchObject({ code: 1, errors: "--as takes text, html or json.\n" });
    expect(await run(["skim", "stories.jsonl", "--fialed"], files)).toMatchObject({ code: 1, errors: "Unknown option --fialed. Run storyreader --help.\n" });
  });

  it("shows help when there's nothing to read", async () => {
    const { code, output } = await run([]);
    expect(code).toBe(0);
    expect(output).toContain("Usage: storyreader");
    expect((await run(["--help"])).output).toContain("--since");
  });
});
