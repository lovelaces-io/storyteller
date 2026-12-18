#!/usr/bin/env node
import { findOldCalls, formatOldCalls, UPGRADE_GUIDE } from "./upgrade";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Wraps the guidance block so it can be recognized and refreshed rather than duplicated */
const SECTION_START = "<!-- storyteller:begin -->";
const SECTION_END = "<!-- storyteller:end -->";

const PACKAGE_NAME = "@lovelaces-io/storyteller";

/** Files an agent reads for project guidance, in the order we prefer to write to */
const GUIDANCE_FILES = ["AGENTS.md", "CLAUDE.md"];

type PackageManager = {
  name: string;
  lockfile: string;
  install: string[];
};

/** Lockfile to package manager, most specific first */
const PACKAGE_MANAGERS: PackageManager[] = [
  { name: "pnpm", lockfile: "pnpm-lock.yaml", install: ["add"] },
  { name: "yarn", lockfile: "yarn.lock", install: ["add"] },
  { name: "bun", lockfile: "bun.lockb", install: ["add"] },
  { name: "npm", lockfile: "package-lock.json", install: ["install"] },
];

type InitResult = {
  changed: string[];
  skipped: string[];
  notes: string[];
  /** A command that tells a first story, to run once the package is installed */
  tryIt: string;
};

/**
 * Set a project up to use Storyteller: install it, write a configured instance,
 * and teach the project's agents how to narrate their work.
 *
 * Safe to run twice — existing files are appended to or left alone, never rewritten.
 *
 * @param projectRoot - Directory to set up
 * @param options - `install: false` to skip the dependency install
 * @returns What changed, what was already in place, and anything worth saying
 */
export function initializeProject(
  projectRoot: string,
  options: { install?: boolean } = {}
): InitResult {
  const result: InitResult = { changed: [], skipped: [], notes: [], tryIt: "" };

  const packageJsonPath = join(projectRoot, "package.json");
  if (!existsSync(packageJsonPath)) {
    throw new Error(
      "No package.json here. Run this from the root of a Node project."
    );
  }

  if (options.install !== false) {
    installDependency(projectRoot, packageJsonPath, result);
  }

  writeStarterModule(projectRoot, packageJsonPath, result);
  result.tryIt = firstStoryCommand(readProjectName(readJson(packageJsonPath)));
  writeGuidanceSection(projectRoot, result);

  return result;
}

/** Add the package unless it is already a dependency */
function installDependency(
  projectRoot: string,
  packageJsonPath: string,
  result: InitResult
) {
  const manifest = readJson(packageJsonPath);
  const dependencies = {
    ...(manifest["dependencies"] as Record<string, string> | undefined),
    ...(manifest["devDependencies"] as Record<string, string> | undefined),
  };

  if (dependencies[PACKAGE_NAME]) {
    result.skipped.push(`${PACKAGE_NAME} (already a dependency)`);
    return;
  }

  const manager = detectPackageManager(projectRoot);
  try {
    execFileSync(manager.name, [...manager.install, PACKAGE_NAME], {
      cwd: projectRoot,
      stdio: "inherit",
    });
    result.changed.push(`installed ${PACKAGE_NAME} with ${manager.name}`);
  } catch {
    // An install can fail for a dozen reasons that are not our business —
    // offline, a private registry, no auth. Say what to run and carry on.
    result.notes.push(
      `Could not install automatically. Run: ${manager.name} ${manager.install.join(" ")} ${PACKAGE_NAME}`
    );
  }
}

/** Choose a package manager from the lockfile present, defaulting to npm */
export function detectPackageManager(projectRoot: string): PackageManager {
  for (const manager of PACKAGE_MANAGERS) {
    if (existsSync(join(projectRoot, manager.lockfile))) return manager;
  }
  return PACKAGE_MANAGERS[PACKAGE_MANAGERS.length - 1]!;
}

/** The languages a starter can be written in */
type StarterLanguage = "typescript" | "module" | "commonjs";

/** Extensions a starter may already have, so one written by hand in any of them is kept */
const STARTER_EXTENSIONS = [".ts", ".mts", ".cts", ".js", ".mjs", ".cjs"];

/**
 * Pick the starter's language from the project: TypeScript when it has a
 * tsconfig or depends on typescript, then ES modules when package.json says
 * `"type": "module"`, else CommonJS.
 */
function detectStarterLanguage(projectRoot: string, manifest: Record<string, unknown>): StarterLanguage {
  const dependencies = {
    ...(manifest["dependencies"] as Record<string, string> | undefined),
    ...(manifest["devDependencies"] as Record<string, string> | undefined),
  };
  if (existsSync(join(projectRoot, "tsconfig.json")) || dependencies["typescript"]) return "typescript";
  return manifest["type"] === "module" ? "module" : "commonjs";
}

/** The starter's text: one teller, named for the project, with a first story in its comment */
function starterSource(language: StarterLanguage, projectName: string): string {
  const comment = `/**
 * The teller for this project. Import it wherever work happens:
 *
 *   await teller.story("Checkout", async (story) => {
 *     story("Charged", { what: { amount } });
 *   });
 *
 * Set STORYTELLER_LIVE=1 to watch each moment as it happens.
 */`;
  const settings = `storyteller({ who: ${JSON.stringify(projectName)} })`;
  if (language === "commonjs") {
    return `const { storyteller } = require("${PACKAGE_NAME}");\n\n${comment}\nconst teller = ${settings};\n\nmodule.exports = { teller };\n`;
  }
  return `import { storyteller } from "${PACKAGE_NAME}";\n\n${comment}\nexport const teller = ${settings};\n`;
}

/** The project's name without its scope, which reads well as a story's who */
function readProjectName(manifest: Record<string, unknown>): string {
  return typeof manifest["name"] === "string" && manifest["name"].length
    ? manifest["name"].replace(/^@[^/]+\//, "")
    : "app";
}

/** Write a teller the project can import, unless a starter is there already in any language */
function writeStarterModule(
  projectRoot: string,
  packageJsonPath: string,
  result: InitResult
) {
  const sourceDirectory = existsSync(join(projectRoot, "src")) ? "src" : ".";
  const existing = STARTER_EXTENSIONS.map((extension) => `storyteller${extension}`).find((name) =>
    existsSync(join(projectRoot, sourceDirectory, name))
  );
  if (existing) {
    result.skipped.push(`${sourceDirectory}/${existing} (already exists)`);
    return;
  }

  const manifest = readJson(packageJsonPath);
  const language = detectStarterLanguage(projectRoot, manifest);
  const fileName = language === "typescript" ? "storyteller.ts" : "storyteller.js";
  writeFileSync(join(projectRoot, sourceDirectory, fileName), starterSource(language, readProjectName(manifest)), "utf8");
  result.changed.push(`${sourceDirectory}/${fileName}`);
}

/**
 * A one-line command that tells a first story and prints it. `node -e` runs
 * CommonJS whatever the project's type, and the package ships both builds.
 */
function firstStoryCommand(projectName: string): string {
  const who = JSON.stringify(projectName);
  return `node -e 'require("${PACKAGE_NAME}").storyteller({ who: ${who} }).story("Hello from ${projectName.replace(/["'\\]/g, "")}", (story) => story("Started", { what: { step: 1 } }))'`;
}

/** Add the guidance block to the project's agent instructions, or refresh it in place */
function writeGuidanceSection(projectRoot: string, result: InitResult) {
  const snippet = readSnippet();
  const block = `${SECTION_START}\n${snippet.trim()}\n${SECTION_END}\n`;

  const existing = GUIDANCE_FILES.map((name) => join(projectRoot, name)).find(
    (path) => existsSync(path)
  );
  const targetPath = existing ?? join(projectRoot, GUIDANCE_FILES[0]!);
  const relativeName = targetPath.slice(projectRoot.length + 1);

  if (!existing) {
    writeFileSync(targetPath, `# Agent Guide\n\n${block}`, "utf8");
    result.changed.push(`${relativeName} (created)`);
    return;
  }

  const current = readFileSync(targetPath, "utf8");
  const startIndex = current.indexOf(SECTION_START);

  if (startIndex === -1) {
    writeFileSync(targetPath, `${current.trimEnd()}\n\n${block}`, "utf8");
    result.changed.push(relativeName);
    return;
  }

  const endIndex = current.indexOf(SECTION_END, startIndex);
  if (endIndex === -1) {
    // A half-written block from an interrupted run — leave it for a human
    result.notes.push(
      `${relativeName} has an unterminated ${SECTION_START} block. Fix or remove it, then re-run.`
    );
    return;
  }

  const before = current.slice(0, startIndex);
  const after = current.slice(endIndex + SECTION_END.length);
  const updated = `${before}${block.trimEnd()}${after}`;

  if (updated === current) {
    result.skipped.push(`${relativeName} (already up to date)`);
    return;
  }

  writeFileSync(targetPath, updated, "utf8");
  result.changed.push(`${relativeName} (guidance refreshed)`);
}

/** Read the canonical guidance snippet that ships with the package */
export function readSnippet(): string {
  const candidates = [
    join(__dirname, "..", "snippets", "agents-section.md"),
    join(__dirname, "..", "..", "snippets", "agents-section.md"),
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) return readFileSync(candidate, "utf8");
  }

  throw new Error("Could not find the guidance snippet that ships with this package.");
}

/** Parse a JSON file, with a message that names the file when it is malformed */
function readJson(path: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch (error) {
    throw new Error(`Could not read ${path}: ${(error as Error).message}`, {
      cause: error,
    });
  }
}

/** Entry point for `npx @lovelaces-io/storyteller init` and `upgrade` */
function main(argv: string[]) {
  const command = argv[0] ?? "init";

  if (command === "--help" || command === "-h" || command === "help") {
    console.log(
      [
        "npx @lovelaces-io/storyteller init [--no-install]",
        "  (or `storyteller init` once the package is installed)",
        "",
        "  Sets this project up to use Storyteller:",
        "    - installs the package",
        "    - writes a configured storyteller",
        "    - teaches your agents to narrate their work",
        "",
        "  Safe to run more than once.",
        "",
        "npx @lovelaces-io/storyteller upgrade [folder] [--json]",
        "",
        "  Lists every old Storyteller call with what to write in 1.0.",
        "  Reads files and changes nothing. --json is for agents.",
      ].join("\n")
    );
    return;
  }

  if (command === "upgrade") {
    const folder = argv.slice(1).find((argument) => !argument.startsWith("--")) ?? process.cwd();
    const calls = findOldCalls(folder);
    console.log(argv.includes("--json") ? JSON.stringify({ guide: UPGRADE_GUIDE, calls }, null, 2) : formatOldCalls(calls));
    return;
  }

  if (command !== "init") {
    console.error(`Unknown command: ${command}\nTry: storyteller init, or storyteller upgrade`);
    process.exitCode = 1;
    return;
  }

  try {
    const result = initializeProject(process.cwd(), {
      install: !argv.includes("--no-install"),
    });

    for (const change of result.changed) console.log(`  added    ${change}`);
    for (const skip of result.skipped) console.log(`  kept     ${skip}`);
    for (const note of result.notes) console.log(`  note     ${note}`);

    console.log("\nTell a first story:");
    console.log(`  ${result.tryIt}`);
  } catch (error) {
    console.error(`storyteller init failed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}

// Only run when invoked as a command, so the functions above stay testable
if (require.main === module) {
  main(process.argv.slice(2));
}
