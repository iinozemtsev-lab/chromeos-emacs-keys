import { describe, expect, it } from "vitest";
import {
  DEFAULT_STORAGE_CONFIG,
  compileBypassRegex,
  normalizeStorageConfig,
  validateBypassRegex,
} from "../src/shared/storage";

describe("compileBypassRegex", () => {
  it("returns null for empty or whitespace-only patterns", () => {
    expect(compileBypassRegex("")).toBeNull();
    expect(compileBypassRegex("   \t\n ")).toBeNull();
  });

  it("returns null for invalid regex syntax", () => {
    expect(compileBypassRegex("[unclosed")).toBeNull();
    expect(compileBypassRegex("(")).toBeNull();
  });

  it("compiles valid patterns case-insensitively", () => {
    const re = compileBypassRegex("Google Docs|Overleaf");
    expect(re).not.toBeNull();
    expect(re?.test("My Document - google docs")).toBe(true);
    expect(re?.test("GitHub")).toBe(false);
  });
});

describe("normalizeStorageConfig", () => {
  it("falls back to defaults for missing or invalid fields", () => {
    expect(normalizeStorageConfig(undefined)).toEqual(DEFAULT_STORAGE_CONFIG);
    expect(normalizeStorageConfig(null)).toEqual(DEFAULT_STORAGE_CONFIG);
    expect(normalizeStorageConfig({ bypassNonBrowser: false })).toEqual({
      bypassTitleRegex: "",
      bypassNonBrowser: false,
    });
    expect(normalizeStorageConfig({ bypassTitleRegex: "Emacs", bypassNonBrowser: "yes" })).toEqual({
      bypassTitleRegex: "Emacs",
      bypassNonBrowser: true,
    });
  });
});

describe("validateBypassRegex", () => {
  it("treats empty and whitespace-only strings as valid and disabled", () => {
    expect(validateBypassRegex("")).toEqual({ valid: true, empty: true });
    expect(validateBypassRegex("   ")).toEqual({ valid: true, empty: true });
  });

  it("accepts valid regex patterns", () => {
    expect(validateBypassRegex("Google Docs|Overleaf")).toEqual({
      valid: true,
      empty: false,
    });
  });

  it("returns an explicit error for invalid regex patterns", () => {
    const res = validateBypassRegex("[unclosed");
    expect(res.valid).toBe(false);
    expect(res.empty).toBe(false);
    expect(res.error).toBeTruthy();
  });
});
