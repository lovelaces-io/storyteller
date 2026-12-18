import { normalizeError, normalizeValue, type JsonValue } from "../normalize";
import { redactString } from "../redaction";
import { isChapter, type Moment, type MomentDetails, type Story, type StoryStatus, type Why } from "./record";
import { retell, retellLive, storyLabel } from "./retell";
import { resolveSettings, type Audience, type ResolvedSettings, type StorytellerSettings } from "./settings";

/** A story in progress. Call it to add a moment; end it, fail it, or give it chapters. */
export type OpenStory = {
  /** Add a moment: a sentence for a person, then any of who, what, where and why */
  (description: string, details?: MomentDetails): void;
  /** Add a moment with only the Ws */
  (details: MomentDetails): void;
  /** Run part of the work as a chapter inside this story. It ends when the work returns and fails if it throws. */
  chapter<Result>(description: string, work: (chapter: OpenStory) => Result): Promise<Awaited<Result>>;
  /** Start a chapter to end yourself */
  chapter(description: string): OpenStory;
  /** End the story. Resolves once every audience has it. Ending twice does nothing. */
  end(): Promise<void>;
  /** End the story as failed, with why it failed. Resolves once every audience has it. */
  fail(why: unknown): Promise<void>;
};

/** Tells stories with the same settings. Holds no moments itself, so it's safe to share across an app. */
export type Teller = {
  /** Tell the story of one piece of work. It ends when the work returns, and fails (then rethrows) if it throws. */
  story<Result>(description: string, work: (story: OpenStory) => Result): Promise<Awaited<Result>>;
  /** The same, with the story's own Ws */
  story<Result>(description: string, details: MomentDetails, work: (story: OpenStory) => Result): Promise<Awaited<Result>>;
  /** Start a story to end yourself, for work that spans callbacks or events */
  begin(description: string, details?: MomentDetails): OpenStory;
  /** Wait for every story still being delivered, such as before a process exits */
  flush(): Promise<void>;
};

/** A story or chapter still being written */
type Draft = {
  description: string;
  who: JsonValue | undefined;
  what: JsonValue | undefined;
  where: JsonValue | undefined;
  startedAt: number;
  endedAt: number | undefined;
  entries: (Moment | Draft)[];
  why: Why | undefined;
  failed: boolean;
  /** The story's description, then any chapters this draft is inside */
  path: string[];
  /** The root story's who, which a moment's own who is compared to */
  storyWho: JsonValue | undefined;
};

const BEAT_KEYS = ["who", "what", "where", "why"];

/**
 * Make a teller: the settings every story shares. Do this once, usually in a
 * `storyteller.ts` that `init` writes, then tell a story wherever work happens.
 *
 * @param settings - Who tells the stories, where they go, and how they print
 * @returns A teller that starts stories
 *
 * @example
 * ```ts
 * export const teller = storyteller({ who: "shop" });
 *
 * await teller.story("Checkout", async (story) => {
 *   story("Started", { what: cart });
 *   const charge = await pay(cart);
 *   story("Charged", { what: charge, where: "stripe" });
 * });
 * ```
 */
export function storyteller(settings: StorytellerSettings = {}): Teller {
  const resolved = resolveSettings(settings);
  const tellerWho = settings.who === undefined ? undefined : cleanValue(settings.who, resolved);
  const tellerWhere = settings.where === undefined ? undefined : cleanValue(settings.where, resolved);
  const delivery = createDelivery(resolved);

  /** Start a story, falling back to one that does nothing if starting fails */
  function begin(description: string, details: MomentDetails = {}): OpenStory {
    try {
      const who = details.who === undefined ? tellerWho : cleanValue(details.who, resolved);
      const draft = createDraft(cleanText(description, resolved), who, [], who);
      draft.what = details.what === undefined ? undefined : cleanValue(details.what, resolved);
      draft.where = details.where === undefined ? tellerWhere : cleanValue(details.where, resolved);
      // Live lines and warnings name the story by its label, so ones running at once stay apart
      draft.path = [storyLabel(draft.description, draft.what)];
      unfinished.add(draft);
      watchForUnfinishedStories();
      return openStory(draft, resolved, (story) => {
        unfinished.delete(draft);
        return delivery.deliver(story);
      });
    } catch {
      return silentStory();
    }
  }

  /** Tell a whole story around a piece of work */
  async function story<Result>(
    description: string,
    detailsOrWork: MomentDetails | ((story: OpenStory) => Result),
    maybeWork?: (story: OpenStory) => Result
  ): Promise<Awaited<Result>> {
    const work = typeof detailsOrWork === "function" ? detailsOrWork : maybeWork;
    const details = typeof detailsOrWork === "function" ? {} : detailsOrWork;
    const open = begin(description, details);
    if (!work) {
      await open.end();
      return undefined as Awaited<Result>;
    }
    try {
      const result = await work(open);
      await open.end();
      return result;
    } catch (error) {
      await open.fail(error);
      throw error;
    }
  }

  return { story, begin, flush: () => delivery.flush() };
}

/** Make a draft for a story or chapter */
function createDraft(description: string, who: JsonValue | undefined, path: string[], storyWho: JsonValue | undefined): Draft {
  return {
    description,
    who,
    what: undefined,
    where: undefined,
    startedAt: Date.now(),
    endedAt: undefined,
    entries: [],
    why: undefined,
    failed: false,
    path: [...path, description],
    storyWho,
  };
}

/**
 * Wrap a draft in the callable story the caller writes to.
 *
 * @param draft - The story or chapter being written
 * @param settings - The teller's settings
 * @param finish - What to do with the finished record: deliver a story, or nothing for a chapter
 */
function openStory(draft: Draft, settings: ResolvedSettings, finish: (story: Story) => Promise<void>): OpenStory {
  let ended: Promise<void> | undefined;
  let warnedLate = false;

  /** Add one moment, unless the story already ended */
  function addMoment(first: string | MomentDetails, second?: MomentDetails): void {
    try {
      if (ended) {
        if (!warnedLate) console.warn(`[storyteller] "${draft.path.join(" › ")}" already ended; a moment added after that was ignored`);
        warnedLate = true;
        return;
      }
      const moment = buildMoment(first, second, draft, settings);
      draft.entries.push(moment);
      if (settings.live && settings.format !== "none") console.log(retellLive(moment, draft.path, draft.storyWho, settings.colors()));
    } catch {
      // Logging never throws into the app
    }
  }

  /** End once, with or without a reason it failed */
  function close(why: unknown, failed: boolean): Promise<void> {
    if (ended) return ended;
    try {
      draft.endedAt = Date.now();
      draft.failed = failed;
      if (failed) draft.why = cleanWhy(why, settings);
      ended = finish(finishDraft(draft)).catch(() => {});
    } catch {
      ended = Promise.resolve();
    }
    return ended;
  }

  function chapter<Result>(description: string, work?: (chapter: OpenStory) => Result): OpenStory | Promise<Awaited<Result>> {
    let child: OpenStory;
    try {
      // A chapter shares its story's who, so it doesn't repeat it
      const childDraft = createDraft(cleanText(description, settings), undefined, draft.path, draft.storyWho);
      if (!ended) draft.entries.push(childDraft);
      child = openStory(childDraft, settings, () => Promise.resolve());
    } catch {
      child = silentStory();
    }
    if (!work) return child;
    return runChapter(child, work);
  }

  return Object.assign(addMoment, {
    chapter: chapter as OpenStory["chapter"],
    end: () => close(undefined, false),
    fail: (why: unknown) => close(why, true),
  });
}

/** Run a chapter's work, ending it on return and failing it (then rethrowing) on a throw */
async function runChapter<Result>(chapter: OpenStory, work: (chapter: OpenStory) => Result): Promise<Awaited<Result>> {
  try {
    const result = await work(chapter);
    await chapter.end();
    return result;
  } catch (error) {
    await chapter.fail(error);
    throw error;
  }
}

/** Turn the arguments of `story(...)` into a moment, in the record's field order */
function buildMoment(first: string | MomentDetails, second: MomentDetails | undefined, draft: Draft, settings: ResolvedSettings): Moment {
  const { description, details } = readMomentArguments(first, second);
  const who = details.who === undefined ? undefined : cleanValue(details.who, settings);
  const moment: Moment = {
    ...(description === undefined ? {} : { description: cleanText(description, settings) }),
    ...(who === undefined || sameValue(who, draft.storyWho) ? {} : { who }),
    ...(details.what === undefined ? {} : { what: cleanValue(details.what, settings) }),
    ...(details.where === undefined ? {} : { where: cleanValue(details.where, settings) }),
    when: new Date().toISOString(),
  };
  if (details.why !== undefined) moment.why = cleanWhy(details.why, settings);
  return moment;
}

/**
 * Read what was passed to `story(...)`. Text is the description and an object
 * of Ws is the details. As a safety net, any other value is kept rather than
 * lost: an error becomes the why, anything else the what.
 */
function readMomentArguments(first: unknown, second: unknown): { description: string | undefined; details: MomentDetails } {
  if (typeof first === "string") {
    if (second === undefined || isMomentDetails(second)) return { description: first, details: (second as MomentDetails | undefined) ?? {} };
    return { description: first, details: second instanceof Error ? { why: second } : { what: second } };
  }
  if (isMomentDetails(first)) return { description: undefined, details: first };
  return { description: undefined, details: first instanceof Error ? { why: first } : { what: first } };
}

/** Whether a value is a plain object whose keys are only the Ws */
function isMomentDetails(value: unknown): value is MomentDetails {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.keys(value).every((key) => BEAT_KEYS.includes(key));
}

/** Turn a finished draft into its record, chapters included */
function finishDraft(draft: Draft): Story {
  const endedAt = draft.endedAt ?? Date.now();
  const moments = draft.entries.map((entry) => (isDraft(entry) ? finishDraft(entry) : entry));
  const story: Story = {
    description: draft.description,
    ...(draft.who === undefined ? {} : { who: draft.who }),
    ...(draft.what === undefined ? {} : { what: draft.what }),
    ...(draft.where === undefined ? {} : { where: draft.where }),
    when: new Date(draft.startedAt).toISOString(),
    ...(draft.why === undefined ? {} : { why: draft.why }),
    status: statusOf(draft.failed, moments),
    took: endedAt - draft.startedAt,
    moments,
  };
  return story;
}

/** Failed if it was failed; a snag if any moment has a why or any chapter didn't go to plan; ok otherwise */
function statusOf(failed: boolean, moments: (Moment | Story)[]): StoryStatus {
  if (failed) return "failed";
  const hitSnag = moments.some((moment) => (isChapter(moment) ? moment.status !== "ok" : moment.why !== undefined));
  return hitSnag ? "snag" : "ok";
}

/** Whether an entry is a chapter still being written */
function isDraft(entry: Moment | Draft): entry is Draft {
  return "entries" in entry;
}

/** Make a value safe to store: normalized, redacted, then masked by the caller's function */
function cleanValue(value: unknown, settings: ResolvedSettings): JsonValue {
  return maskText(normalizeValue(value, { redact: settings.redact }), settings);
}

/**
 * Make a why safe to store. Text stays text, an error (or something shaped like
 * one) becomes an error record with its cause chain, and any other value is kept
 * as the value it was, so `{ why: { code: 7 } }` stays an object.
 */
function cleanWhy(why: unknown, settings: ResolvedSettings): Why {
  if (typeof why === "string") return cleanText(why, settings);
  if (!isErrorLike(why)) return cleanValue(why, settings);
  return maskText(normalizeError(why, { redact: settings.redact }) as unknown as JsonValue, settings) as unknown as Why;
}

/** An Error, or an object carrying an error's name or message, as errors from another process do */
function isErrorLike(value: unknown): boolean {
  if (value instanceof Error) return true;
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return typeof record["message"] === "string" || typeof record["name"] === "string";
}

/** Make a description or reason safe to store */
function cleanText(text: string, settings: ResolvedSettings): string {
  const redacted = settings.redact ? redactString(text) : text;
  return settings.mask ? safeMask(settings.mask, redacted) : redacted;
}

/** Run the caller's mask on every text value inside a JSON value */
function maskText(value: JsonValue, settings: ResolvedSettings): JsonValue {
  const mask = settings.mask;
  if (!mask) return value;
  const walk = (item: JsonValue): JsonValue => {
    if (typeof item === "string") return safeMask(mask, item);
    if (Array.isArray(item)) return item.map(walk);
    if (item !== null && typeof item === "object") return Object.fromEntries(Object.entries(item).map(([key, entry]) => [key, walk(entry)]));
    return item;
  };
  return walk(value);
}

/** Run the caller's mask, keeping the text as it was if the mask throws */
function safeMask(mask: (text: string) => string, text: string): string {
  try {
    const masked = mask(text);
    return typeof masked === "string" ? masked : text;
  } catch {
    return text;
  }
}

/** Whether two JSON values are the same */
function sameValue(left: JsonValue, right: JsonValue | undefined): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** A story that accepts every call and records nothing, for when starting one fails */
function silentStory(): OpenStory {
  const nothing = Object.assign(() => {}, {
    chapter: ((_description: string, work?: (chapter: OpenStory) => unknown) => (work ? runChapter(nothing, work) : nothing)) as OpenStory["chapter"],
    end: () => Promise.resolve(),
    fail: () => Promise.resolve(),
  });
  return nothing;
}

/**
 * Print finished stories and hand them to the audiences, never letting a
 * broken audience reach the app, and never holding more than `maxInFlight`
 * deliveries at once.
 */
function createDelivery(settings: ResolvedSettings) {
  const pending = new Set<Promise<void>>();
  let dropped = 0;

  /** Print a story and send it to every audience */
  function deliver(story: Story): Promise<void> {
    print(story, settings);
    if (!settings.audiences.length) return Promise.resolve();
    if (pending.size >= settings.maxInFlight) {
      dropped++;
      return Promise.resolve();
    }
    if (dropped) {
      story.dropped = dropped;
      dropped = 0;
    }
    const run = Promise.all(settings.audiences.map((audience) => hearSafely(audience, story, settings))).then(() => {});
    pending.add(run);
    void run.finally(() => pending.delete(run));
    return run;
  }

  /** Wait for every delivery still running */
  async function flush(): Promise<void> {
    while (pending.size) await Promise.all([...pending]);
  }

  return { deliver, flush };
}

/** Print a story the way the settings say */
function print(story: Story, settings: ResolvedSettings): void {
  try {
    if (settings.format === "text") console.log(retell(story, { colors: settings.colors() }));
    else if (settings.format === "json") console.log(JSON.stringify(story));
  } catch {
    // Printing never throws into the app
  }
}

/** Hand a story to one audience, reporting a failure instead of throwing it */
async function hearSafely(audience: Audience, story: Story, settings: ResolvedSettings): Promise<void> {
  const name = typeof audience === "function" ? audience.name || "audience" : audience.name;
  try {
    await (typeof audience === "function" ? audience(story) : audience.hear(story));
  } catch (error) {
    try {
      if (settings.onAudienceError) settings.onAudienceError(error, name);
      else console.error(`[storyteller] audience "${name}" failed`, error);
    } catch {
      // A broken error handler can't reach the app either
    }
  }
}

/** Every story started with begin() and not yet ended, across all tellers */
const unfinished = new Set<Draft>();
let watching = false;

/** Once per process, list any stories still open when it exits */
function watchForUnfinishedStories(): void {
  if (watching) return;
  watching = true;
  try {
    const runtime = globalThis as { process?: { once?: (event: string, listener: () => void) => void } };
    runtime.process?.once?.("exit", () => {
      if (!unfinished.size) return;
      const names = [...unfinished].map((draft) => draft.description).join(", ");
      console.warn(`[storyteller] ${unfinished.size} ${unfinished.size === 1 ? "story" : "stories"} never ended: ${names}`);
    });
  } catch {
    // No process to watch, such as in a browser
  }
}
