import type { JsonValue } from "../normalize";
import { isChapter, type Moment, type Story, type StoryStatus, type Why } from "./record";

/** How to retell a story */
export type RetellOptions = {
  /** Color the status and snags for a terminal. Default false. */
  colors?: boolean;
};

const CODES = { reset: "\x1b[0m", dim: "\x1b[90m", bold: "\x1b[1m", green: "\x1b[32m", amber: "\x1b[33m", red: "\x1b[38;2;250;128;114m" };

const STATUS_COLOR: Record<StoryStatus, string> = { ok: CODES.green, snag: CODES.amber, failed: CODES.red };

/** Wraps text in a color when colors are on */
type Paint = (color: string, text: string) => string;

/**
 * Retell a finished story as the card a person reads in a terminal: a header
 * with how it went, then one line per moment with its Ws, chapters indented.
 *
 * @param story - A finished story
 * @param options - Whether to use colors
 * @returns The card as text, without a trailing newline
 *
 * @example
 * ```
 * snag  Checkout  shop · 4.0s · 3 moments
 * 14:30:00  Started  {items=3}
 * 14:30:03  snag  Card declined, retrying  @stripe
 *           why: gateway timeout
 * 14:30:04  Charged  {id=ch_8f2}  @stripe
 * ```
 */
export function retell(story: Story, options: RetellOptions = {}): string {
  const paint = painter(options.colors === true);
  const meta = [story.who === undefined ? undefined : brief(story.who), seconds(story.took), count(story.moments.length)];
  const header = `${paint(STATUS_COLOR[story.status], story.status)}  ${paint(CODES.bold, storyLabel(story.description, story.what))}  ${paint(CODES.dim, meta.filter(Boolean).join(" · "))}`;
  const lines = [header, ...retellMoments(story.moments, story.who, "", paint)];
  if (story.why !== undefined) lines.push(`${" ".repeat(10)}${paint(STATUS_COLOR.failed, `why: ${describeWhy(story.why)}`)}`);
  return lines.join("\n");
}

/**
 * The one line a live teller prints the moment a moment happens.
 *
 * @param moment - The moment that just happened
 * @param path - The story's description, then any chapters it's in
 * @param storyWho - The story's who, so a moment's own who is shown only when it differs
 * @param colors - Whether to use colors
 */
export function retellLive(moment: Moment, path: string[], storyWho: JsonValue | undefined, colors: boolean): string {
  const paint = painter(colors);
  return momentLines(moment, storyWho, "", paint, paint(CODES.dim, path.join(" › "))).join("\n");
}

/** Lines for a list of moments, chapters indented under their own line */
function retellMoments(moments: (Moment | Story)[], storyWho: JsonValue | undefined, indent: string, paint: Paint): string[] {
  return moments.flatMap((moment) => {
    if (!isChapter(moment)) return momentLines(moment, storyWho, indent, paint);
    const status = moment.status === "ok" ? "" : `${paint(STATUS_COLOR[moment.status], moment.status)}  `;
    const head = `${paint(CODES.dim, clock(moment.when))}  ${indent}${status}${moment.description}  ${paint(CODES.dim, seconds(moment.took))}`;
    const why = moment.why === undefined ? [] : [`${" ".repeat(10)}${indent}  ${paint(STATUS_COLOR.failed, `why: ${describeWhy(moment.why)}`)}`];
    return [head, ...retellMoments(moment.moments, storyWho, `${indent}  `, paint), ...why];
  });
}

/** One moment's line, plus a why line under it when something went wrong */
function momentLines(moment: Moment, storyWho: JsonValue | undefined, indent: string, paint: Paint, prefix?: string): string[] {
  const parts = [
    prefix,
    moment.why === undefined ? undefined : paint(CODES.amber, "snag"),
    moment.description,
    moment.who === undefined || sameValue(moment.who, storyWho) ? undefined : paint(CODES.dim, brief(moment.who)),
    moment.what === undefined ? undefined : paint(CODES.dim, brief(moment.what)),
    moment.where === undefined ? undefined : paint(CODES.dim, `@${brief(moment.where)}`),
  ];
  const line = `${paint(CODES.dim, clock(moment.when))}  ${indent}${parts.filter(Boolean).join("  ")}`;
  if (moment.why === undefined) return [line];
  return [line, `${" ".repeat(10)}${indent}${paint(CODES.amber, `why: ${describeWhy(moment.why)}`)}`];
}

/**
 * A story's name as people read it: its description, then its what, so
 * "Checkout {order=a41}" and "Checkout {order=b07}" can be told apart.
 */
export function storyLabel(description: string, what: JsonValue | undefined): string {
  return what === undefined ? description : `${description} ${brief(what)}`;
}

/** A value in a few characters: text as is, objects as {key=value}, nesting as … */
function brief(value: JsonValue): string {
  if (value === null || typeof value !== "object") return String(value);
  if (Array.isArray(value)) return `[${value.length} items]`;
  const entries = Object.entries(value).map(([key, item]) => `${key}=${item !== null && typeof item === "object" ? "…" : String(item)}`);
  return `{${entries.join(" ")}}`;
}

/** The reason in a why: its text, an error's message, or any other value as compact JSON */
export function describeWhy(why: Why): string {
  if (typeof why === "string") return why;
  if (why !== null && typeof why === "object" && !Array.isArray(why)) {
    const record = why as Record<string, unknown>;
    if (typeof record["message"] === "string" && record["message"]) return record["message"];
    if (typeof record["name"] === "string" && record["name"]) return record["name"];
  }
  return JSON.stringify(why);
}

/** Local time of day, HH:MM:SS */
function clock(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--:--:--";
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
}

/** Milliseconds as seconds with one decimal */
function seconds(milliseconds: number): string {
  return `${(milliseconds / 1000).toFixed(1)}s`;
}

/** "1 moment", "3 moments" */
function count(moments: number): string {
  return `${moments} ${moments === 1 ? "moment" : "moments"}`;
}

/** Whether two JSON values are the same */
function sameValue(left: JsonValue, right: JsonValue | undefined): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** A paint function that colors, or one that leaves text alone */
function painter(colors: boolean): Paint {
  return colors ? (color, text) => `${color}${text}${CODES.reset}` : (_color, text) => text;
}
