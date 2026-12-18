/** Small helpers every view uses to turn record values into readable text */

/** A why as one line: its text, an error's message, or any other value as compact JSON */
export function whyText(why: unknown): string {
  if (typeof why === "string") return why;
  if (why !== null && typeof why === "object" && !Array.isArray(why)) {
    const record = why as Record<string, unknown>;
    if (typeof record["message"] === "string" && record["message"]) return record["message"];
    if (typeof record["name"] === "string" && record["name"]) return record["name"];
  }
  return compact(why);
}

/** Any value as short text: strings as they are, everything else as JSON */
export function compact(value: unknown, limit = 160): string {
  let text: string;
  if (typeof value === "string") text = value;
  else {
    try {
      text = JSON.stringify(value) ?? String(value);
    } catch {
      text = String(value);
    }
  }
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

/** A what value inline, the way a card shows it: {items=3 total=42} */
export function inlineValue(value: unknown, limit = 80): string {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return compact(value, limit);
  const parts = Object.entries(value as Record<string, unknown>).map(([key, item]) =>
    `${key}=${typeof item === "string" ? item : compact(item, 40)}`
  );
  const text = `{${parts.join(" ")}}`;
  return text.length > limit ? `${text.slice(0, limit - 2)}…}` : text;
}

/** Milliseconds as a short duration: 0.4s, 12.6s, 1m05s, 2h03m */
export function duration(milliseconds: number): string {
  if (milliseconds >= 3_600_000) return `${Math.floor(milliseconds / 3_600_000)}h${String(Math.floor((milliseconds % 3_600_000) / 60_000)).padStart(2, "0")}m`;
  if (milliseconds >= 60_000) return `${Math.floor(milliseconds / 60_000)}m${String(Math.round((milliseconds % 60_000) / 1000)).padStart(2, "0")}s`;
  return `${(milliseconds / 1000).toFixed(1)}s`;
}

/** Time from a story's start to a moment: +3.9s */
export function offset(start: string, when: string): string {
  return `+${duration(Math.max(0, Date.parse(when) - Date.parse(start)))}`;
}

/** Local time of day, HH:MM:SS */
export function clock(iso: string): string {
  const date = new Date(iso);
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map((part) => String(part).padStart(2, "0")).join(":");
}

/** Local date, YYYY-MM-DD */
export function day(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Who told a story, as text */
export function whoText(who: unknown): string {
  return who === undefined ? "" : compact(who, 40);
}

/** "1 moment", "3 moments" */
export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

const UNITS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };

/**
 * Read a duration: a number of milliseconds, or text like 90s, 5m, 1h, 2d, 1w.
 * Throws on anything else, because a filter that silently matched nothing would mislead.
 */
export function parseDuration(input: string | number): number {
  if (typeof input === "number" && Number.isFinite(input) && input >= 0) return input;
  const match = /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)$/.exec(String(input).trim());
  if (!match) throw new Error(`Not a duration: "${input}". Use a number of milliseconds or text like 90s, 5m, 1h, 2d.`);
  return Number(match[1]) * UNITS[match[2]!]!;
}
