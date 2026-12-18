#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { runCommand } from "./command";

/** Everything piped in, as text */
async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

// Color only for a person at a terminal, and never when they've asked for none
const colors = process.stdout.isTTY === true && process.env["NO_COLOR"] === undefined;

runCommand(process.argv.slice(2), {
  readFile: (path) => readFile(path, "utf8"),
  readStdin,
  stdinIsTerminal: process.stdin.isTTY === true,
  stdoutIsTerminal: process.stdout.isTTY === true,
  colors,
  write: (text) => void process.stdout.write(text),
  writeError: (text) => void process.stderr.write(text),
}).then(
  (code) => {
    process.exitCode = code;
  },
  (failure: unknown) => {
    process.stderr.write(`storyreader: ${failure instanceof Error ? failure.message : String(failure)}\n`);
    process.exitCode = 2;
  }
);
