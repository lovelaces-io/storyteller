import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** Read a file of this package, relative to the package root */
function readPackageFile(path: string): string {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

/** The skill's frontmatter as key and value pairs, plus any comment lines left in it */
function readFrontmatter(skill: string): { fields: Record<string, string>; comments: string[] } {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(skill);
  if (!match) throw new Error("SKILL.md has no frontmatter");
  const fields: Record<string, string> = {};
  const comments: string[] = [];
  for (const line of match[1]!.split("\n")) {
    if (line.trim().startsWith("#")) {
      comments.push(line.trim());
      continue;
    }
    const separator = line.indexOf(":");
    if (separator > 0) fields[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }
  return { fields, comments };
}

const skill = readPackageFile("skills/storyteller/SKILL.md");
const { fields, comments } = readFrontmatter(skill);

// The Agent Skills format: agents refuse or skip a skill that breaks these
const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const NAME_MAX_LENGTH = 64;
const DESCRIPTION_MAX_LENGTH = 1024;

describe("the storyteller skill", () => {
  it("is named for its folder, in the form agents accept", () => {
    expect(fields["name"]).toBe("storyteller");
    expect(fields["name"]).toMatch(NAME_PATTERN);
    expect(fields["name"]!.length).toBeLessThanOrEqual(NAME_MAX_LENGTH);
  });

  it("has a finished description within the length agents read", () => {
    const description = fields["description"] ?? "";
    expect(description.length).toBeGreaterThan(0);
    expect(description.length).toBeLessThanOrEqual(DESCRIPTION_MAX_LENGTH);
    // The description decides when an agent loads the skill, so no placeholder ships
    expect(comments.filter((comment) => comment.includes("TODO"))).toEqual([]);
  });

  it("carries the guide init writes, word for word", () => {
    expect(skill).toContain(readPackageFile("snippets/agents-section.md").trim());
  });

  it("is published as a plugin with the package's version", () => {
    const manifest = JSON.parse(readPackageFile("package.json")) as { version: string; files: string[] };
    const plugin = JSON.parse(readPackageFile(".claude-plugin/plugin.json")) as { name: string; version: string };
    expect(plugin.name).toBe("storyteller");
    expect(plugin.version).toBe(manifest.version);
    expect(manifest.files).toContain("skills");
  });

  it("is listed in the repository's marketplace from this package", () => {
    const marketplace = JSON.parse(readFileSync(new URL("../../../.claude-plugin/marketplace.json", import.meta.url), "utf8")) as {
      plugins: { name: string; source: string }[];
    };
    expect(marketplace.plugins).toContainEqual(expect.objectContaining({ name: "storyteller", source: "./packages/core" }));
  });
});
