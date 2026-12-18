/**
 * The shape of a Storyteller 1.0 story, as it travels: plain JSON. Storyreader
 * keeps its own copy of this shape because it reads records it can't trust,
 * from files, logs and other services, and checks them against it.
 */

/** How a story or chapter went */
export type Status = "ok" | "snag" | "failed";

/** One thing that happened: a description and the five Ws */
export type Moment = {
  description?: string;
  who?: unknown;
  what?: unknown;
  where?: unknown;
  when: string;
  why?: unknown;
};

/** A piece of work, or a chapter inside one */
export type Story = {
  description: string;
  who?: unknown;
  what?: unknown;
  where?: unknown;
  when: string;
  why?: unknown;
  status: Status;
  /** Milliseconds from start to end */
  took: number;
  /** Moments and chapters, in the order they happened */
  moments: Array<Moment | Story>;
  /** Stories dropped before this one because too many were in delivery */
  dropped?: number;
};

/** The three outputs every view can give */
export type Output = "text" | "html" | "json";

/** Whether a moment is a chapter: a story inside a story */
export function isChapter(moment: Moment | Story): moment is Story {
  return Array.isArray((moment as Story).moments);
}
