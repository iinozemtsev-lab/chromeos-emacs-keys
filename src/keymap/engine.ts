import { DEFAULT_BINDINGS, type KeyBinding } from "./defaults";
import {
  type KeyChord,
  type SynthesizedKeyEvent,
  matchesChord,
  normalizeEventKey,
  parseChord,
  parseSequence,
  synthesizeSequence,
} from "./parser";

export const SYNTHETIC_TTL_MS = 150;

export interface KeyEventInput {
  type: "keydown" | "keyup";
  key: string;
  code?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

export interface EngineState {
  isBypassed: boolean;
  activeContextId: number;
  now?: number;
}

export interface EngineResult {
  handled: boolean;
  synthesize: SynthesizedKeyEvent[];
  action?: "prefix-popup";
}

interface CompiledBinding {
  binding: KeyBinding;
  matchChord: KeyChord;
  translateSequence: KeyChord[];
}

interface SuppressionEntry {
  type: "keydown" | "keyup";
  code: string;
  normalizedKey: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  expiresAt: number;
}

/**
 * Pure, Chrome-API-free keymap translation engine with synthetic-event
 * suppression and keydown/keyup pairing.
 */
export class KeymapEngine {
  private readonly compiled: CompiledBinding[];
  private readonly suppressionQueue: SuppressionEntry[] = [];
  private readonly consumedKeys = new Set<string>();

  constructor(bindings: KeyBinding[] = DEFAULT_BINDINGS) {
    this.compiled = bindings.map((binding) => ({
      binding,
      matchChord: parseChord(binding.match),
      translateSequence: binding.translate ? parseSequence(binding.translate) : [],
    }));
  }

  handleKeyEvent(event: KeyEventInput, state: EngineState): EngineResult {
    const now = state.now ?? Date.now();
    this.pruneSuppressionQueue(now);

    const normalizedKey = normalizeEventKey(event.key);
    const ctrlKey = Boolean(event.ctrlKey);
    const altKey = Boolean(event.altKey);
    const shiftKey = Boolean(event.shiftKey);

    // 1. Check synthetic-event suppression queue first so re-injected events
    //    always pass through unhandled, even if ChromeOS assigns a new requestId
    //    or mutates `key` while preserving `code`.
    const idx = this.suppressionQueue.findIndex(
      (entry) =>
        entry.type === event.type &&
        entry.ctrlKey === ctrlKey &&
        entry.altKey === altKey &&
        entry.shiftKey === shiftKey &&
        (event.code
          ? entry.code === event.code
          : entry.normalizedKey === normalizedKey),
    );
    if (idx !== -1) {
      this.suppressionQueue.splice(idx, 1);
      return { handled: false, synthesize: [] };
    }

    // 2. Bypass check. Clear consumedKeys so a keydown before bypass does not
    //    leave a stale entry that swallows an unrelated keyup after bypass ends.
    if (state.isBypassed) {
      this.consumedKeys.clear();
      return { handled: false, synthesize: [] };
    }

    // 3. Keyup pairing: suppress keyup for any key whose keydown we consumed.
    if (event.type === "keyup") {
      if (this.hasConsumedKey(event.code, normalizedKey)) {
        this.clearConsumedKey(event.code, normalizedKey);
        return { handled: true, synthesize: [] };
      }
      return { handled: false, synthesize: [] };
    }

    // 4. Match keydown against compiled bindings.
    for (const entry of this.compiled) {
      if (!matchesChord(entry.matchChord, event)) {
        continue;
      }

      const allowWithoutContext =
        Boolean(entry.binding.allowWithoutContext) ||
        entry.binding.action === "prefix-popup";

      if (state.activeContextId === 0 && !allowWithoutContext) {
        return { handled: false, synthesize: [] };
      }

      this.recordConsumedKey(event.code, normalizedKey);

      if (entry.binding.action === "prefix-popup") {
        return {
          handled: true,
          synthesize: [],
          action: "prefix-popup",
        };
      }

      const synthesize = synthesizeSequence(entry.translateSequence);
      for (const synth of synthesize) {
        this.suppressionQueue.push({
          type: synth.type,
          code: synth.code,
          normalizedKey: normalizeEventKey(synth.key),
          ctrlKey: synth.ctrlKey,
          altKey: synth.altKey,
          shiftKey: synth.shiftKey,
          expiresAt: now + SYNTHETIC_TTL_MS,
        });
      }

      return { handled: true, synthesize };
    }

    return { handled: false, synthesize: [] };
  }

  private pruneSuppressionQueue(now: number): void {
    while (
      this.suppressionQueue.length > 0 &&
      this.suppressionQueue[0].expiresAt <= now
    ) {
      this.suppressionQueue.shift();
    }
  }

  private hasConsumedKey(code: string | undefined, normalizedKey: string): boolean {
    if (code) {
      return this.consumedKeys.has(`code:${code}`);
    }
    return this.consumedKeys.has(`key:${normalizedKey}`);
  }

  private recordConsumedKey(code: string | undefined, normalizedKey: string): void {
    if (code) {
      this.consumedKeys.add(`code:${code}`);
      return;
    }
    this.consumedKeys.add(`key:${normalizedKey}`);
    // Dvorak Shift pairing: if Shift is released before the key on M-S-, / M-S-.,
    // keyup may arrive as "," instead of "<" (or "." instead of ">").
    if (normalizedKey === "<") this.consumedKeys.add("key:,");
    if (normalizedKey === ",") this.consumedKeys.add("key:<");
    if (normalizedKey === ">") this.consumedKeys.add("key:.");
    if (normalizedKey === ".") this.consumedKeys.add("key:>");
  }

  private clearConsumedKey(code: string | undefined, normalizedKey: string): void {
    if (code) {
      this.consumedKeys.delete(`code:${code}`);
      return;
    }
    this.consumedKeys.delete(`key:${normalizedKey}`);
    if (normalizedKey === "<" || normalizedKey === ",") {
      this.consumedKeys.delete("key:<");
      this.consumedKeys.delete("key:,");
    }
    if (normalizedKey === ">" || normalizedKey === ".") {
      this.consumedKeys.delete("key:>");
      this.consumedKeys.delete("key:.");
    }
  }
}
