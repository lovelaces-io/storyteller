import { ref } from "../ref";
import { clock, compact, duration, inlineValue, offset, whoText, whyText } from "../text";
import { isChapter, type Moment, type Story } from "../types";
import { escapeHtml as escape } from "./html";
import { endOf, paint, title, type DataOptions, type WordsOptions } from "./shared";

// Offsets line up in a column this wide, so +0.2s and +36.4s end in the same place
const AT_WIDTH = 7;
const UNDER_AT = " ".repeat(AT_WIDTH + 2);

/**
 * All of one story: every moment and chapter, each with its time from the
 * story's start, and why it stopped if it failed.
 *
 * @example
 * console.log(read(story));
 * // snag  Checkout {order=a41}  checkout · 14:00:00 · 4.8s  [c7f757]
 * //   +0.2s  Cart checked  {items=3}
 * //   +3.9s  snag  Gateway timeout, retrying  @stripe
 * //          why: gateway timeout
 */
export function read(story: Story, options: DataOptions): Story;
export function read(story: Story, options?: WordsOptions): string;
export function read(story: Story, options: WordsOptions | DataOptions = {}): string | Story {
  if (options.as === "json") return story;
  if (options.as === "html") return `<article class="storyreader sr-read sr-${escape(story.status)}">${headerHtml(story)}${momentsHtml(story, story.when)}${stopHtml(story, story.when, undefined)}</article>`;
  const colors = "colors" in options ? options.colors : false;
  const meta = [whoText(story.who), clock(story.when), duration(story.took)].filter(Boolean).join(" · ");
  const lines = [`${paint(story.status, story.status, colors)}  ${title(story)}  ${meta}  [${ref(story)}]`];
  if (story.dropped) lines.push(`${UNDER_AT}(${story.dropped} earlier stories were dropped before this one)`);
  lines.push(...momentLines(story, story.when, 0, colors));
  const stop = stopLine(story, story.when, 0, undefined, colors);
  if (stop) lines.push(stop);
  return lines.join("\n");
}

/** The lines for a story's moments and chapters, indented by depth */
function momentLines(story: Story, start: string, depth: number, colors: boolean | undefined): string[] {
  const indent = "  ".repeat(depth);
  const lines: string[] = [];
  for (const moment of story.moments) {
    const at = offset(start, moment.when).padStart(AT_WIDTH);
    if (isChapter(moment)) {
      const status = moment.status === "ok" ? "" : paint(moment.status, moment.status, colors);
      lines.push(`${at}  ${indent}${[title(moment), status, duration(moment.took)].filter(Boolean).join("  ")}`);
      lines.push(...momentLines(moment, start, depth + 1, colors));
      const stop = stopLine(moment, start, depth + 1, story.why, colors);
      if (stop) lines.push(stop);
      continue;
    }
    const description = (moment.why === undefined ? "" : `${paint("snag", "snag", colors)}  `) + (moment.description ?? "");
    lines.push(`${at}  ${indent}${[description, ...details(moment)].filter(Boolean).join("  ")}`);
    if (moment.why !== undefined) lines.push(`${UNDER_AT}${indent}why: ${whyText(moment.why)}`);
  }
  return lines;
}

/** A moment's what, where and who, as short text */
function details(moment: Moment): string[] {
  const found: string[] = [];
  if (moment.what !== undefined) found.push(inlineValue(moment.what));
  if (moment.where !== undefined) found.push(`@${compact(moment.where, 60)}`);
  if (moment.who !== undefined) found.push(`by ${whoText(moment.who)}`);
  return found;
}

/**
 * The line that says why a story or chapter stopped. A chapter whose failure
 * its story repeats leaves it to the story, so the reason is said once.
 */
function stopLine(story: Story, start: string, depth: number, parentWhy: unknown, colors: boolean | undefined): string | undefined {
  if (story.status !== "failed") return undefined;
  const why = story.why === undefined ? "no reason given" : whyText(story.why);
  if (depth > 0 && parentWhy !== undefined && whyText(parentWhy) === why) return undefined;
  return `${offset(start, endOf(story)).padStart(AT_WIDTH)}  ${"  ".repeat(depth)}${paint("failed", "failed", colors)}: ${why}`;
}

function headerHtml(story: Story): string {
  const meta = [whoText(story.who), clock(story.when), duration(story.took)].filter(Boolean).join(" · ");
  return `<header class="sr-head"><span class="sr-status sr-${escape(story.status)}">${escape(story.status)}</span> <span class="sr-desc">${escape(title(story))}</span> <span class="sr-meta">${escape(meta)}</span> <code class="sr-ref">${ref(story)}</code></header>`;
}

/** Moments as a list; chapters fold, and the ones that went wrong start open */
function momentsHtml(story: Story, start: string): string {
  const items = story.moments.map((moment) => {
    const at = `<span class="sr-at">${escape(offset(start, moment.when))}</span>`;
    if (isChapter(moment)) {
      const open = moment.status === "ok" ? "" : " open";
      const status = moment.status === "ok" ? "" : ` <span class="sr-status sr-${escape(moment.status)}">${escape(moment.status)}</span>`;
      return `<li><details class="sr-chapter"${open}><summary>${at}<span class="sr-desc">${escape(title(moment))}</span>${status} <span class="sr-took">${duration(moment.took)}</span></summary>${momentsHtml(moment, start)}${stopHtml(moment, start, story.why)}</details></li>`;
    }
    const snag = moment.why === undefined ? "" : ' <span class="sr-status sr-snag">snag</span>';
    const extra = details(moment).map((detail) => ` <span class="sr-${detail.startsWith("@") ? "where" : "what"}">${escape(detail)}</span>`).join("");
    const why = moment.why === undefined ? "" : `<div class="sr-why">why: ${escape(whyText(moment.why))}</div>`;
    return `<li class="sr-moment">${at}${snag} <span class="sr-desc">${escape(moment.description ?? "")}</span>${extra}${why}</li>`;
  });
  return `<ol class="sr-moments">${items.join("")}</ol>`;
}

function stopHtml(story: Story, start: string, parentWhy: unknown): string {
  if (story.status !== "failed") return "";
  const why = story.why === undefined ? "no reason given" : whyText(story.why);
  if (parentWhy !== undefined && whyText(parentWhy) === why) return "";
  return `<p class="sr-stop"><span class="sr-at">${escape(offset(start, endOf(story)))}</span>failed: ${escape(why)}</p>`;
}
