import type { JsonValue } from "../normalize";
import { isChapter, type Moment, type Story, type StoryStatus } from "./record";
import { describeWhy } from "./retell";

/** One story as a row for a stories table: columns to query and index, and the whole story for a JSON column */
export type StoryRow = {
  /** The six-character ref storyreader shows for this story */
  ref: string;
  description: string;
  /** Text as it is; anything else as JSON text, so the column has one type */
  who: string | null;
  status: StoryStatus;
  when: string;
  /** Milliseconds */
  took: number;
  /** Why it failed or snagged, as text */
  why: string | null;
  story: Story;
};

/** One moment as a row for a moments table, joined to its story by ref */
export type MomentRow = {
  ref: string;
  /** Order within the story, from 0, chapters included */
  index: number;
  /** The chapters it sits in, named as storyreader names them ("Reconcile account #2"); empty for the story's own moments */
  path: string[];
  description: string | null;
  who: string | null;
  what: string | null;
  where: string | null;
  when: string;
  /** Milliseconds since the story began */
  at: number;
  why: string | null;
};

/**
 * A story as the standard row for a stories table. Save it with an audience:
 * `(story) => db.insert("stories", row(story))`. Any other shape works too.
 *
 * @param story - A finished story, as an audience hears it
 * @returns The columns, with the whole story under `story`
 */
export function row(story: Story): StoryRow {
  return {
    ref: storyRef(story),
    description: story.description,
    who: asText(story.who),
    status: story.status,
    when: story.when,
    took: story.took,
    why: headlineWhy(story),
    story,
  };
}

/**
 * Every moment in a story as a row, chapters flattened in order, for teams
 * that search single steps in SQL.
 *
 * @param story - A finished story, as an audience hears it
 * @returns One row per moment; chapters add their name to `path`
 */
export function momentRows(story: Story): MomentRow[] {
  const ref = storyRef(story);
  const began = Date.parse(story.when);
  const rows: MomentRow[] = [];
  const walk = (moments: (Moment | Story)[], path: string[]) => {
    const names = chapterNames(moments);
    for (const moment of moments) {
      if (isChapter(moment)) {
        walk(moment.moments, [...path, names.get(moment) ?? moment.description]);
        continue;
      }
      rows.push({
        ref,
        index: rows.length,
        path,
        description: moment.description ?? null,
        who: asText(moment.who),
        what: asText(moment.what),
        where: asText(moment.where),
        when: moment.when,
        at: Date.parse(moment.when) - began,
        why: moment.why === undefined ? null : describeWhy(moment.why),
      });
    }
  };
  walk(story.moments, []);
  return rows;
}

/**
 * The ref storyreader shows: FNV-1a over the story's time, description and
 * who, the first six hex characters. Storyreader's tests hold the two to the
 * same answer.
 */
function storyRef(story: Story): string {
  let hash = 2166136261;
  const text = `${story.when}|${story.description}|${JSON.stringify(story.who ?? "")}`;
  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 6);
}

/** The story's own why when it failed, else the first snag's, looking inside chapters */
function headlineWhy(story: Story): string | null {
  if (story.why !== undefined) return describeWhy(story.why);
  for (const moment of story.moments) {
    const found = isChapter(moment) ? headlineWhy(moment) : moment.why === undefined ? null : describeWhy(moment.why);
    if (found !== null) return found;
  }
  return null;
}

/** Repeated chapters get a number ("Reconcile account #2"), the way storyreader names them */
function chapterNames(moments: (Moment | Story)[]): Map<Story, string> {
  const chapters = moments.filter(isChapter);
  const totals = new Map<string, number>();
  for (const chapter of chapters) totals.set(chapter.description, (totals.get(chapter.description) ?? 0) + 1);
  const seen = new Map<string, number>();
  const names = new Map<Story, string>();
  for (const chapter of chapters) {
    const position = (seen.get(chapter.description) ?? 0) + 1;
    seen.set(chapter.description, position);
    names.set(chapter, (totals.get(chapter.description) ?? 0) > 1 ? `${chapter.description} #${position}` : chapter.description);
  }
  return names;
}

/** A W as one column type: text as it is, anything else as JSON text */
function asText(value: JsonValue | undefined): string | null {
  if (value === undefined || value === null) return null;
  return typeof value === "string" ? value : JSON.stringify(value);
}
