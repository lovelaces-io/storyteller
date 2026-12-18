/** The kinds of JSON text a terminal colors differently */
type Kind = "key" | "string" | "number" | "literal";
type Paint = (kind: Kind, text: string) => string;

const COLORS: Record<Kind, string> = { key: "\u001b[36m", string: "\u001b[32m", number: "\u001b[33m", literal: "\u001b[35m" };
const plain: Paint = (_kind, text) => text;

export type FormatJsonOptions = {
  /** Widest line before a value breaks onto its own lines. Default 80. */
  width?: number;
  /** Color keys, strings and numbers for a terminal. Default false. */
  colors?: boolean;
};

/**
 * JSON for a person to read: indented, with short arrays and objects kept on
 * one line and only the long ones broken up. Without colors it's still valid
 * JSON and reads back as the same value.
 */
export function formatJson(value: unknown, options: FormatJsonOptions = {}): string {
  const width = options.width ?? 80;
  const paint: Paint = options.colors ? (kind, text) => `${COLORS[kind]}${text}\u001b[0m` : plain;
  const render = (item: unknown, indent: string, room: number): string => {
    // One line when it fits; otherwise one line per entry, each given the same chance to fit
    if (oneLine(item, plain).length <= room) return oneLine(item, paint);
    const inner = `${indent}  `;
    if (Array.isArray(item)) {
      return `[\n${item.map((entry) => inner + render(entry, inner, width - inner.length - 1)).join(",\n")}\n${indent}]`;
    }
    if (isRecord(item)) {
      const lines = Object.entries(item).map(([key, entry]) => {
        const label = JSON.stringify(key);
        return `${inner}${paint("key", label)}: ${render(entry, inner, width - inner.length - label.length - 3)}`;
      });
      return `{\n${lines.join(",\n")}\n${indent}}`;
    }
    return oneLine(item, paint);
  };
  // A round trip through JSON drops what JSON can't hold, the same as JSON.stringify would
  return render(JSON.parse(JSON.stringify(value) ?? "null"), "", width);
}

/** A value on one line, with a space after each comma and colon */
function oneLine(item: unknown, paint: Paint): string {
  if (Array.isArray(item)) return `[${item.map((entry) => oneLine(entry, paint)).join(", ")}]`;
  if (isRecord(item)) {
    const entries = Object.entries(item).map(([key, entry]) => `${paint("key", JSON.stringify(key))}: ${oneLine(entry, paint)}`);
    return entries.length ? `{ ${entries.join(", ")} }` : "{}";
  }
  if (typeof item === "string") return paint("string", JSON.stringify(item));
  if (typeof item === "number") return paint("number", String(item));
  return paint("literal", JSON.stringify(item));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
