import { Shelf } from "../shelf";
import { inlineValue, whyText } from "../text";
import { turns } from "../turns";
import { isChapter, type Output, type Status, type Story } from "../types";

/** How a view should answer */
export type ViewOptions = {
  /** text for a terminal or a chat, html for a page, json for an agent or a program. Default text. */
  as?: Output;
  /** Color status words in text for a terminal. Default false. */
  colors?: boolean;
};

/** Options for a view that answers in words */
export type WordsOptions = { as?: "text" | "html"; colors?: boolean };

/** Options for a view that answers as data */
export type DataOptions = { as: "json" };

/** Stories to read: a shelf, which also knows its legacy records, or any list of stories */
export type Stories = Shelf | Iterable<Story>;

const COLORS: Record<Status, string> = { ok: "\u001b[32m", snag: "\u001b[33m", failed: "\u001b[31m" };
const RESET = "\u001b[0m";

/** Text in a status's color, for a terminal, or as it is */
export function paint(status: Status, text: string, colors: boolean | undefined): string {
  return colors ? `${COLORS[status] ?? ""}${text}${RESET}` : text;
}

/** A story's description with its what inline: Checkout {order=a41} */
export function title(story: { description: string; what?: unknown }): string {
  return story.what === undefined ? story.description : `${story.description} ${inlineValue(story.what)}`;
}

/** How many moments and chapters a story holds, all the way down */
export function counts(story: Story): { moments: number; chapters: number } {
  let moments = 0;
  let chapters = 0;
  for (const moment of story.moments) {
    if (!isChapter(moment)) {
      moments += 1;
      continue;
    }
    const inner = counts(moment);
    chapters += 1 + inner.chapters;
    moments += inner.moments;
  }
  return { moments, chapters };
}

/** The why worth one line: where it stopped if it failed, else the first snag */
export function headlineWhy(story: Story): string | undefined {
  const found = turns(story);
  const stopped = found.find((turn) => turn.stopped);
  if (stopped) return stopped.why;
  if (found[0]) return found[0].why;
  return story.why === undefined ? undefined : whyText(story.why);
}

/** The stories to show, and how many legacy records a shelf left out */
export function storiesOf(source: Stories): { stories: Story[]; legacy: number } {
  if (source instanceof Shelf) return { stories: [...source.stories], legacy: source.legacy.length };
  return { stories: [...source], legacy: 0 };
}

/** "1 legacy record (0.x) not shown." */
export function legacyNote(count: number): string {
  return `${count} legacy record${count === 1 ? "" : "s"} (0.x) not shown.`;
}

/** When a story or chapter ended, as an ISO time */
export function endOf(story: Story): string {
  return new Date(Date.parse(story.when) + story.took).toISOString();
}
