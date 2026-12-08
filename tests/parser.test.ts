import { describe, expect, it } from "vitest";
import {
  matchesChord,
  parseChord,
  parseSequence,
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
        code: "KeyX",
        keyCode: 88,
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
      },
      {
        type: "keyup",
        key: "x",
        code: "KeyX",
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
});
