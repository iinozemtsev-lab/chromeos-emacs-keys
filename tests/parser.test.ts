import { describe, expect, it } from "vitest";
import {
  DVORAK_TO_PHYSICAL_CODE,
  PHYSICAL_CODE_TO_DVORAK,
  matchesChord,
  parseChord,
  parseSequence,
  resolveKeySpec,
  resolveLogicalKey,
  synthesizeSequence,
} from "../src/keymap/parser";

describe("parseChord", () => {
  it("parses order-independent modifiers", () => {
    expect(parseChord("M-C-f")).toEqual({
      ctrl: true,
      alt: true,
      shift: false,
      key: "f",
    });
    expect(parseChord("C-M-f")).toEqual({
      ctrl: true,
      alt: true,
      shift: false,
      key: "f",
    });
    expect(parseChord("S-C-<right>")).toEqual({
      ctrl: true,
      alt: false,
      shift: true,
      key: "<right>",
    });
    expect(parseChord("C-S-<right>")).toEqual({
      ctrl: true,
      alt: false,
      shift: true,
      key: "<right>",
    });
  });

  it("treats RET as an alias for <enter>", () => {
    expect(parseChord("RET")).toEqual(parseChord("<enter>"));
    expect(parseChord("RET")).toEqual({
      ctrl: false,
      alt: false,
      shift: false,
      key: "<enter>",
    });
  });

  it("parses C-<space> and C-Space case-insensitively", () => {
    const expected = {
      ctrl: true,
      alt: false,
      shift: false,
      key: "<space>",
    };
    expect(parseChord("C-<space>")).toEqual(expected);
    expect(parseChord("C-<SPACE>")).toEqual(expected);
    expect(parseChord("C-Space")).toEqual(expected);
    expect(parseChord("C-SPACE")).toEqual(expected);
  });
});

describe("parseSequence & synthesizeSequence", () => {
  it("synthesizes multi-step sequences in strict [keydown1, keyup1, keydown2, keyup2] order", () => {
    const chords = parseSequence("S-C-<right> C-x");
    const events = synthesizeSequence(chords);

    expect(events).toEqual([
      {
        type: "keydown",
        key: "ArrowRight",
        code: "ArrowRight",
        keyCode: 39,
        ctrlKey: true,
        altKey: false,
        shiftKey: true,
      },
      {
        type: "keyup",
        key: "ArrowRight",
        code: "ArrowRight",
        keyCode: 39,
        ctrlKey: true,
        altKey: false,
        shiftKey: true,
      },
      {
        type: "keydown",
        key: "x",
        code: "KeyB",
        keyCode: 88,
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
      },
      {
        type: "keyup",
        key: "x",
        code: "KeyB",
        keyCode: 88,
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
      },
    ]);
  });

  it("synthesizes all special keys with expected code and keyCode", () => {
    const tokens = [
      ["<delete>", "Delete", "Delete", 46],
      ["<backspace>", "Backspace", "Backspace", 8],
      ["<home>", "Home", "Home", 36],
      ["<end>", "End", "End", 35],
      ["<left>", "ArrowLeft", "ArrowLeft", 37],
      ["<right>", "ArrowRight", "ArrowRight", 39],
      ["<up>", "ArrowUp", "ArrowUp", 38],
      ["<down>", "ArrowDown", "ArrowDown", 40],
      ["<escape>", "Escape", "Escape", 27],
      ["<enter>", "Enter", "Enter", 13],
      ["RET", "Enter", "Enter", 13],
      ["<space>", " ", "Space", 32],
    ] as const;

    for (const [token, key, code, keyCode] of tokens) {
      const [kd, ku] = synthesizeSequence(parseSequence(token));
      expect(kd).toMatchObject({ type: "keydown", key, code, keyCode });
      expect(ku).toMatchObject({ type: "keyup", key, code, keyCode });
    }
  });
});

describe("matchesChord Dvorak Shift normalization", () => {
  it("matches M-S-, against both ',' and '<'", () => {
    const chord = parseChord("M-S-,");
    expect(matchesChord(chord, { key: ",", altKey: true, shiftKey: true })).toBe(true);
    expect(matchesChord(chord, { key: "<", altKey: true, shiftKey: true })).toBe(true);
    expect(matchesChord(chord, { key: ",", altKey: true, shiftKey: false })).toBe(false);
  });

  it("matches M-S-. against both '.' and '>'", () => {
    const chord = parseChord("M-S-.");
    expect(matchesChord(chord, { key: ".", altKey: true, shiftKey: true })).toBe(true);
    expect(matchesChord(chord, { key: ">", altKey: true, shiftKey: true })).toBe(true);
    expect(matchesChord(chord, { key: ".", altKey: true, shiftKey: false })).toBe(false);
  });

  it("matches C-<space> against Space code or space key", () => {
    const chord = parseChord("C-<space>");
    expect(matchesChord(chord, { key: " ", code: "Space", ctrlKey: true })).toBe(true);
    expect(matchesChord(chord, { key: "\x00", code: "Space", ctrlKey: true })).toBe(true);
    expect(matchesChord(chord, { key: " ", ctrlKey: true })).toBe(true);
    expect(matchesChord(chord, { key: " ", code: "Space", ctrlKey: false })).toBe(false);
  });
});

describe("Dvorak physical code mapping", () => {
  it("provides a 33-key 1-to-1 bijection between physical codes and Dvorak chars", () => {
    const entries = Object.entries(PHYSICAL_CODE_TO_DVORAK);
    expect(entries).toHaveLength(33);
    expect(Object.keys(DVORAK_TO_PHYSICAL_CODE)).toHaveLength(33);
    for (const [code, ch] of entries) {
      expect(DVORAK_TO_PHYSICAL_CODE[ch]).toBe(code);
    }
  });

  it("resolves incoming ChromeOS double-Dvorak Ctrl events by physical code", () => {
    expect(resolveLogicalKey({ key: "u", code: "KeyY" })).toBe("f");
    expect(resolveLogicalKey({ key: "k", code: "Period" })).toBe("v");
    expect(resolveLogicalKey({ key: "f", code: "KeyT" })).toBe("y");
    expect(resolveLogicalKey({ key: "Q", code: "KeyB" })).toBe("x");
    // Falls back to normalizeEventKey for special keys or missing code.
    expect(resolveLogicalKey({ key: "ArrowRight", code: "ArrowRight" })).toBe("<right>");
    expect(resolveLogicalKey({ key: "f" })).toBe("f");
  });

  it("synthesizes Dvorak physical codes for outgoing character tokens", () => {
    expect(resolveKeySpec("x")).toEqual({ key: "x", code: "KeyB", keyCode: 88 });
    expect(resolveKeySpec("v")).toEqual({ key: "v", code: "Period", keyCode: 86 });
    expect(resolveKeySpec("c")).toEqual({ key: "c", code: "KeyI", keyCode: 67 });
    expect(resolveKeySpec("z")).toEqual({ key: "z", code: "Slash", keyCode: 90 });
    expect(resolveKeySpec("f")).toEqual({ key: "f", code: "KeyY", keyCode: 70 });
    expect(resolveKeySpec("a")).toEqual({ key: "a", code: "KeyA", keyCode: 65 });
  });
});
