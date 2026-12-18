/**
 * Read an environment variable, tolerating runtimes that have no environment at all.
 *
 * @param name - Variable name
 * @returns The trimmed value, or undefined when unset or unavailable
 */
export function readEnvironmentValue(name: string): string | undefined {
  try {
    const runtime = globalThis as {
      process?: { env?: Record<string, string | undefined> };
    };
    const value = runtime.process?.env?.[name];
    return typeof value === "string" && value.length ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}
