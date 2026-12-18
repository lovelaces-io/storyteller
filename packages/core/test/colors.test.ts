import { describe, expect, it } from "vitest";
import { shouldUseColor, type ColorEnvironment } from "../src/story/settings";

const nothingSet: ColorEnvironment = { noColor: undefined, forceColor: undefined, storytellerColor: undefined };

describe("shouldUseColor, when code doesn't say", () => {
  it("colors in a terminal and stays plain when piped, with nothing set", () => {
    expect(shouldUseColor(nothingSet, true)).toBe(true);
    expect(shouldUseColor(nothingSet, false)).toBe(false);
  });

  it("turns color off with NO_COLOR, even in a terminal", () => {
    expect(shouldUseColor({ ...nothingSet, noColor: "1" }, true)).toBe(false);
  });

  it("turns color on with FORCE_COLOR when piped, and off with FORCE_COLOR=0 in a terminal", () => {
    expect(shouldUseColor({ ...nothingSet, forceColor: "1" }, false)).toBe(true);
    expect(shouldUseColor({ ...nothingSet, forceColor: "0" }, true)).toBe(false);
  });

  it("lets NO_COLOR win over FORCE_COLOR", () => {
    expect(shouldUseColor({ ...nothingSet, noColor: "1", forceColor: "1" }, true)).toBe(false);
  });

  it("lets STORYTELLER_COLOR win over everything else, because it names this library", () => {
    expect(shouldUseColor({ noColor: "1", forceColor: "1", storytellerColor: "1" }, false)).toBe(true);
    expect(shouldUseColor({ noColor: undefined, forceColor: "1", storytellerColor: "0" }, true)).toBe(false);
    expect(shouldUseColor({ ...nothingSet, storytellerColor: "false" }, true)).toBe(false);
    expect(shouldUseColor({ ...nothingSet, storytellerColor: "true" }, false)).toBe(true);
  });
});
