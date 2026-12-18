import { readEnvironmentValue } from "./environment";
import type { Story } from "./record";

/**
 * Somewhere a finished story goes: a function that receives it, or a named one
 * so failures can say which audience broke. It may return a promise; the story
 * counts as delivered once it settles.
 */
export type Audience = ((story: Story) => unknown) | { name: string; hear: (story: Story) => unknown };

/** What a teller prints: a story card for a person, one JSON line for a program, or nothing */
export type OutputFormat = "text" | "json" | "none";

/** Everything a teller can be told once. Every setting is optional. */
export type StorytellerSettings = {
  /** Who tells these stories, on every story: an app, a service, a job */
  who?: unknown;
  /** Where these stories happen, on every story: a region, a host, an area of the app */
  where?: unknown;
  /** Print each moment as it happens, as well as the story when it ends */
  live?: boolean;
  /** `text` (default) prints a story card, `json` one line per story, `none` nothing */
  format?: OutputFormat;
  /** Color the printed card. Left out, it follows the terminal and `NO_COLOR`. */
  colors?: boolean;
  /** Set false to keep secrets as they are, or give a function to run on every text value after the built-in rules */
  redact?: boolean | ((text: string) => string);
  /** Where finished stories go, besides what's printed */
  audiences?: Audience[];
  /** How many stories may be in delivery at once before new ones are dropped and counted. Default 1000. */
  maxInFlight?: number;
  /** Called when an audience throws or rejects. Left out, the failure is printed with the audience's name. */
  onAudienceError?: (error: unknown, audience: string) => void;
};

/** Settings after code and env vars are combined: code always wins */
export type ResolvedSettings = {
  live: boolean;
  format: OutputFormat;
  colors: () => boolean;
  redact: boolean;
  mask: ((text: string) => string) | undefined;
  audiences: Audience[];
  maxInFlight: number;
  onAudienceError: ((error: unknown, audience: string) => void) | undefined;
};

const DEFAULT_MAX_IN_FLIGHT = 1000;

/**
 * Combine settings from code with `STORYTELLER_*` env vars. A setting written in
 * code always wins; an env var only fills in what code leaves out.
 *
 * @param settings - What the caller passed to `storyteller()`
 * @returns Settings with every value decided
 */
export function resolveSettings(settings: StorytellerSettings): ResolvedSettings {
  const format = settings.format ?? readFormat();
  let colors: boolean | undefined = settings.colors;
  return {
    live: settings.live ?? readLive(),
    format,
    // Decided on first print, so a teller that never prints never looks at the terminal
    colors: () => (colors ??= shouldUseColor(readColorEnvironment(), isTerminal())),
    redact: settings.redact !== false,
    mask: typeof settings.redact === "function" ? settings.redact : undefined,
    audiences: settings.audiences ?? [],
    maxInFlight: settings.maxInFlight ?? DEFAULT_MAX_IN_FLIGHT,
    onAudienceError: settings.onAudienceError,
  };
}

/** Read `STORYTELLER_FORMAT`, accepting 0.x's `ndjson` as `json` */
function readFormat(): OutputFormat {
  const value = readEnvironmentValue("STORYTELLER_FORMAT")?.toLowerCase();
  if (value === "json" || value === "ndjson") return "json";
  if (value === "none") return "none";
  return "text";
}

/** Read `STORYTELLER_LIVE`, accepting 0.x's `STORYTELLER_NARRATION=live` */
function readLive(): boolean {
  const live = readEnvironmentValue("STORYTELLER_LIVE")?.toLowerCase();
  if (live !== undefined) return live === "1" || live === "true";
  return readEnvironmentValue("STORYTELLER_NARRATION")?.toLowerCase() === "live";
}

/** The env vars that have a say in color, read once */
export type ColorEnvironment = {
  /** `NO_COLOR`: any value turns color off (no-color.org) */
  noColor: string | undefined;
  /** `FORCE_COLOR`: turns color on even when output isn't a terminal */
  forceColor: string | undefined;
  /** `STORYTELLER_COLOR`: `0`/`false` or `1`/`true`, just for Storyteller */
  storytellerColor: string | undefined;
};

/** Read the color env vars */
function readColorEnvironment(): ColorEnvironment {
  return {
    noColor: readEnvironmentValue("NO_COLOR"),
    forceColor: readEnvironmentValue("FORCE_COLOR"),
    storytellerColor: readEnvironmentValue("STORYTELLER_COLOR"),
  };
}

/** Whether stdout is an interactive terminal; false where there's no process at all */
function isTerminal(): boolean {
  try {
    const runtime = globalThis as { process?: { stdout?: { isTTY?: boolean } } };
    return runtime.process?.stdout?.isTTY === true;
  } catch {
    return false;
  }
}

/**
 * Decide whether to color the printed card when code didn't say.
 *
 * @param environment - The color env vars
 * @param terminal - Whether output goes to an interactive terminal
 * @returns True to print with colors
 */
export function shouldUseColor(environment: ColorEnvironment, terminal: boolean): boolean {
  // Most specific first: STORYTELLER_COLOR names this library, so it wins over the general conventions
  if (environment.storytellerColor !== undefined) return !isOff(environment.storytellerColor);
  if (environment.noColor !== undefined) return false;
  if (environment.forceColor !== undefined) return !isOff(environment.forceColor);
  // Nobody said: color for a person at a terminal, plain text for files, pipes and hosted logs
  return terminal;
}

/** Whether a flag's value means off: `0` or `false`, in any case */
function isOff(value: string): boolean {
  return value === "0" || value.toLowerCase() === "false";
}
