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

  it("does not intercept C-S-x so Chrome _execute_action handles it globally", () => {
    const engine = new KeymapEngine();
    for (const activeContextId of [0, 1]) {
      const res = engine.handleKeyEvent(
        { type: "keydown", key: "X", ctrlKey: true, shiftKey: true },
        { isBypassed: false, activeContextId, now: 1000 },
      );
      expect(res).toEqual({ handled: false, synthesize: [] });

      const up = engine.handleKeyEvent(
        { type: "keyup", key: "x", ctrlKey: true, shiftKey: true },
        { isBypassed: false, activeContextId, now: 1010 },
      );
      expect(up).toEqual({ handled: false, synthesize: [] });
    }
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

    // C-S-x arrives as { key: "Q", code: "KeyB", ctrlKey: true, shiftKey: true } -> passed through for Chrome _execute_action.
    const csx = engine.handleKeyEvent(
      { type: "keydown", key: "Q", code: "KeyB", ctrlKey: true, shiftKey: true },
      { isBypassed: false, activeContextId: 0, now: 1040 },
    );
    expect(csx).toEqual({ handled: false, synthesize: [] });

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

  describe("Mark Mode (C-Space)", () => {
    it("activates mark mode on C-Space when activeContextId !== 0 and suppresses matching keyup", () => {
      const engine = new KeymapEngine();
      expect(engine.isMarkActive()).toBe(false);

      // Ignored when activeContextId === 0.
      expect(
        engine.handleKeyEvent(
          { type: "keydown", key: " ", code: "Space", ctrlKey: true },
          { isBypassed: false, activeContextId: 0, now: 1000 },
        ),
      ).toEqual({ handled: false, synthesize: [] });
      expect(engine.isMarkActive()).toBe(false);

      // Activates when activeContextId !== 0.
      const setMark = engine.handleKeyEvent(
        { type: "keydown", key: " ", code: "Space", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 1010 },
      );
      expect(setMark).toEqual({ handled: true, synthesize: [] });
      expect(engine.isMarkActive()).toBe(true);

      // Matching keyup is suppressed and does not clear markActive.
      expect(
        engine.handleKeyEvent(
          { type: "keyup", key: " ", code: "Space", ctrlKey: false },
          { isBypassed: false, activeContextId: 1, now: 1020 },
        ),
      ).toEqual({ handled: true, synthesize: [] });
      expect(engine.isMarkActive()).toBe(true);
    });

    it("does not clear markActive on modifier-only keydowns", () => {
      const engine = new KeymapEngine();
      engine.handleKeyEvent(
        { type: "keydown", key: " ", code: "Space", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 1000 },
      );
      expect(engine.isMarkActive()).toBe(true);

      const modifiers = [
        { key: "Control", code: "ControlLeft", ctrlKey: true },
        { key: "Ctrl", code: "ControlRight", ctrlKey: true },
        { key: "Alt", code: "AltLeft", altKey: true },
        { key: "Shift", code: "ShiftLeft", shiftKey: true },
        { key: "Meta", code: "MetaLeft" },
        { key: "OS" },
      ];

      for (const [i, mod] of modifiers.entries()) {
        const res = engine.handleKeyEvent(
          { type: "keydown", ...mod },
          { isBypassed: false, activeContextId: 1, now: 1010 + i },
        );
        expect(res).toEqual({ handled: false, synthesize: [] });
        expect(engine.isMarkActive()).toBe(true);
      }
    });

    it("extends selection with shifted chords for all 10 navigation bindings and keeps markActive", () => {
      const engine = new KeymapEngine();
      engine.handleKeyEvent(
        { type: "keydown", key: " ", code: "Space", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 1000 },
      );

      const cases = [
        {
          in: { key: "f", code: "KeyY", ctrlKey: true },
          out: { key: "ArrowRight", code: "ArrowRight", ctrlKey: false, shiftKey: true },
        },
        {
          in: { key: "b", code: "KeyN", ctrlKey: true },
          out: { key: "ArrowLeft", code: "ArrowLeft", ctrlKey: false, shiftKey: true },
        },
        {
          in: { key: "f", code: "KeyY", altKey: true },
          out: { key: "ArrowRight", code: "ArrowRight", ctrlKey: true, shiftKey: true },
        },
        {
          in: { key: "b", code: "KeyN", altKey: true },
          out: { key: "ArrowLeft", code: "ArrowLeft", ctrlKey: true, shiftKey: true },
        },
        {
          in: { key: "a", code: "KeyA", ctrlKey: true },
          out: { key: "Home", code: "Home", ctrlKey: false, shiftKey: true },
        },
        {
          in: { key: "e", code: "KeyD", ctrlKey: true },
          out: { key: "End", code: "End", ctrlKey: false, shiftKey: true },
        },
        {
          in: { key: "p", code: "KeyR", ctrlKey: true },
          out: { key: "ArrowUp", code: "ArrowUp", ctrlKey: false, shiftKey: true },
        },
        {
          in: { key: "n", code: "KeyL", ctrlKey: true },
          out: { key: "ArrowDown", code: "ArrowDown", ctrlKey: false, shiftKey: true },
        },
        {
          in: { key: "<", code: "KeyW", altKey: true, shiftKey: true },
          out: { key: "Home", code: "Home", ctrlKey: true, shiftKey: true },
        },
        {
          in: { key: ">", code: "KeyE", altKey: true, shiftKey: true },
          out: { key: "End", code: "End", ctrlKey: true, shiftKey: true },
        },
      ];

      for (const [i, c] of cases.entries()) {
        const res = engine.handleKeyEvent(
          { type: "keydown", ...c.in },
          { isBypassed: false, activeContextId: 1, now: 1100 + i * 20 },
        );
        expect(res.handled).toBe(true);
        expect(res.synthesize[0]).toMatchObject({ type: "keydown", ...c.out });
        expect(res.synthesize[1]).toMatchObject({ type: "keyup", ...c.out });
        expect(engine.isMarkActive()).toBe(true);

        // Re-injected synthetic keydown passes through without clearing markActive.
        expect(
          engine.handleKeyEvent(
            {
              type: "keydown",
              key: c.out.key,
              code: c.out.code,
              ctrlKey: c.out.ctrlKey,
              shiftKey: c.out.shiftKey,
            },
            { isBypassed: false, activeContextId: 1, now: 1105 + i * 20 },
          ),
        ).toEqual({ handled: false, synthesize: [] });
        expect(engine.isMarkActive()).toBe(true);
      }
    });

    it("clears markActive after region/edit bindings (C-w, M-w, C-d, etc.)", () => {
      const editEvents = [
        { key: "w", code: "Comma", ctrlKey: true, expectedKey: "x" },
        { key: "w", code: "Comma", altKey: true, expectedKey: "c" },
        { key: "d", code: "KeyH", ctrlKey: true, expectedKey: "Delete" },
        { key: "y", code: "KeyT", ctrlKey: true, expectedKey: "v" },
      ];

      for (const ev of editEvents) {
        const engine = new KeymapEngine();
        engine.handleKeyEvent(
          { type: "keydown", key: " ", code: "Space", ctrlKey: true },
          { isBypassed: false, activeContextId: 1, now: 1000 },
        );
        expect(engine.isMarkActive()).toBe(true);

        const res = engine.handleKeyEvent(
          { type: "keydown", key: ev.key, code: ev.code, ctrlKey: ev.ctrlKey, altKey: ev.altKey },
          { isBypassed: false, activeContextId: 1, now: 1010 },
        );
        expect(res.handled).toBe(true);
        expect(res.synthesize[0]).toMatchObject({ key: ev.expectedKey });
        expect(engine.isMarkActive()).toBe(false);
      }
    });

    it("cancels mark mode on C-g by emitting <right> instead of <escape>", () => {
      const engine = new KeymapEngine();

      // Without markActive, C-g emits <escape>.
      const noMark = engine.handleKeyEvent(
        { type: "keydown", key: "g", code: "KeyU", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 1000 },
      );
      expect(noMark.handled).toBe(true);
      expect(noMark.synthesize[0]).toMatchObject({ key: "Escape", code: "Escape" });

      // With markActive, C-g clears markActive and emits <right>.
      engine.handleKeyEvent(
        { type: "keydown", key: " ", code: "Space", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 1010 },
      );
      expect(engine.isMarkActive()).toBe(true);

      const withMark = engine.handleKeyEvent(
        { type: "keydown", key: "g", code: "KeyU", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 1020 },
      );
      expect(withMark.handled).toBe(true);
      expect(withMark.synthesize[0]).toMatchObject({
        type: "keydown",
        key: "ArrowRight",
        code: "ArrowRight",
        shiftKey: false,
      });
      expect(engine.isMarkActive()).toBe(false);
    });

    it("clears markActive on regular printable or raw arrow keydown", () => {
      for (const raw of [
        { key: "a", code: "KeyA" },
        { key: "ArrowLeft", code: "ArrowLeft" },
      ]) {
        const engine = new KeymapEngine();
        engine.handleKeyEvent(
          { type: "keydown", key: " ", code: "Space", ctrlKey: true },
          { isBypassed: false, activeContextId: 1, now: 1000 },
        );
        expect(engine.isMarkActive()).toBe(true);

        const res = engine.handleKeyEvent(
          { type: "keydown", ...raw },
          { isBypassed: false, activeContextId: 1, now: 1010 },
        );
        expect(res).toEqual({ handled: false, synthesize: [] });
        expect(engine.isMarkActive()).toBe(false);
      }
    });

    it("clears markActive on clearMark() and when isBypassed is true", () => {
      const engine = new KeymapEngine();
      engine.handleKeyEvent(
        { type: "keydown", key: " ", code: "Space", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 1000 },
      );
      expect(engine.isMarkActive()).toBe(true);
      engine.clearMark();
      expect(engine.isMarkActive()).toBe(false);

      engine.handleKeyEvent(
        { type: "keydown", key: " ", code: "Space", ctrlKey: true },
        { isBypassed: false, activeContextId: 1, now: 1010 },
      );
      expect(engine.isMarkActive()).toBe(true);

      const bypassed = engine.handleKeyEvent(
        { type: "keydown", key: "f", code: "KeyY", ctrlKey: true },
        { isBypassed: true, activeContextId: 1, now: 1020 },
      );
      expect(bypassed).toEqual({ handled: false, synthesize: [] });
      expect(engine.isMarkActive()).toBe(false);
    });
  });
});
