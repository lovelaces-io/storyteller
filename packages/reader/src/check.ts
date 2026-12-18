import type { Story } from "./types";

/** Why a value isn't a 1.0 story */
export type CheckReason = "not a story" | "legacy" | "too large" | "bad time" | "bad shape";

/** A story, or the reason a value isn't one */
export type CheckResult = { story: Story } | { reason: CheckReason };

export type CheckOptions = {
  /** Largest record accepted, measured as JSON in UTF-8 bytes. Default 256 KiB. */
  maxBytes?: number;
};

export const DEFAULT_MAX_BYTES = 256 * 1024;
const STATUSES = new Set(["ok", "snag", "failed"]);
const LEGACY_LEVELS = new Set(["Information", "Warning", "Error"]);
// Deep enough for any real nesting of chapters, shallow enough to stop a crafted record
const MAX_DEPTH = 32;

/**
 * Check whether a value is a Storyteller 1.0 story, for anything that receives
 * stories it didn't write: a file, a log, a request body. Takes the value or its
 * JSON text, and never throws.
 *
 * @example
 * const result = check(request.body);
 * if ("reason" in result) return response.status(400).json({ error: result.reason });
 * await db.insert("stories", { story: result.story });
 */
export function check(value: unknown, options: CheckOptions = {}): CheckResult {
  let parsed = value;
  let text: string | undefined;
  if (typeof value === "string") {
    text = value;
    try {
      parsed = JSON.parse(value);
    } catch {
      return { reason: "not a story" };
    }
  }
  if (!isRecord(parsed)) return { reason: "not a story" };
  if (isLegacy(parsed)) return { reason: "legacy" };
  if (!Array.isArray(parsed["moments"]) && !("status" in parsed)) return { reason: "not a story" };

  const size = byteLength(text ?? safeStringify(parsed));
  if (size === undefined) return { reason: "not a story" };
  if (size > (options.maxBytes ?? DEFAULT_MAX_BYTES)) return { reason: "too large" };

  const problem = storyProblem(parsed, 0);
  return problem ? { reason: problem } : { story: parsed as Story };
}

/**
 * Whether a value is a record from Storyteller 0.x: a title, a level and notes.
 * Storyreader lists these apart, as they were saved, rather than reading them as stories.
 */
export function isLegacy(value: unknown): boolean {
  if (!isRecord(value) || typeof value["title"] !== "string") return false;
  return Array.isArray(value["notes"]) || (typeof value["level"] === "string" && LEGACY_LEVELS.has(value["level"]));
}

/** What's wrong with a story or chapter, if anything */
function storyProblem(value: Record<string, unknown>, depth: number): CheckReason | undefined {
  if (depth > MAX_DEPTH) return "bad shape";
  if (!isTime(value["when"])) return "bad time";
  if (typeof value["description"] !== "string") return "bad shape";
  if (typeof value["status"] !== "string" || !STATUSES.has(value["status"])) return "bad shape";
  if (typeof value["took"] !== "number" || !Number.isFinite(value["took"]) || value["took"] < 0) return "bad shape";
  if ("dropped" in value && typeof value["dropped"] !== "number") return "bad shape";
  const moments = value["moments"];
  if (!Array.isArray(moments)) return "bad shape";
  for (const moment of moments) {
    if (!isRecord(moment)) return "bad shape";
    const problem = Array.isArray(moment["moments"]) ? storyProblem(moment, depth + 1) : momentProblem(moment);
    if (problem) return problem;
  }
  return undefined;
}

/** What's wrong with one moment, if anything */
function momentProblem(moment: Record<string, unknown>): CheckReason | undefined {
  if (!isTime(moment["when"])) return "bad time";
  if ("description" in moment && typeof moment["description"] !== "string") return "bad shape";
  return undefined;
}

/** An ISO time Date can read */
function isTime(value: unknown): boolean {
  return typeof value === "string" && /^\d{4}-\d\d-\d\dT/.test(value) && !Number.isNaN(Date.parse(value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeStringify(value: unknown): string | undefined {
  try {
    return JSON.stringify(value);
  } catch {
    return undefined;
  }
}

function byteLength(text: string | undefined): number | undefined {
  return text === undefined ? undefined : new TextEncoder().encode(text).length;
}
