import { ref } from "./ref";
import { whyText } from "./text";
import { isChapter, type Moment, type Story } from "./types";

/** The point where something went wrong in a story */
export type Turn = {
  /** The chapters it's inside, outermost first. A repeated chapter is numbered: "Reconcile account #2" */
  path: string[];
  /** Milliseconds from the story's start */
  at: number;
  description: string;
  why: string;
  /** True where a story or chapter failed and stopped, false for a snag it carried on from */
  stopped: boolean;
  /** The moment just before, which is often the clue */
  before?: string;
};

/**
 * Every point in a story where something went wrong: each moment with a why,
 * and where a story or chapter stopped. A failure that rose from a chapter to
 * its story is reported once, at the deepest point.
 */
export function turns(story: Story): Turn[] {
  return turnsWithin(story, [], Date.parse(story.when));
}

function turnsWithin(story: Story, path: string[], start: number): Turn[] {
  const found: Turn[] = [];
  const names = chapterNames(story);
  story.moments.forEach((moment, index) => {
    if (isChapter(moment)) {
      found.push(...turnsWithin(moment, [...path, names.get(moment)!], start));
      return;
    }
    if (moment.why === undefined) return;
    const before = describe(story.moments[index - 1]);
    found.push({ path, at: Date.parse(moment.when) - start, description: moment.description ?? "", why: whyText(moment.why), stopped: false, ...(before ? { before } : {}) });
  });
  if (story.status === "failed" && story.why !== undefined) {
    const why = whyText(story.why);
    // A chapter that threw fails, and then its story fails with the same error: say it once
    const alreadyStopped = found.some((turn) => turn.stopped && turn.why === why);
    if (!alreadyStopped) {
      const before = describe(story.moments.at(-1));
      found.push({ path, at: Date.parse(story.when) + story.took - start, description: "Stopped", why, stopped: true, ...(before ? { before } : {}) });
    }
  }
  return found;
}

/** A name for each chapter, numbered when the same description repeats */
export function chapterNames(story: Story): Map<Story, string> {
  const chapters = story.moments.filter(isChapter);
  const totals = new Map<string, number>();
  for (const chapter of chapters) totals.set(chapter.description, (totals.get(chapter.description) ?? 0) + 1);
  const seen = new Map<string, number>();
  const names = new Map<Story, string>();
  for (const chapter of chapters) {
    const position = (seen.get(chapter.description) ?? 0) + 1;
    seen.set(chapter.description, position);
    names.set(chapter, totals.get(chapter.description)! > 1 ? `${chapter.description} #${position}` : chapter.description);
  }
  return names;
}

function describe(moment: Moment | Story | undefined): string | undefined {
  return moment?.description || undefined;
}

/**
 * Which stories count as the same problem: the same description, status and
 * why, exactly. Ids belong in who, what or where, never in the description, so
 * an exact match is enough and nothing has to guess.
 */
function threadKey(story: Story, status: Thread["status"], turn: Turn): string {
  return JSON.stringify([story.description, status, turn.why]);
}

/** The same thing going wrong again and again, across stories */
export type Thread = {
  /** The story's description */
  description: string;
  status: "snag" | "failed";
  why: string;
  /** How many stories it happened in */
  count: number;
  /** When the latest of those stories started */
  last: string;
  /** Refs of the latest three, oldest first */
  refs: string[];
};

/**
 * Group what went wrong across many stories: the same description with the
 * same why is one thread. Most frequent first, failures before snags.
 *
 * Threads group on the description as written, so keep descriptions the same
 * every time and put ids in `what`: "Checkout" with `{ order: "a41" }`.
 */
export function threads(stories: Iterable<Story>): Thread[] {
  const byKey = new Map<string, { description: string; status: Thread["status"]; why: string; stories: Story[] }>();
  for (const story of stories) {
    for (const turn of turns(story)) {
      const status = turn.stopped ? "failed" : "snag";
      const key = threadKey(story, status, turn);
      const thread = byKey.get(key) ?? { description: story.description, status, why: turn.why, stories: [] };
      if (thread.stories.at(-1) !== story) thread.stories.push(story);
      byKey.set(key, thread);
    }
  }
  return [...byKey.values()]
    .map((thread) => {
      const ordered = [...thread.stories].sort((left, right) => Date.parse(left.when) - Date.parse(right.when));
      return { description: thread.description, status: thread.status, why: thread.why, count: ordered.length, last: ordered.at(-1)!.when, refs: ordered.slice(-3).map(ref) };
    })
    .sort((left, right) => right.count - left.count || (left.status === right.status ? 0 : left.status === "failed" ? -1 : 1) || Date.parse(right.last) - Date.parse(left.last));
}
