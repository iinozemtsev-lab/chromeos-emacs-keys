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
});
