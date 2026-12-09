import { describe, expect, it } from "vitest";
import { DEFAULT_BINDINGS } from "../src/keymap/defaults";
import { KeymapEngine, SYNTHETIC_TTL_MS } from "../src/keymap/engine";

describe("KeymapEngine", () => {
  it("contains all 23 default bindings", () => {
    expect(DEFAULT_BINDINGS).toHaveLength(23);
  });

  it("translates C-d to <delete> and pairs keydown/keyup suppression", () => {
    const engine = new KeymapEngine();
    const down = engine.handleKeyEvent(
      { type: "keydown", key: "d", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1000 },
    );

    expect(down.handled).toBe(true);
    expect(down.synthesize).toHaveLength(2);
    expect(down.synthesize[0]).toMatchObject({ type: "keydown", key: "Delete", keyCode: 46 });
    expect(down.synthesize[1]).toMatchObject({ type: "keyup", key: "Delete", keyCode: 46 });

    // Matching keyup for 'd' is suppressed even if Ctrl was released first.
    const up = engine.handleKeyEvent(
      { type: "keyup", key: "d", ctrlKey: false },
      { isBypassed: false, activeContextId: 1, now: 1020 },
    );
    expect(up).toEqual({ handled: true, synthesize: [] });

    // Subsequent unbound keyup is not suppressed.
    const nextUp = engine.handleKeyEvent(
      { type: "keyup", key: "d", ctrlKey: false },
      { isBypassed: false, activeContextId: 1, now: 1030 },
    );
    expect(nextUp).toEqual({ handled: false, synthesize: [] });
  });

  it("suppresses synthetic M-C-f -> C-f so it does not re-trigger forward-char", () => {
    const engine = new KeymapEngine();
    const res = engine.handleKeyEvent(
      { type: "keydown", key: "f", ctrlKey: true, altKey: true },
      { isBypassed: false, activeContextId: 1, now: 1000 },
    );

    expect(res.handled).toBe(true);
    expect(res.synthesize.map((e) => `${e.type}:${e.key}:${e.ctrlKey}`)).toEqual([
      "keydown:f:true",
      "keyup:f:true",
    ]);

    // Re-injected synthetic C-f keydown & keyup pass through unhandled.
    const synthDown = engine.handleKeyEvent(
      { type: "keydown", key: "f", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1005 },
    );
    expect(synthDown).toEqual({ handled: false, synthesize: [] });

    const synthUp = engine.handleKeyEvent(
      { type: "keyup", key: "f", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1010 },
    );
    expect(synthUp).toEqual({ handled: false, synthesize: [] });

    // A real user C-f afterwards translates normally to <right>.
    const realCf = engine.handleKeyEvent(
      { type: "keydown", key: "f", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1020 },
    );
    expect(realCf.handled).toBe(true);
    expect(realCf.synthesize[0]).toMatchObject({ type: "keydown", key: "ArrowRight" });
  });

  it("suppresses synthetic M-S-. -> C-a <right> so C-a does not re-trigger move-beginning-of-line", () => {
    const engine = new KeymapEngine();
    const res = engine.handleKeyEvent(
      { type: "keydown", key: ">", altKey: true, shiftKey: true },
      { isBypassed: false, activeContextId: 1, now: 2000 },
    );

    expect(res.handled).toBe(true);
    expect(res.synthesize).toHaveLength(4);

    // Re-injected C-a keydown/keyup and ArrowRight keydown/keyup pass through unhandled.
    expect(
      engine.handleKeyEvent(
        { type: "keydown", key: "a", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 2010 },
      ),
    ).toEqual({ handled: false, synthesize: [] });
    expect(
      engine.handleKeyEvent(
        { type: "keyup", key: "a", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 2012 },
      ),
    ).toEqual({ handled: false, synthesize: [] });
    expect(
      engine.handleKeyEvent(
        { type: "keydown", key: "ArrowRight" },
        { isBypassed: false, activeContextId: 1, now: 2015 },
      ),
    ).toEqual({ handled: false, synthesize: [] });
    expect(
      engine.handleKeyEvent(
        { type: "keyup", key: "ArrowRight" },
        { isBypassed: false, activeContextId: 1, now: 2018 },
      ),
    ).toEqual({ handled: false, synthesize: [] });
  });

  it("expires stale synthetic suppression entries after TTL", () => {
    const engine = new KeymapEngine();
    engine.handleKeyEvent(
      { type: "keydown", key: "f", ctrlKey: true, altKey: true },
      { isBypassed: false, activeContextId: 1, now: 1000 },
    );

    const afterTtl = engine.handleKeyEvent(
      { type: "keydown", key: "f", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1000 + SYNTHETIC_TTL_MS },
    );
    expect(afterTtl.handled).toBe(true);
    expect(afterTtl.synthesize[0]).toMatchObject({ key: "ArrowRight" });
  });

  it("respects contextID === 0 by skipping text edits while allowing browser shortcuts", () => {
    const engine = new KeymapEngine();

    // Text-editing binding (C-d) is skipped when activeContextId === 0.
    expect(
      engine.handleKeyEvent(
        { type: "keydown", key: "d", ctrlKey: true },
        { isBypassed: false, activeContextId: 0, now: 1000 },
      ),
    ).toEqual({ handled: false, synthesize: [] });

    // Non-text browser shortcuts (regular-find, regular-select-all) still run.
    const findRes = engine.handleKeyEvent(
      { type: "keydown", key: "f", ctrlKey: true, altKey: true },
      { isBypassed: false, activeContextId: 0, now: 1010 },
    );
    expect(findRes.handled).toBe(true);
    expect(findRes.synthesize[0]).toMatchObject({ key: "f", ctrlKey: true });

    const selectAllRes = engine.handleKeyEvent(
      { type: "keydown", key: "a", ctrlKey: true, altKey: true },
      { isBypassed: false, activeContextId: 0, now: 1020 },
    );
    expect(selectAllRes.handled).toBe(true);
    expect(selectAllRes.synthesize[0]).toMatchObject({ key: "a", ctrlKey: true });
  });

  it("translates C-g (KeyU) to <escape> even when activeContextId === 0 and respects isBypassed", () => {
    const engine = new KeymapEngine();
    const down = engine.handleKeyEvent(
      { type: "keydown", key: "g", code: "KeyU", ctrlKey: true },
      { isBypassed: false, activeContextId: 0, now: 1000 },
    );
    expect(down.handled).toBe(true);
    expect(down.synthesize).toHaveLength(2);
    expect(down.synthesize[0]).toMatchObject({ type: "keydown", key: "Escape", code: "Escape", keyCode: 27 });
    expect(down.synthesize[1]).toMatchObject({ type: "keyup", key: "Escape", code: "Escape", keyCode: 27 });

    const up = engine.handleKeyEvent(
      { type: "keyup", key: "g", code: "KeyU", ctrlKey: false },
      { isBypassed: false, activeContextId: 0, now: 1010 },
    );
    expect(up).toEqual({ handled: true, synthesize: [] });

    const bypassed = engine.handleKeyEvent(
      { type: "keydown", key: "g", code: "KeyU", ctrlKey: true },
      { isBypassed: true, activeContextId: 0, now: 1020 },
    );
    expect(bypassed).toEqual({ handled: false, synthesize: [] });
  });

  it("passes all non-synthetic events through when isBypassed is true", () => {
    const engine = new KeymapEngine();
    expect(
      engine.handleKeyEvent(
        { type: "keydown", key: "d", ctrlKey: true },
        { isBypassed: true, activeContextId: 1, now: 1000 },
      ),
    ).toEqual({ handled: false, synthesize: [] });
  });

  it("clears consumedKeys across bypass transitions so unrelated keyups are not swallowed", () => {
    const engine = new KeymapEngine();
    const down = engine.handleKeyEvent(
      { type: "keydown", key: "d", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1000 },
    );
    expect(down.handled).toBe(true);

    // Bypass flips on before keyup.
    const bypassedUp = engine.handleKeyEvent(
      { type: "keyup", key: "d" },
      { isBypassed: true, activeContextId: 1, now: 1010 },
    );
    expect(bypassedUp).toEqual({ handled: false, synthesize: [] });

    // Bypass flips off; a subsequent unrelated keyup for 'd' must not be swallowed.
    const nextUp = engine.handleKeyEvent(
      { type: "keyup", key: "d" },
      { isBypassed: false, activeContextId: 1, now: 1020 },
    );
    expect(nextUp).toEqual({ handled: false, synthesize: [] });
  });

  it("triggers C-S-x prefix-popup even when activeContextId === 0 and respects isBypassed", () => {
    const engine = new KeymapEngine();
    const res = engine.handleKeyEvent(
      { type: "keydown", key: "X", ctrlKey: true, shiftKey: true },
      { isBypassed: false, activeContextId: 0, now: 1000 },
    );
    expect(res).toEqual({ handled: true, synthesize: [], action: "prefix-popup" });

    const up = engine.handleKeyEvent(
      { type: "keyup", key: "x", ctrlKey: true, shiftKey: true },
      { isBypassed: false, activeContextId: 0, now: 1010 },
    );
    expect(up).toEqual({ handled: true, synthesize: [] });

    const bypassed = engine.handleKeyEvent(
      { type: "keydown", key: "X", ctrlKey: true, shiftKey: true },
      { isBypassed: true, activeContextId: 1, now: 1020 },
    );
    expect(bypassed).toEqual({ handled: false, synthesize: [] });
  });

  it("handles real ChromeOS us(dvorak-alt-intl) double-Dvorak Ctrl events via physical code", () => {
    const engine = new KeymapEngine();

    // C-f arrives as { key: "u", code: "KeyY", ctrlKey: true } -> <right>
    const cf = engine.handleKeyEvent(
      { type: "keydown", key: "u", code: "KeyY", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1000 },
    );
    expect(cf.handled).toBe(true);
    expect(cf.synthesize[0]).toMatchObject({ type: "keydown", key: "ArrowRight", code: "ArrowRight" });
    // Keyup pairs by physical code even if Ctrl is released and key changes to "f".
    expect(
      engine.handleKeyEvent(
        { type: "keyup", key: "f", code: "KeyY", ctrlKey: false },
        { isBypassed: false, activeContextId: 1, now: 1010 },
      ),
    ).toEqual({ handled: true, synthesize: [] });

    // C-v arrives as { key: "k", code: "Period", ctrlKey: true } -> must NOT match C-k.
    const cv = engine.handleKeyEvent(
      { type: "keydown", key: "k", code: "Period", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1020 },
    );
    expect(cv).toEqual({ handled: false, synthesize: [] });

    // C-y arrives as { key: "f", code: "KeyT", ctrlKey: true } -> synthesizes C-v with code: "Period".
    const cy = engine.handleKeyEvent(
      { type: "keydown", key: "f", code: "KeyT", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1030 },
    );
    expect(cy.handled).toBe(true);
    expect(cy.synthesize[0]).toMatchObject({
      type: "keydown",
      key: "v",
      code: "Period",
      ctrlKey: true,
    });

    // C-S-x arrives as { key: "Q", code: "KeyB", ctrlKey: true, shiftKey: true } -> prefix-popup.
    const csx = engine.handleKeyEvent(
      { type: "keydown", key: "Q", code: "KeyB", ctrlKey: true, shiftKey: true },
      { isBypassed: false, activeContextId: 0, now: 1040 },
    );
    expect(csx).toEqual({ handled: true, synthesize: [], action: "prefix-popup" });

    // C-k (code: "KeyV") synthesizes S-<end> C-x with code: "KeyB" for C-x.
    const ck = engine.handleKeyEvent(
      { type: "keydown", key: "t", code: "KeyV", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 1050 },
    );
    expect(ck.handled).toBe(true);
    expect(ck.synthesize).toHaveLength(4);
    expect(ck.synthesize[0]).toMatchObject({ type: "keydown", key: "End", code: "End", shiftKey: true });
    expect(ck.synthesize[2]).toMatchObject({ type: "keydown", key: "x", code: "KeyB", ctrlKey: true });
  });

  it("suppresses re-injected synthetic events by code even when ChromeOS mutates key", () => {
    const engine = new KeymapEngine();

    // C-a -> <home> (code: "Home")
    const ca = engine.handleKeyEvent(
      { type: "keydown", key: "a", code: "KeyA", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 2000 },
    );
    expect(ca.handled).toBe(true);
    // Re-injected Home arrives with key: "\x00" / "^@" and code: "Home"
    expect(
      engine.handleKeyEvent(
        { type: "keydown", key: "\x00", code: "Home" },
        { isBypassed: false, activeContextId: 1, now: 2005 },
      ),
    ).toEqual({ handled: false, synthesize: [] });
    expect(
      engine.handleKeyEvent(
        { type: "keyup", key: "\x00", code: "Home" },
        { isBypassed: false, activeContextId: 1, now: 2006 },
      ),
    ).toEqual({ handled: false, synthesize: [] });

    // M-f -> C-<right> (code: "ArrowRight")
    const mf = engine.handleKeyEvent(
      { type: "keydown", key: "f", code: "KeyY", altKey: true },
      { isBypassed: false, activeContextId: 1, now: 2010 },
    );
    expect(mf.handled).toBe(true);
    expect(
      engine.handleKeyEvent(
        { type: "keydown", key: "Right", code: "ArrowRight", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 2015 },
      ),
    ).toEqual({ handled: false, synthesize: [] });
    expect(
      engine.handleKeyEvent(
        { type: "keyup", key: "Right", code: "ArrowRight", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 2016 },
      ),
    ).toEqual({ handled: false, synthesize: [] });

    // C-w (code: "Comma") -> C-x (code: "KeyB")
    const cw = engine.handleKeyEvent(
      { type: "keydown", key: "w", code: "Comma", ctrlKey: true },
      { isBypassed: false, activeContextId: 1, now: 2020 },
    );
    expect(cw.handled).toBe(true);
    expect(
      engine.handleKeyEvent(
        { type: "keydown", key: "q", code: "KeyB", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 2025 },
      ),
    ).toEqual({ handled: false, synthesize: [] });
    expect(
      engine.handleKeyEvent(
        { type: "keyup", key: "q", code: "KeyB", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 2026 },
      ),
    ).toEqual({ handled: false, synthesize: [] });
  });
});
