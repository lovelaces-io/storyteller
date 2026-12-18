import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectPackageManager, initializeProject, readSnippet } from "../src/cli";

let projectRoot: string;

/** A throwaway TypeScript project with a minimal package.json, or a JavaScript one without a tsconfig */
function createProject(manifest: Record<string, unknown> = { name: "demo-app" }, language: "typescript" | "javascript" = "typescript") {
  const root = mkdtempSync(join(tmpdir(), "storyteller-init-"));
  writeFileSync(join(root, "package.json"), JSON.stringify(manifest, null, 2));
  if (language === "typescript") writeFileSync(join(root, "tsconfig.json"), "{}");
  return root;
}

/** Run init without touching the network */
function init(root: string) {
  return initializeProject(root, { install: false });
}

beforeEach(() => {
  projectRoot = createProject();
});

afterEach(() => {
  rmSync(projectRoot, { recursive: true, force: true });
});

describe("storyteller init", () => {
  it("takes a bare project to a working setup in one run", () => {
    const result = init(projectRoot);

    expect(existsSync(join(projectRoot, "storyteller.ts"))).toBe(true);
    expect(existsSync(join(projectRoot, "AGENTS.md"))).toBe(true);
    expect(result.changed.length).toBeGreaterThan(0);
  });

  it("writes a starter that exports a teller named for the project", () => {
    const starter = readFileSync(join(projectRoot, "package.json"), "utf8");
    expect(starter).toContain("demo-app");

    init(projectRoot);

    const written = readFileSync(join(projectRoot, "storyteller.ts"), "utf8");
    expect(written).toContain('export const teller = storyteller({ who: "demo-app" });');
    expect(written).toContain('import { storyteller } from "@lovelaces-io/storyteller";');
    expect(written).not.toContain("Storyteller(");
  });

  it("writes JavaScript into a JavaScript project, as a module when the project is one", () => {
    const modular = createProject({ name: "demo-app", type: "module" }, "javascript");
    try {
      initializeProject(modular, { install: false });
      expect(existsSync(join(modular, "storyteller.ts"))).toBe(false);
      const written = readFileSync(join(modular, "storyteller.js"), "utf8");
      expect(written).toContain('import { storyteller } from "@lovelaces-io/storyteller";');
      expect(written).toContain("export const teller");
    } finally {
      rmSync(modular, { recursive: true, force: true });
    }
  });

  it("writes CommonJS into a JavaScript project that isn't a module", () => {
    const common = createProject({ name: "demo-app" }, "javascript");
    try {
      initializeProject(common, { install: false });
      const written = readFileSync(join(common, "storyteller.js"), "utf8");
      expect(written).toContain('const { storyteller } = require("@lovelaces-io/storyteller");');
      expect(written).toContain("module.exports = { teller };");
    } finally {
      rmSync(common, { recursive: true, force: true });
    }
  });

  it("treats a project with typescript installed as TypeScript, even without a tsconfig", () => {
    const typed = createProject({ name: "demo-app", devDependencies: { typescript: "^5.6.0" } }, "javascript");
    try {
      initializeProject(typed, { install: false });
      expect(existsSync(join(typed, "storyteller.ts"))).toBe(true);
    } finally {
      rmSync(typed, { recursive: true, force: true });
    }
  });

  it("leaves a starter alone whichever language it was written in", () => {
    writeFileSync(join(projectRoot, "storyteller.js"), "// mine\n");
    const result = init(projectRoot);
    expect(existsSync(join(projectRoot, "storyteller.ts"))).toBe(false);
    expect(result.skipped.some((entry) => entry.includes("storyteller.js"))).toBe(true);
  });

  it("ends with a command that tells a first story, named for the project", () => {
    const result = init(projectRoot);
    expect(result.tryIt).toContain("node -e");
    expect(result.tryIt).toContain('who: "demo-app"');
    expect(result.tryIt).toContain(".story(");
  });

  it("strips the scope from a scoped package name", () => {
    const scoped = createProject({ name: "@acme/billing" });
    try {
      initializeProject(scoped, { install: false });
      const written = readFileSync(join(scoped, "storyteller.ts"), "utf8");
      expect(written).toContain('who: "billing"');
    } finally {
      rmSync(scoped, { recursive: true, force: true });
    }
  });

  it("writes into src/ when the project has one", () => {
    mkdirSync(join(projectRoot, "src"));
    init(projectRoot);

    expect(existsSync(join(projectRoot, "src", "storyteller.ts"))).toBe(true);
    expect(existsSync(join(projectRoot, "storyteller.ts"))).toBe(false);
  });

  it("refuses to run outside a Node project", () => {
    const empty = mkdtempSync(join(tmpdir(), "storyteller-empty-"));
    try {
      expect(() => initializeProject(empty, { install: false })).toThrow(/package\.json/);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});

describe("running init twice", () => {
  it("changes nothing the second time", () => {
    init(projectRoot);
    const afterFirst = readFileSync(join(projectRoot, "AGENTS.md"), "utf8");

    const second = init(projectRoot);
    const afterSecond = readFileSync(join(projectRoot, "AGENTS.md"), "utf8");

    expect(afterSecond).toBe(afterFirst);
    expect(second.changed).toEqual([]);
    expect(second.skipped.length).toBeGreaterThan(0);
  });

  it("does not duplicate the guidance block", () => {
    init(projectRoot);
    init(projectRoot);
    init(projectRoot);

    const contents = readFileSync(join(projectRoot, "AGENTS.md"), "utf8");
    const occurrences = contents.split("<!-- storyteller:begin -->").length - 1;
    expect(occurrences).toBe(1);
  });

  it("never overwrites an edited starter", () => {
    init(projectRoot);
    const starterPath = join(projectRoot, "storyteller.ts");
    writeFileSync(starterPath, "// my own version\n");

    init(projectRoot);

    expect(readFileSync(starterPath, "utf8")).toBe("// my own version\n");
  });
});

describe("existing guidance files", () => {
  it("appends to an existing AGENTS.md without losing its content", () => {
    writeFileSync(
      join(projectRoot, "AGENTS.md"),
      "# My Guide\n\nSomething important I wrote.\n"
    );

    init(projectRoot);

    const contents = readFileSync(join(projectRoot, "AGENTS.md"), "utf8");
    expect(contents).toContain("Something important I wrote.");
    expect(contents).toContain("<!-- storyteller:begin -->");
  });

  it("uses CLAUDE.md when that is the file the project has", () => {
    writeFileSync(join(projectRoot, "CLAUDE.md"), "# Claude Guide\n");

    init(projectRoot);

    expect(readFileSync(join(projectRoot, "CLAUDE.md"), "utf8")).toContain(
      "<!-- storyteller:begin -->"
    );
    expect(existsSync(join(projectRoot, "AGENTS.md"))).toBe(false);
  });

  it("refreshes a stale block in place rather than adding another", () => {
    writeFileSync(
      join(projectRoot, "AGENTS.md"),
      "# Guide\n\nBefore.\n\n<!-- storyteller:begin -->\nold guidance\n<!-- storyteller:end -->\n\nAfter.\n"
    );

    const result = init(projectRoot);
    const contents = readFileSync(join(projectRoot, "AGENTS.md"), "utf8");

    expect(contents).toContain("Before.");
    expect(contents).toContain("After.");
    expect(contents).not.toContain("old guidance");
    expect(contents.split("<!-- storyteller:begin -->").length - 1).toBe(1);
    expect(result.changed.some((entry) => entry.includes("refreshed"))).toBe(true);
  });

  it("leaves an unterminated block for a human rather than guessing", () => {
    const damaged = "# Guide\n\n<!-- storyteller:begin -->\nhalf written\n";
    writeFileSync(join(projectRoot, "AGENTS.md"), damaged);

    const result = init(projectRoot);

    expect(readFileSync(join(projectRoot, "AGENTS.md"), "utf8")).toBe(damaged);
    expect(result.notes.some((note) => note.includes("unterminated"))).toBe(true);
  });
});

describe("package manager detection", () => {
  it("defaults to npm", () => {
    expect(detectPackageManager(projectRoot).name).toBe("npm");
  });

  it.each([
    ["pnpm-lock.yaml", "pnpm"],
    ["yarn.lock", "yarn"],
    ["bun.lockb", "bun"],
    ["package-lock.json", "npm"],
  ])("detects %s as %s", (lockfile, expected) => {
    writeFileSync(join(projectRoot, lockfile), "");
    expect(detectPackageManager(projectRoot).name).toBe(expected);
  });
});

describe("the guidance snippet", () => {
  it("is found on disk", () => {
    expect(readSnippet().length).toBeGreaterThan(0);
  });

  it("teaches the 1.0 API and nothing from 0.x", () => {
    const snippet = readSnippet();

    expect(snippet).toContain("teller.story(");
    expect(snippet).toContain('story("');
    for (const old of [".report(", ".finish(", ".tell(", ".oops(", ".warn(", ".note(", "useStoryteller", "new Storyteller"]) {
      expect(snippet).not.toContain(old);
    }
  });

  it("stays inside the line budget", () => {
    expect(readSnippet().trim().split("\n").length).toBeLessThanOrEqual(40);
  });
});
