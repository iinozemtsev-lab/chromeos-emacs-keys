import { describe, expect, it } from "vitest";
import {
  DEFAULT_BYPASS_URL_PATTERNS,
  DEFAULT_STORAGE_CONFIG,
  matchBypassUrl,
  normalizeStorageConfig,
  parseBypassUrlPatterns,
} from "../src/shared/storage";

describe("parseBypassUrlPatterns and matchBypassUrl", () => {
  it("matches default sample URLs and rejects non-matching URLs", () => {
    const { patterns, errors } = parseBypassUrlPatterns(
      DEFAULT_BYPASS_URL_PATTERNS,
    );
    expect(errors).toEqual([]);
    expect(patterns).toHaveLength(2);

    const vscodeMatch = matchBypassUrl("https://vscode.dev/github/foo", patterns);
    expect(vscodeMatch).not.toBeNull();
    expect(vscodeMatch?.lineNumber).toBe(2);
    expect(vscodeMatch?.raw).toBe("vscode\\.dev");

    const codespacesMatch = matchBypassUrl(
      "https://my-space-42.github.dev/",
      patterns,
    );
    expect(codespacesMatch).not.toBeNull();
    expect(codespacesMatch?.lineNumber).toBe(4);
    expect(codespacesMatch?.raw).toBe("[a-z0-9-]+\\.github\\.dev");

    expect(matchBypassUrl("https://example.com", patterns)).toBeNull();
    expect(matchBypassUrl("", patterns)).toBeNull();
  });

  it("ignores blank lines and leading-whitespace # comments", () => {
    const raw = [
      "",
      "   ",
      "# top comment",
      "   # indented comment",
      "\t# tab comment",
      "  example\\.org  ",
      "",
    ].join("\n");

    const { patterns, errors } = parseBypassUrlPatterns(raw);
    expect(errors).toEqual([]);
    expect(patterns).toHaveLength(1);
    expect(patterns[0].lineNumber).toBe(6);
    expect(patterns[0].raw).toBe("example\\.org");
    expect(matchBypassUrl("https://EXAMPLE.org/docs", patterns)?.lineNumber).toBe(
      6,
    );
  });

  it("performs case-insensitive substring inclusion matching", () => {
    const { patterns, errors } = parseBypassUrlPatterns("43132");
    expect(errors).toEqual([]);
    const match = matchBypassUrl("http://localhost:43132/terminal", patterns);
    expect(match).not.toBeNull();
    expect(match?.lineNumber).toBe(1);
    expect(match?.raw).toBe("43132");
  });

  it("reports per-line invalid regex errors with 1-based line numbers while valid lines still parse", () => {
    const raw = [
      "# header",
      "vscode\\.dev",
      "[unclosed",
      "   (",
      "github\\.dev",
    ].join("\r\n");

    const { patterns, errors } = parseBypassUrlPatterns(raw);
    expect(patterns).toHaveLength(2);
    expect(patterns.map((p) => p.lineNumber)).toEqual([2, 5]);
    expect(patterns.map((p) => p.raw)).toEqual(["vscode\\.dev", "github\\.dev"]);

    expect(errors).toHaveLength(2);
    expect(errors[0].lineNumber).toBe(3);
    expect(errors[0].raw).toBe("[unclosed");
    expect(errors[0].error).toBeTruthy();
    expect(errors[1].lineNumber).toBe(4);
    expect(errors[1].raw).toBe("(");
    expect(errors[1].error).toBeTruthy();

    expect(matchBypassUrl("https://vscode.dev/", patterns)?.lineNumber).toBe(2);
    expect(matchBypassUrl("https://github.dev/", patterns)?.lineNumber).toBe(5);
  });
});

describe("normalizeStorageConfig", () => {
  it("falls back to defaults for missing or invalid fields", () => {
    expect(normalizeStorageConfig(undefined)).toEqual(DEFAULT_STORAGE_CONFIG);
    expect(normalizeStorageConfig(null)).toEqual(DEFAULT_STORAGE_CONFIG);
    expect(normalizeStorageConfig({ bypassNonBrowser: false })).toEqual({
      bypassUrlPatterns: DEFAULT_BYPASS_URL_PATTERNS,
      bypassNonBrowser: false,
    });
    expect(
      normalizeStorageConfig({
        bypassUrlPatterns: "localhost:3000",
        bypassNonBrowser: "yes",
      }),
    ).toEqual({
      bypassUrlPatterns: "localhost:3000",
      bypassNonBrowser: true,
    });
  });
});
