import { describe, expect, it } from "vitest";
import { resolveNonBrowserBypass } from "../src/background/bypass";

describe("resolveNonBrowserBypass", () => {
  it("preserves current isBypassed state while popup is open", () => {
    expect(resolveNonBrowserBypass(false, true, true)).toBe(false);
    expect(resolveNonBrowserBypass(true, true, false)).toBe(true);
  });

  it("honors bypassNonBrowser when popup is closed", () => {
    expect(resolveNonBrowserBypass(false, false, true)).toBe(true);
    expect(resolveNonBrowserBypass(true, false, false)).toBe(false);
  });
});
