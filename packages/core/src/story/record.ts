import type { JsonValue, StoryError } from "../normalize";

/** How a story went: it worked, something went wrong along the way, or it stopped */
export type StoryStatus = "ok" | "snag" | "failed";

/** Why something went wrong: a reason in words, or an error with its message, stack and cause */
export type Why = string | StoryError | JsonValue;

/** The details a moment can carry, besides its description. `when` is always set for you. */
export type MomentDetails = {
  /** Who did it: an app, a service, a job, an agent. Text or an object. */
  who?: unknown;
  /** What it was about: any value, such as a cart, a response or a Map */
  what?: unknown;
  /** Where it happened: a provider, a region, a file, a table */
  where?: unknown;
  /** Why it went wrong: a reason in words, or an error. A moment with a why is a snag. */
  why?: unknown;
};

/** One thing that happened in a story. Fields always appear in this order; absent ones are left out. */
export type Moment = {
  description?: string;
  who?: JsonValue;
  what?: JsonValue;
  where?: JsonValue;
  when: string;
  why?: Why;
};

/** A finished piece of work: its own fields in moment order, then how it went and every moment. Chapters are stories inside `moments`. */
export type Story = {
  description: string;
  who?: JsonValue;
  what?: JsonValue;
  where?: JsonValue;
  when: string;
  why?: Why;
  status: StoryStatus;
  /** Milliseconds from start to end */
  took: number;
  moments: (Moment | Story)[];
  /** Stories dropped before this one because too many were still being delivered */
  dropped?: number;
};

const STATUSES: readonly string[] = ["ok", "snag", "failed"];

/**
 * Check whether a value is a story record, such as one a browser posted to your server.
 *
 * @param value - Anything, usually parsed JSON
 * @returns True when the value has a story's required fields with the right types
 */
export function isStory(value: unknown): value is Story {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["description"] === "string" &&
    typeof record["when"] === "string" &&
    typeof record["status"] === "string" &&
    STATUSES.includes(record["status"]) &&
    typeof record["took"] === "number" &&
    Array.isArray(record["moments"])
  );
}

/**
 * Check whether a moment is a chapter: a story of its own inside its parent.
 *
 * @param moment - A moment or chapter from a story's `moments`
 */
export function isChapter(moment: Moment | Story): moment is Story {
  return "moments" in moment && Array.isArray(moment.moments);
}
