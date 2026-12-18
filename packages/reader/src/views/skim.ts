import { ref } from "../ref";
import { clock, duration, whoText } from "../text";
import type { Status } from "../types";
import { escapeHtml as escape } from "./html";
import { headlineWhy, legacyNote, paint, storiesOf, title, type DataOptions, type Stories, type WordsOptions } from "./shared";

// An agent asking for more than this should narrow the shelf first
const MAX_LINES = 200;
const MAX_TITLE = 48;

/** One story in one line, as data */
export type SkimLine = {
  ref: string;
  when: string;
  status: Status;
  description: string;
  what?: unknown;
  who?: unknown;
  took: number;
  why?: string;
};

/** Many stories, one line each, as data */
export type SkimData = {
  /** At most 200; `more` counts the rest */
  stories: SkimLine[];
  more?: number;
  /** Legacy (0.x) records the shelf held and this view left out */
  legacy: number;
};

/**
 * Many stories, one line each: time, ref, status, description, who, how long,
 * and why for the ones that went wrong.
 *
 * @example
 * console.log(skim(shelf(text).since("1h")));
 * // 14:00:00  c7f757  snag    Checkout {order=a41}  shop   4.8s  why: gateway timeout
 */
export function skim(source: Stories, options: DataOptions): SkimData;
export function skim(source: Stories, options?: WordsOptions): string;
export function skim(source: Stories, options: WordsOptions | DataOptions = {}): string | SkimData {
  const { stories, legacy } = storiesOf(source);
  const lines: SkimLine[] = stories.map((story) => {
    const why = headlineWhy(story);
    return {
      ref: ref(story),
      when: story.when,
      status: story.status,
      description: story.description,
      ...(story.what === undefined ? {} : { what: story.what }),
      ...(story.who === undefined ? {} : { who: story.who }),
      took: story.took,
      ...(why === undefined ? {} : { why }),
    };
  });
  if (options.as === "json") {
    return { stories: lines.slice(0, MAX_LINES), ...(lines.length > MAX_LINES ? { more: lines.length - MAX_LINES } : {}), legacy };
  }
  const rows = lines.map((line) => ({
    line,
    title: shorten(title(line)),
    who: whoText(line.who),
    took: duration(line.took),
  }));
  if (options.as === "html") {
    const body = rows
      .map(({ line, title: heading, who, took }) => `<tr class="sr-${escape(line.status)}"><td class="sr-at">${clock(line.when)}</td><td><code class="sr-ref">${line.ref}</code></td><td class="sr-status sr-${escape(line.status)}">${escape(line.status)}</td><td class="sr-desc">${escape(heading)}</td><td class="sr-meta">${escape(who)}</td><td class="sr-took">${took}</td><td class="sr-why">${line.why === undefined ? "" : escape(line.why)}</td></tr>`)
      .join("");
    const note = legacy ? `<p class="sr-meta">${legacyNote(legacy)}</p>` : "";
    return `<section class="storyreader sr-skim">${rows.length ? `<table>${body}</table>` : "<p>No stories.</p>"}${note}</section>`;
  }
  const colors = "colors" in options ? options.colors : false;
  const titleWidth = Math.max(0, ...rows.map((row) => row.title.length));
  const whoWidth = Math.max(0, ...rows.map((row) => row.who.length));
  const tookWidth = Math.max(0, ...rows.map((row) => row.took.length));
  const text = rows.map(({ line, title: heading, who, took }) => {
    const columns = [clock(line.when), line.ref, paint(line.status, line.status.padEnd(6), colors), heading.padEnd(titleWidth)];
    if (whoWidth) columns.push(who.padEnd(whoWidth));
    columns.push(took.padStart(tookWidth));
    if (line.why !== undefined) columns.push(`why: ${line.why}`);
    return columns.join("  ");
  });
  if (!text.length) text.push("No stories.");
  if (legacy) text.push(legacyNote(legacy));
  return text.join("\n");
}

function shorten(text: string): string {
  return text.length > MAX_TITLE ? `${text.slice(0, MAX_TITLE - 1)}…` : text;
}
