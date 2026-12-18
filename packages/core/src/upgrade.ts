import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
/** Where the upgrade guide lives, so every message can link to it */
export const UPGRADE_GUIDE = "https://github.com/lovelaces-io/storyteller/blob/main/UPGRADING.md";

/** One old Storyteller call found in a project, and what to write in 1.0 */
export type OldCall = {
  /** Path from the project root, with forward slashes */
  file: string;
  line: number;
  column: number;
  /** The old call, as people write it: `report()`, `new Storyteller()` */
  call: string;
  /** The line as it is now, trimmed */
  code: string;
  /** What to write instead */
  replacement: string;
};

/**
 * A pattern for one old call. `importing` rules only apply in files that import
 * Storyteller, so a project's own `formatStory` isn't flagged; method rules
 * apply everywhere, because projects call them through their own wrappers.
 */
type Rule = {
  call: string;
  pattern: RegExp;
  scope: "anywhere" | "importing";
  replacement: (line: string) => string;
};

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"]);
const SKIPPED_FOLDERS = new Set(["node_modules", "dist", "build", "out", "coverage"]);
const LARGEST_FILE = 1_000_000;
const IMPORTS_STORYTELLER = /["']@lovelaces-io\/storyteller(?:\/[\w/]+)?["']/;

/** The first quoted argument of a call, such as `"Charged"` in `story.report("Charged", …)` */
function firstArgument(line: string, method: string): string {
  const match = new RegExp(`\\.${method}\\(\\s*(["'\`][^"'\`]*["'\`])`).exec(line);
  return match?.[1] ?? '"description"';
}

/** Whether a call on this line sets a level, as an option (`{ level: "oops" }`) or a plain last argument (`, "oops")`) */
function levelOn(line: string): "warn" | "oops" | undefined {
  if (/level:\s*["'](?:oops|error|Error)["']|,\s*["'](?:oops|error|Error)["']\s*\)/.test(line)) return "oops";
  if (/level:\s*["'](?:warn|warning|Warning)["']|,\s*["'](?:warn|warning|Warning)["']\s*\)/.test(line)) return "warn";
  return undefined;
}

const RULES: Rule[] = [
  {
    call: "report()",
    pattern: /\.report\(/,
    scope: "anywhere",
    replacement: (line) =>
      levelOn(line)
        ? `story(${firstArgument(line, "report")}, { why: error }): a moment with a why is a snag`
        : `story(${firstArgument(line, "report")}, { who, what, where })`,
  },
  {
    call: "finish()",
    pattern: /\.finish\(/,
    scope: "anywhere",
    replacement: (line) => {
      const ending = levelOn(line) === "oops" ? "story.fail(error)" : "story.end()";
      const routed = /\.finish\([^)]*\)\s*\.to\(/.test(line) ? "; drop .to(): every audience hears every story" : "";
      return `${ending}, or let teller.story() end it; the description is given at the start${routed}`;
    },
  },
  { call: "oops()", pattern: /\.oops\(/, scope: "anywhere", replacement: () => 'story.fail(error) if the work stopped, or story("description", { why: error }) if it went on' },
  { call: "warn()", pattern: /\b(?:story|storyteller|teller|log|chapter)\.warn\(/, scope: "anywhere", replacement: () => 'story("description", { why: "the reason" }): a snag' },
  { call: "tell()", pattern: /\.tell\(/, scope: "anywhere", replacement: () => "story.end()" },
  { call: "note()", pattern: /\.note\(/, scope: "anywhere", replacement: (line) => `story(${firstArgument(line, "note")}, { what })` },
  { call: "narrate()", pattern: /\.narrate\(/, scope: "anywhere", replacement: () => "storyteller({ live: true }), or STORYTELLER_LIVE=1" },
  { call: "chapter({ origin })", pattern: /\.chapter\(\s*(?:\{|\))/, scope: "anywhere", replacement: () => 'story.chapter("description", (chapter) => { ... }), which lands inside its story' },
  { call: "new Storyteller()", pattern: /\bnew Storyteller\(/, scope: "importing", replacement: () => 'storyteller({ who }) once, then teller.story("description", (story) => { ... }) per piece of work' },
  { call: "useStoryteller()", pattern: /\buseStoryteller\(/, scope: "importing", replacement: () => "storyteller({ who }) once in storyteller.ts, then import teller from it" },
  { call: "dbAudience()", pattern: /\bdbAudience\(/, scope: "importing", replacement: () => "storyteller({ audiences: [(story) => insert(story)] }): it hears every story" },
  { call: "formatStory()", pattern: /\bformatStory\(/, scope: "importing", replacement: () => "retell(story)" },
  { call: "consoleAudience()", pattern: /\bconsoleAudience\(/, scope: "importing", replacement: () => 'nothing: printing is built in; storyteller({ format: "text" })' },
  { call: "ndjsonAudience()", pattern: /\bndjsonAudience\(/, scope: "importing", replacement: () => 'storyteller({ format: "json" })' },
  { call: "storeAudience()", pattern: /\bstoreAudience\(/, scope: "importing", replacement: () => 'an audience that saves it: (story) => appendFile("stories.jsonl", JSON.stringify(story) + "\\n")' },
  { call: "stories()", pattern: /\bstories\(/, scope: "importing", replacement: () => 'shelf(stories) from "@lovelaces-io/storyreader"' },
  { call: "writeStoryReport()", pattern: /\bwriteStoryReport\(/, scope: "importing", replacement: () => 'recap(stories) from "@lovelaces-io/storyreader", or npx @lovelaces-io/storyreader recap stories.jsonl' },
  {
    call: "storyteller-view",
    pattern: /["']@lovelaces-io\/storyteller-view["']/,
    scope: "anywhere",
    replacement: () => 'read(story, { as: "html" }) or read(story) from "@lovelaces-io/storyreader"',
  },
  {
    call: "storyteller-mcp",
    pattern: /["']@lovelaces-io\/storyteller-mcp["']/,
    scope: "anywhere",
    replacement: () => "not part of 1.0: keep 0.1, or have the agent run npx @lovelaces-io/storyreader recap stories.jsonl --json",
  },
];

/**
 * Find every old Storyteller call in a project. Reads files and changes nothing.
 *
 * @param root - The project folder
 * @returns The calls, sorted by file then line
 */
export function findOldCalls(root: string): OldCall[] {
  const calls: OldCall[] = [];
  for (const path of sourceFiles(root)) {
    let content: string;
    try {
      content = readFileSync(path, "utf8");
    } catch {
      continue;
    }
    const importsStoryteller = IMPORTS_STORYTELLER.test(content);
    const file = relative(root, path).split(sep).join("/");
    let isInBlockComment = false;
    content.split("\n").forEach((text, index) => {
      // A block comment hides every line until it closes, whatever the line starts with
      const wasInBlockComment = isInBlockComment;
      isInBlockComment = closesBlockComment(text, isInBlockComment);
      if (wasInBlockComment || isComment(text)) return;
      for (const rule of RULES) {
        if (rule.scope === "importing" && !importsStoryteller) continue;
        const match = rule.pattern.exec(text);
        if (!match) continue;
        calls.push({ file, line: index + 1, column: match.index + 1, call: rule.call, code: text.trim().slice(0, 160), replacement: rule.replacement(text) });
      }
    });
  }
  return calls.sort((left, right) => left.file.localeCompare(right.file) || left.line - right.line || left.column - right.column);
}

/** Every source file under a folder, skipping dependencies, build output and hidden folders */
function sourceFiles(folder: string): string[] {
  let entries;
  try {
    entries = readdirSync(folder, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name.startsWith(".") || SKIPPED_FOLDERS.has(entry.name) ? [] : sourceFiles(path);
    if (!entry.isFile() || !SOURCE_EXTENSIONS.has(extname(entry.name)) || entry.name.endsWith(".d.ts")) return [];
    try {
      return statSync(path).size <= LARGEST_FILE ? [path] : [];
    } catch {
      return [];
    }
  });
}

/** Whether a block comment is still open at the end of a line */
function closesBlockComment(line: string, isOpen: boolean): boolean {
  let open = isOpen;
  for (let index = 0; index < line.length - 1; index++) {
    const pair = line.slice(index, index + 2);
    if (!open && pair === "/*") open = true;
    else if (open && pair === "*/") open = false;
    else continue;
    index++;
  }
  return open;
}

/** Whether a line is a comment, where examples of old calls are fine */
function isComment(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*");
}

/**
 * Write the calls out for a person: grouped by file, then a prompt to hand an agent.
 *
 * @param calls - What findOldCalls returned
 */
export function formatOldCalls(calls: OldCall[]): string {
  if (!calls.length) return "No old Storyteller calls found. This project is on the 1.0 API.";
  const files = [...new Set(calls.map((call) => call.file))];
  const lines = [`Storyteller upgrade: ${calls.length} old ${calls.length === 1 ? "call" : "calls"} in ${files.length} ${files.length === 1 ? "file" : "files"}. Nothing was changed.`];
  for (const file of files) {
    lines.push("", file);
    for (const call of calls.filter((item) => item.file === file)) {
      lines.push(`  ${call.line}:${call.column}  ${call.code}`, `  ${" ".repeat(String(call.line).length + String(call.column).length + 1)}  → ${call.replacement}`);
    }
  }
  lines.push(
    "",
    "To have an agent make the changes, give it this:",
    `  Upgrade Storyteller in this project to 1.0. Run npx @lovelaces-io/storyteller@1 upgrade --json, change each call it lists, then run the tests. What changed and why: ${UPGRADE_GUIDE}`
  );
  return lines.join("\n");
}
