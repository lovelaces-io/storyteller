import type { Story } from "./types";

/**
 * A six-character handle for a story, like `c7f757`, made from its own time,
 * description and who. Nothing extra is stored, and the same story always gets
 * the same ref, so a person or an agent can name one story in a long file.
 */
export function ref(story: Story): string {
  // FNV-1a: tiny, fast, and the same in every JavaScript runtime
  let hash = 2166136261;
  const text = `${story.when}|${story.description}|${JSON.stringify(story.who ?? "")}`;
  for (let index = 0; index < text.length; index++) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0").slice(0, 6);
}
