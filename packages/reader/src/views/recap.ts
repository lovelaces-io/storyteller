import { ref } from "../ref";
import { clock, day, duration } from "../text";
import { threads, type Thread } from "../turns";
import type { Story } from "../types";
import { escapeHtml as escape } from "./html";
import { headlineWhy, legacyNote, storiesOf, title, type DataOptions, type Stories, type WordsOptions } from "./shared";

const MAX_THREADS = 10;
const MAX_SLOWEST = 3;
const MAX_FAILURES = 5;

/** What happened over a period, as data */
export type RecapData = {
  /** When the first and last stories started */
  from?: string;
  to?: string;
  stories: number;
  ok: number;
  snag: number;
  failed: number;
  /** What kept going wrong, most often first. At most 10. */
  threads: Thread[];
  /** The three slowest stories */
  slowest: Array<{ ref: string; description: string; took: number }>;
  /** The five newest failures, newest first */
  latestFailures: Array<{ ref: string; when: string; description: string; what?: unknown; why: string }>;
  /** Legacy (0.x) records the shelf held and this view left out */
  legacy: number;
};

/**
 * What happened over a period: how many stories and how they went, what kept
 * going wrong, the slowest, and the latest failures. Narrow the shelf first to
 * choose the period: `recap(shelf(text).since("1h"))`.
 *
 * @example
 * console.log(recap(stories));
 * // 2026-12-17 14:00 to 15:00 · 197 stories · 160 ok · 25 snag · 12 failed
 */
export function recap(source: Stories, options: DataOptions): RecapData;
export function recap(source: Stories, options?: WordsOptions): string;
export function recap(source: Stories, options: WordsOptions | DataOptions = {}): string | RecapData {
  const data = recapData(source);
  if (options.as === "json") return data;
  if (options.as === "html") return recapHtml(data);
  return recapText(data);
}

function recapData(source: Stories): RecapData {
  const { stories, legacy } = storiesOf(source);
  const byTime = [...stories].sort((left, right) => Date.parse(left.when) - Date.parse(right.when));
  const count = (status: Story["status"]) => stories.filter((story) => story.status === status).length;
  return {
    ...(byTime[0] ? { from: byTime[0].when, to: byTime.at(-1)!.when } : {}),
    stories: stories.length,
    ok: count("ok"),
    snag: count("snag"),
    failed: count("failed"),
    threads: threads(stories).slice(0, MAX_THREADS),
    slowest: [...stories].sort((left, right) => right.took - left.took).slice(0, MAX_SLOWEST).map((story) => ({ ref: ref(story), description: story.description, took: story.took })),
    latestFailures: byTime
      .filter((story) => story.status === "failed")
      .reverse()
      .slice(0, MAX_FAILURES)
      .map((story) => ({
        ref: ref(story),
        when: story.when,
        description: story.description,
        ...(story.what === undefined ? {} : { what: story.what }),
        why: headlineWhy(story) ?? "no reason given",
      })),
    legacy,
  };
}

/** "2026-12-17 14:00 to 14:02", or with both dates when the period crosses midnight */
function period(from: string, to: string): string {
  const end = day(from) === day(to) ? clock(to).slice(0, 5) : `${day(to)} ${clock(to).slice(0, 5)}`;
  return `${day(from)} ${clock(from).slice(0, 5)} to ${end}`;
}

function headline(data: RecapData): string {
  const parts = [`${data.stories} ${data.stories === 1 ? "story" : "stories"}`, `${data.ok} ok`, `${data.snag} snag`, `${data.failed} failed`];
  return [data.from && data.to ? period(data.from, data.to) : "", ...parts].filter(Boolean).join(" · ");
}

function recapText(data: RecapData): string {
  if (!data.stories) return [data.legacy ? "" : "No stories.", data.legacy ? `No stories. ${legacyNote(data.legacy)}` : ""].filter(Boolean).join("\n");
  const lines = [headline(data)];
  if (data.threads.length) {
    const countWidth = Math.max(...data.threads.map((thread) => String(thread.count).length));
    const nameWidth = Math.max(...data.threads.map((thread) => thread.description.length));
    lines.push("", "What kept happening");
    for (const thread of data.threads) {
      lines.push(`  ${String(thread.count).padStart(countWidth)}×  ${thread.status.padEnd(6)}  ${thread.description.padEnd(nameWidth)}  ${thread.why}  [${thread.refs.at(-1)}]`);
    }
  }
  const tookWidth = Math.max(...data.slowest.map((story) => duration(story.took).length));
  const nameWidth = Math.max(...data.slowest.map((story) => story.description.length));
  lines.push("", "Slowest");
  for (const story of data.slowest) lines.push(`  ${duration(story.took).padStart(tookWidth)}  ${story.description.padEnd(nameWidth)}  ${story.ref}`);
  if (data.latestFailures.length) {
    lines.push("", "Latest failures");
    for (const failure of data.latestFailures) lines.push(`  ${clock(failure.when)}  ${failure.ref}  ${title(failure)}  ${failure.why}`);
  }
  if (data.legacy) lines.push("", legacyNote(data.legacy));
  return lines.join("\n");
}

function recapHtml(data: RecapData): string {
  const list = (items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
  const parts = [`<p class="sr-lead">${escape(data.stories ? headline(data) : "No stories.")}</p>`];
  if (data.threads.length) {
    parts.push("<h3>What kept happening</h3>", list(data.threads.map((thread) => `${thread.count}× <span class="sr-status sr-${escape(thread.status)}">${escape(thread.status)}</span> <span class="sr-desc">${escape(thread.description)}</span> <span class="sr-why">${escape(thread.why)}</span> <code class="sr-ref">${thread.refs.at(-1) ?? ""}</code>`)));
  }
  if (data.slowest.length) {
    parts.push("<h3>Slowest</h3>", list(data.slowest.map((story) => `<span class="sr-took">${duration(story.took)}</span> <span class="sr-desc">${escape(story.description)}</span> <code class="sr-ref">${story.ref}</code>`)));
  }
  if (data.latestFailures.length) {
    parts.push("<h3>Latest failures</h3>", list(data.latestFailures.map((failure) => `<span class="sr-at">${clock(failure.when)}</span> <code class="sr-ref">${failure.ref}</code> <span class="sr-desc">${escape(title(failure))}</span> <span class="sr-why">${escape(failure.why)}</span>`)));
  }
  if (data.legacy) parts.push(`<p class="sr-meta">${legacyNote(data.legacy)}</p>`);
  return `<section class="storyreader sr-recap">${parts.join("")}</section>`;
}
