import { isLegacy } from "../check";
import { Shelf } from "../shelf";
import { clock, compact, day } from "../text";
import { escapeHtml as escape } from "./html";
import type { DataOptions, WordsOptions } from "./shared";

/**
 * Records from Storyteller 0.x, listed apart and labeled as legacy. The other
 * views read 1.0 stories only; this one shows the old records as they were saved.
 *
 * @example
 * console.log(legacy(shelf(text)));
 * // legacy  2026-11-02 09:14:22  Information  "Checkout complete"  (0.x record, shown as saved)
 */
export function legacy(source: Shelf | Iterable<unknown>, options: DataOptions): unknown[];
export function legacy(source: Shelf | Iterable<unknown>, options?: WordsOptions): string;
export function legacy(source: Shelf | Iterable<unknown>, options: WordsOptions | DataOptions = {}): string | unknown[] {
  const records = source instanceof Shelf ? [...source.legacy] : [...source].filter(isLegacy);
  if (options.as === "json") return records;
  const lines = records.map(describe);
  if (options.as === "html") {
    return `<section class="storyreader sr-legacy">${lines.length ? `<ul>${lines.map((line) => `<li>${escape(line)}</li>`).join("")}</ul>` : "<p>No legacy records.</p>"}</section>`;
  }
  return lines.length ? lines.join("\n") : "No legacy records.";
}

function describe(value: unknown): string {
  const record = value as Record<string, unknown>;
  const timestamp = typeof record["timestamp"] === "string" && !Number.isNaN(Date.parse(record["timestamp"])) ? record["timestamp"] : undefined;
  const parts = ["legacy", timestamp ? `${day(timestamp)} ${clock(timestamp)}` : "unknown time"];
  if (typeof record["level"] === "string") parts.push(record["level"]);
  parts.push(`"${compact(record["title"], 120)}"`, "(0.x record, shown as saved)");
  return parts.join("  ");
}
