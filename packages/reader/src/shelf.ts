import { check, type CheckOptions } from "./check";
import { ref } from "./ref";
import { compact, parseDuration } from "./text";
import { isChapter, type Story } from "./types";

/** What a shelf can be loaded from: a file's text, log lines, rows, or an array of values */
export type ShelfSource = string | Iterable<unknown>;

/** A moment in time: a Date, or a duration back from now such as "1h" */
export type TimeInput = Date | string | number;

/**
 * Stories loaded from somewhere, ready to narrow and read. Every filter returns
 * a new shelf, so narrowing never changes the one you started with.
 */
export class Shelf implements Iterable<Story> {
  /** The 1.0 stories on this shelf, in order */
  readonly stories: readonly Story[];
  /** Records from Storyteller 0.x, as they were saved */
  readonly legacy: readonly unknown[];
  /** Lines or values that were neither a story nor a legacy record */
  readonly skipped: number;

  /** @internal Use shelf() to make one */
  constructor(stories: readonly Story[], legacy: readonly unknown[], skipped: number) {
    this.stories = stories;
    this.legacy = legacy;
    this.skipped = skipped;
  }

  /** How many stories are on the shelf */
  get size(): number {
    return this.stories.length;
  }

  [Symbol.iterator](): Iterator<Story> {
    return this.stories[Symbol.iterator]();
  }

  /** Stories that failed */
  failed(): Shelf {
    return this.where((story) => story.status === "failed");
  }

  /** Stories that hit a snag but carried on */
  snags(): Shelf {
    return this.where((story) => story.status === "snag");
  }

  /** Stories that went fine */
  ok(): Shelf {
    return this.where((story) => story.status === "ok");
  }

  /** Stories that started at or after a time: a Date, or a duration back from now like "1h" */
  since(when: TimeInput): Shelf {
    const cutoff = toTime(when);
    return this.where((story) => Date.parse(story.when) >= cutoff);
  }

  /** Stories that started at or before a time */
  until(when: TimeInput): Shelf {
    const cutoff = toTime(when);
    return this.where((story) => Date.parse(story.when) <= cutoff);
  }

  /** Stories that mention some text anywhere: descriptions, the five Ws, chapters. Case doesn't matter. */
  about(text: string): Shelf {
    const needle = text.toLowerCase();
    return this.where((story) => searchText(story).includes(needle));
  }

  /** Stories told by a who: "billing", or a value inside an object who */
  by(who: string): Shelf {
    const wanted = who.toLowerCase();
    return this.where((story) => whoValues(story.who).includes(wanted));
  }

  /** Stories that took longer than a duration such as "2s" */
  slowerThan(limit: string | number): Shelf {
    const milliseconds = parseDuration(limit);
    return this.where((story) => story.took > milliseconds);
  }

  /** Newest first */
  newest(): Shelf {
    return this.sorted((left, right) => Date.parse(right.when) - Date.parse(left.when));
  }

  /** Oldest first */
  oldest(): Shelf {
    return this.sorted((left, right) => Date.parse(left.when) - Date.parse(right.when));
  }

  /** The first stories, in the shelf's current order */
  first(count: number): Shelf {
    return new Shelf(this.stories.slice(0, Math.max(0, count)), this.legacy, this.skipped);
  }

  /** The last stories, in the shelf's current order */
  last(count: number): Shelf {
    return new Shelf(count > 0 ? this.stories.slice(-count) : [], this.legacy, this.skipped);
  }

  /** The story with this ref, such as "c7f757" */
  find(storyRef: string): Story | undefined {
    const wanted = storyRef.toLowerCase();
    return this.stories.find((story) => ref(story) === wanted);
  }

  private where(keep: (story: Story) => boolean): Shelf {
    return new Shelf(this.stories.filter(keep), this.legacy, this.skipped);
  }

  private sorted(order: (left: Story, right: Story) => number): Shelf {
    return new Shelf([...this.stories].sort(order), this.legacy, this.skipped);
  }
}

/**
 * Load stories from a file's text (JSON lines, or one JSON array), log lines
 * that put a prefix before the JSON, rows, or an array of values. 0.x records
 * go to `legacy`; anything else is counted in `skipped`. Never throws.
 *
 * @example
 * const stories = shelf(readFileSync("stories.jsonl", "utf8"));
 * recap(stories.since("1h"));
 */
export function shelf(source: ShelfSource, options: CheckOptions = {}): Shelf {
  const stories: Story[] = [];
  const legacy: unknown[] = [];
  let skipped = 0;
  for (const value of readValues(source)) {
    if (value === NOT_JSON) {
      skipped += 1;
      continue;
    }
    const result = check(value, options);
    if ("story" in result) stories.push(result.story);
    else if (result.reason === "legacy") legacy.push(value);
    else skipped += 1;
  }
  return new Shelf(stories, legacy, skipped);
}

/** Marks a line that held no JSON at all */
const NOT_JSON = Symbol("not json");

/** Every value in a source, with lines that held no JSON marked */
function* readValues(source: ShelfSource): Generator<unknown> {
  if (typeof source !== "string") {
    for (const item of source) yield typeof item === "string" ? readLine(item) : item;
    return;
  }
  const trimmed = source.trim();
  if (trimmed.startsWith("[")) {
    // One JSON array: a saved export, or rows written out as JSON
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        yield* parsed;
        return;
      }
    } catch {
      // Not one array after all; read it line by line
    }
  }
  for (const line of source.split("\n")) {
    if (line.trim()) yield readLine(line);
  }
}

/** One line's JSON: the whole line, or from its first brace, as hosted logs add a prefix */
function readLine(line: string): unknown {
  const trimmed = line.trim();
  for (const start of [0, trimmed.indexOf("{")]) {
    if (start < 0) continue;
    try {
      return JSON.parse(trimmed.slice(start));
    } catch {
      // Try the next place the JSON might start
    }
  }
  return NOT_JSON;
}

/** Turn a Date or a duration back from now into a time */
function toTime(when: TimeInput): number {
  if (when instanceof Date) return when.getTime();
  return Date.now() - parseDuration(when);
}

const searchCache = new WeakMap<Story, string>();

/** Every description and W in a story and its chapters, lowercased, for about() */
function searchText(story: Story): string {
  const cached = searchCache.get(story);
  if (cached !== undefined) return cached;
  const parts: string[] = [];
  const collect = (record: Story | Story["moments"][number]) => {
    for (const field of ["description", "who", "what", "where", "why"] as const) {
      const value = (record as Record<string, unknown>)[field];
      if (value !== undefined) parts.push(compact(value, Number.MAX_SAFE_INTEGER));
    }
    if (isChapter(record)) record.moments.forEach(collect);
  };
  collect(story);
  const text = parts.join("\n").toLowerCase();
  searchCache.set(story, text);
  return text;
}

/** A who as the lowercased texts it can be matched by */
function whoValues(who: unknown): string[] {
  if (who === undefined || who === null) return [];
  if (typeof who !== "object") return [String(who).toLowerCase()];
  return Object.values(who as Record<string, unknown>).map((value) => compact(value).toLowerCase());
}
