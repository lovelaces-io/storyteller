import { formatJson } from "./json";
import { shelf, type Shelf } from "./shelf";
import type { Output, Story } from "./types";
import { gist } from "./views/gist";
import { styles } from "./views/html";
import { legacy } from "./views/legacy";
import { read } from "./views/read";
import { recap } from "./views/recap";
import { skim } from "./views/skim";

/** What the command needs from the outside world, so tests can stand in for it */
export type CommandIo = {
  readFile: (path: string) => Promise<string>;
  readStdin: () => Promise<string>;
  stdinIsTerminal: boolean;
  /** A person is reading the output, so JSON is indented unless --compact says otherwise */
  stdoutIsTerminal: boolean;
  colors: boolean;
  write: (text: string) => void;
  writeError: (text: string) => void;
};

const VIEWS = ["recap", "skim", "gist", "read", "legacy"] as const;
type View = (typeof VIEWS)[number];

export const HELP = `Usage: storyreader [view] [file] [ref] [options]

Read Storyteller stories from a file of JSON lines, or piped in.

Views
  skim     One line per story (the default)
  recap    What happened: counts, what kept going wrong, slowest, latest failures
  gist     What mattered in one story. Give a ref, or it gists every story shown
  read     All of one story. Give a ref, or it reads every story shown
  legacy   Records from Storyteller 0.x, as they were saved

Narrow the stories first
  --failed --snags --ok       Only stories that went this way
  --since 1h  --until 30m     Started within a time: 90s, 5m, 1h, 2d, or an ISO time
  --about <text>              Mentions this text anywhere
  --by <who>                  Told by this who
  --slower-than 2s            Took longer than this
  --newest  --first 20        Newest first, and only the first 20

Answer as
  --as text|html|json         text (default), a whole HTML page, or JSON for agents
  --json                      Same as --as json
  --pretty  --compact         Indent JSON, or keep it on one line. By default it's
                              indented in a terminal and one line when piped
  --no-color                  Plain text even in a terminal

Examples
  storyreader stories.jsonl --since 1h
  storyreader recap stories.jsonl --json
  storyreader gist stories.jsonl c7f757
  tail -n 500 app.log | storyreader --failed
`;

/** A problem with what was asked, said plainly and ending the command with code 1 */
class UsageError extends Error {}

type Parsed = { view: View; file?: string; storyRef?: string; as: Output; colors: boolean; pretty: boolean; narrow: Array<(stories: Shelf) => Shelf>; help: boolean };

/**
 * Run storyreader with command-line arguments. Returns the exit code: 0 when
 * it showed something, 1 when what was asked can't be done.
 */
export async function runCommand(args: string[], io: CommandIo): Promise<number> {
  try {
    const parsed = parse(args, io.colors, io.stdoutIsTerminal);
    if (parsed.help || (parsed.file === undefined && io.stdinIsTerminal)) {
      io.write(HELP);
      return 0;
    }
    const text = parsed.file === undefined || parsed.file === "-" ? await io.readStdin() : await readNamed(parsed.file, io);
    const loaded = shelf(text);
    if (loaded.skipped) io.writeError(`${loaded.skipped} line${loaded.skipped === 1 ? " that wasn't a story was" : "s that weren't stories were"} skipped.\n`);
    const narrowed = parsed.narrow.reduce((stories, step) => step(stories), loaded);
    io.write(`${show(parsed, narrowed)}\n`);
    return 0;
  } catch (failure) {
    if (failure instanceof UsageError || (failure instanceof Error && failure.message.startsWith("Not a duration"))) {
      io.writeError(`${failure.message}\n`);
      return 1;
    }
    throw failure;
  }
}

function parse(args: string[], colors: boolean, stdoutIsTerminal: boolean): Parsed {
  // A person at a terminal gets indented JSON; a program or an agent reading a pipe gets one compact line
  const parsed: Parsed = { view: "skim", as: "text", colors, pretty: stdoutIsTerminal, narrow: [], help: false };
  const positional: string[] = [];
  const valueOf = (index: number, flag: string): string => {
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) throw new UsageError(`${flag} needs a value.`);
    return value;
  };
  for (let index = 0; index < args.length; index++) {
    const argument = args[index]!;
    switch (argument) {
      case "--help":
      case "-h":
        parsed.help = true;
        break;
      case "--failed":
        parsed.narrow.push((stories) => stories.failed());
        break;
      case "--snags":
        parsed.narrow.push((stories) => stories.snags());
        break;
      case "--ok":
        parsed.narrow.push((stories) => stories.ok());
        break;
      case "--newest":
        parsed.narrow.push((stories) => stories.newest());
        break;
      case "--since":
      case "--until": {
        const when = readTime(valueOf(index++, argument));
        parsed.narrow.push((stories) => (argument === "--since" ? stories.since(when) : stories.until(when)));
        break;
      }
      case "--about": {
        const text = valueOf(index++, argument);
        parsed.narrow.push((stories) => stories.about(text));
        break;
      }
      case "--by": {
        const who = valueOf(index++, argument);
        parsed.narrow.push((stories) => stories.by(who));
        break;
      }
      case "--slower-than": {
        const limit = valueOf(index++, argument);
        parsed.narrow.push((stories) => stories.slowerThan(limit));
        break;
      }
      case "--first": {
        const count = Number(valueOf(index++, argument));
        if (!Number.isInteger(count) || count < 0) throw new UsageError("--first takes a whole number.");
        parsed.narrow.push((stories) => stories.first(count));
        break;
      }
      case "--as": {
        const output = valueOf(index++, argument);
        if (output !== "text" && output !== "html" && output !== "json") throw new UsageError("--as takes text, html or json.");
        parsed.as = output;
        break;
      }
      case "--json":
        parsed.as = "json";
        break;
      case "--pretty":
        parsed.pretty = true;
        break;
      case "--compact":
        parsed.pretty = false;
        break;
      case "--no-color":
        parsed.colors = false;
        break;
      default:
        if (argument.startsWith("--")) throw new UsageError(`Unknown option ${argument}. Run storyreader --help.`);
        positional.push(argument);
    }
  }
  if (positional[0] !== undefined && (VIEWS as readonly string[]).includes(positional[0])) parsed.view = positional.shift() as View;
  if (positional[0] !== undefined) parsed.file = positional.shift()!;
  if (positional[0] !== undefined) parsed.storyRef = positional.shift()!;
  if (positional.length) throw new UsageError(`Too many arguments: ${positional.join(" ")}. Run storyreader --help.`);
  return parsed;
}

/** --since and --until take a duration back from now or an ISO time */
function readTime(value: string): Date | string {
  return /^\d{4}-\d\d-\d\d/.test(value) && !Number.isNaN(Date.parse(value)) ? new Date(value) : value;
}

async function readNamed(file: string, io: CommandIo): Promise<string> {
  try {
    return await io.readFile(file);
  } catch {
    throw new UsageError(`Can't read ${file}.`);
  }
}

function show(parsed: Parsed, stories: Shelf): string {
  const { as, colors } = parsed;
  if (parsed.view === "legacy") return finish(as === "json" ? legacy(stories, { as }) : legacy(stories, { as }));
  if (parsed.view === "recap") return finish(as === "json" ? recap(stories, { as }) : recap(stories, { as, colors }));
  if (parsed.view === "skim") return finish(as === "json" ? skim(stories, { as }) : skim(stories, { as, colors }));
  const chosen = chooseStories(parsed, stories);
  const view = parsed.view === "gist" ? gist : read;
  if (as === "json") return finish(parsed.storyRef ? view(chosen[0]!, { as }) : chosen.map((story) => view(story, { as })));
  if (!chosen.length) return as === "html" ? page("<p>No stories.</p>") : "No stories.";
  const shown = chosen.map((story) => view(story, { as, colors }));
  return as === "html" ? page(shown.join("\n")) : shown.join("\n\n");

  function finish(answer: unknown): string {
    if (as === "json") return parsed.pretty ? formatJson(answer, { colors: parsed.colors }) : JSON.stringify(answer);
    return as === "html" ? page(String(answer)) : String(answer);
  }
}

/** The story a ref names, or every story on the shelf */
function chooseStories(parsed: Parsed, stories: Shelf): Story[] {
  if (parsed.storyRef === undefined) return [...stories.stories];
  const found = stories.find(parsed.storyRef);
  if (!found) throw new UsageError(`No story with ref ${parsed.storyRef}.`);
  return [found];
}

/** A whole HTML page, so the output can be saved and opened as it is */
function page(body: string): string {
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>storyreader</title><style>body{margin:2rem;background:#0d1117;color:#e6edf3}${styles}</style></head><body>${body}</body></html>`;
}
