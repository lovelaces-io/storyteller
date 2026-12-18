import { ref } from "../ref";
import { clock, duration, plural, whoText } from "../text";
import { chapterNames, turns, type Turn } from "../turns";
import { isChapter, type Status, type Story } from "../types";
import { escapeHtml as escape } from "./html";
import { counts, paint, title, type DataOptions, type WordsOptions } from "./shared";

// Enough to see a pattern; past this a story needs read(), not a summary
const MAX_TURNS = 20;

/** What mattered in one story, as data */
export type GistData = {
  ref: string;
  description: string;
  what?: unknown;
  who?: unknown;
  status: Status;
  took: number;
  when: string;
  /** Moments, all the way down */
  moments: number;
  chapters: number;
  /** Where it went wrong, in order. At most 20; `moreTurns` counts the rest. */
  turns: Turn[];
  moreTurns?: number;
  /** The slowest chapter, when there are two or more to compare */
  slowestChapter?: { description: string; took: number };
};

const VERBS: Record<Status, string> = { ok: "went fine", snag: "hit a snag", failed: "failed" };

/**
 * What mattered in one story: how it went, where it went wrong with the moment
 * just before, and its slowest chapter. Skips everything that went fine.
 *
 * @example
 * console.log(gist(story));
 * // Nightly sync failed after 36.4s. shop, 3 chapters, 7 moments, 14:01:04.  [9e14c2]
 * //   It stopped in Reconcile account #3 at +36.4s, because 503 from bank-api.
 */
export function gist(story: Story, options: DataOptions): GistData;
export function gist(story: Story, options?: WordsOptions): string;
export function gist(story: Story, options: WordsOptions | DataOptions = {}): string | GistData {
  const data = gistData(story);
  if (options.as === "json") return data;
  const lines = gistLines(data, "colors" in options ? options.colors : false);
  if (options.as === "html") {
    const [lead, ...rest] = lines.map((line) => escape(line.trim()));
    return `<section class="storyreader sr-gist sr-${escape(story.status)}"><p class="sr-lead">${lead ?? ""}</p>${rest.map((line) => `<p>${line}</p>`).join("")}</section>`;
  }
  return lines.join("\n");
}

function gistData(story: Story): GistData {
  const found = turns(story);
  const { moments, chapters } = counts(story);
  const slowest = slowestChapter(story);
  return {
    ref: ref(story),
    description: story.description,
    ...(story.what === undefined ? {} : { what: story.what }),
    ...(story.who === undefined ? {} : { who: story.who }),
    status: story.status,
    took: story.took,
    when: story.when,
    moments,
    chapters,
    turns: found.slice(0, MAX_TURNS),
    ...(found.length > MAX_TURNS ? { moreTurns: found.length - MAX_TURNS } : {}),
    ...(slowest ? { slowestChapter: slowest } : {}),
  };
}

function gistLines(data: GistData, colors: boolean | undefined): string[] {
  const facts = [whoText(data.who), data.chapters ? plural(data.chapters, "chapter") : "", plural(data.moments, "moment"), clock(data.when)];
  const heading = title(data);
  const lines = [`${heading} ${paint(data.status, VERBS[data.status], colors)} after ${duration(data.took)}. ${facts.filter(Boolean).join(", ")}.  [${data.ref}]`];
  for (const turn of data.turns) {
    const place = turn.path.join(" › ");
    if (turn.stopped) {
      lines.push(`  It stopped${place ? ` in ${place}` : ""} at +${duration(turn.at)}, because ${turn.why}.`);
      if (turn.before) lines.push(`         last moment: "${turn.before}"`);
    } else {
      lines.push(`  +${duration(turn.at)}  ${place ? `in ${place}: ` : ""}"${turn.description}", because ${turn.why}.`);
      if (turn.before) lines.push(`         just before: "${turn.before}"`);
    }
  }
  if (data.moreTurns) lines.push(`  …and ${data.moreTurns} more. read() shows them all.`);
  if (data.status === "snag") lines.push("  It carried on and ended with a snag.");
  if (data.status === "failed" && !data.turns.some((turn) => turn.stopped)) lines.push("  It failed without a reason.");
  if (data.slowestChapter) lines.push(`  Slowest chapter: ${data.slowestChapter.description}, ${duration(data.slowestChapter.took)}.`);
  return lines;
}

/** The slowest of a story's own chapters, when there are two or more */
function slowestChapter(story: Story): { description: string; took: number } | undefined {
  const chapters = story.moments.filter(isChapter);
  if (chapters.length < 2) return undefined;
  const names = chapterNames(story);
  const slowest = chapters.reduce((best, chapter) => (chapter.took > best.took ? chapter : best));
  return { description: names.get(slowest) ?? slowest.description, took: slowest.took };
}
