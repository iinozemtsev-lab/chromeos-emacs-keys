export interface KeyChord {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  /** Canonical key token: lowercase ASCII char, punctuation, or `<special>` token. */
  key: string;
}

export interface SynthesizedKeyEvent {
  type: "keydown" | "keyup";
  key: string;
  code: string;
  keyCode: number;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

interface KeySpec {
  key: string;
  code: string;
  keyCode: number;
}

const SPECIAL_KEY_SPECS: Record<string, KeySpec> = {
  "<delete>": { key: "Delete", code: "Delete", keyCode: 46 },
  "<backspace>": { key: "Backspace", code: "Backspace", keyCode: 8 },
  "<home>": { key: "Home", code: "Home", keyCode: 36 },
  "<end>": { key: "End", code: "End", keyCode: 35 },
  "<left>": { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  "<right>": { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
  "<up>": { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
  "<down>": { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
  "<escape>": { key: "Escape", code: "Escape", keyCode: 27 },
  "<enter>": { key: "Enter", code: "Enter", keyCode: 13 },
};

const SPECIAL_EVENT_KEY_TO_TOKEN: Record<string, string> = {
  Delete: "<delete>",
  Backspace: "<backspace>",
  Home: "<home>",
  End: "<end>",
  ArrowLeft: "<left>",
  ArrowRight: "<right>",
  ArrowUp: "<up>",
  ArrowDown: "<down>",
  Escape: "<escape>",
  Enter: "<enter>",
};

/**
 * Parse a single Emacs-style chord token (e.g. `C-d`, `M-C-f`, `S-C-<right>`, `RET`).
 * Modifiers `C-`, `M-`, `S-` are order-independent.
 */
export function parseChord(token: string): KeyChord {
  let rest = token.trim();
  if (!rest) {
    throw new Error("Empty key chord");
  }

  let ctrl = false;
  let alt = false;
  let shift = false;

  while (rest.length > 2 && rest[1] === "-") {
    const mod = rest[0].toUpperCase();
    if (mod === "C") {
      ctrl = true;
    } else if (mod === "M") {
      alt = true;
    } else if (mod === "S") {
      shift = true;
    } else {
      break;
    }
    rest = rest.slice(2);
  }

  if (!rest) {
    throw new Error(`Missing key in chord: "${token}"`);
  }

  const key = normalizeDslKeyToken(rest);
  return { ctrl, alt, shift, key };
}

/**
 * Parse a whitespace-separated sequence of key chords (e.g. `S-C-<right> C-x`).
 */
export function parseSequence(dsl: string): KeyChord[] {
  const trimmed = dsl.trim();
  if (!trimmed) {
    throw new Error("Empty key sequence");
  }
  return trimmed.split(/\s+/).map(parseChord);
}

function normalizeDslKeyToken(raw: string): string {
  if (raw.toUpperCase() === "RET") {
    return "<enter>";
  }
  if (raw.startsWith("<") && raw.endsWith(">") && raw.length > 2) {
    const lower = raw.toLowerCase();
    if (lower in SPECIAL_KEY_SPECS) {
      return lower;
    }
    throw new Error(`Unsupported special key token: "${raw}"`);
  }
  if (raw.length === 1 && /^[a-zA-Z]$/.test(raw)) {
    return raw.toLowerCase();
  }
  if (raw.length === 1) {
    return raw;
  }
  throw new Error(`Unsupported key token: "${raw}"`);
}

/**
 * Resolve a parsed KeyChord to its DOM/IME key, code, and keyCode for synthesis.
 */
export function resolveKeySpec(keyToken: string): KeySpec {
  if (keyToken in SPECIAL_KEY_SPECS) {
    return SPECIAL_KEY_SPECS[keyToken];
  }
  if (keyToken.length === 1 && /^[a-z]$/.test(keyToken)) {
    const upper = keyToken.toUpperCase();
    return {
      key: keyToken,
      code: `Key${upper}`,
      keyCode: upper.charCodeAt(0),
    };
  }
  throw new Error(`Cannot synthesize key token: "${keyToken}"`);
}

/**
 * Synthesize `[keydown1, keyup1, keydown2, keyup2, ...]` for a sequence of chords.
 */
export function synthesizeSequence(chords: KeyChord[]): SynthesizedKeyEvent[] {
  const events: SynthesizedKeyEvent[] = [];
  for (const chord of chords) {
    const spec = resolveKeySpec(chord.key);
    const base = {
      key: spec.key,
      code: spec.code,
      keyCode: spec.keyCode,
      ctrlKey: chord.ctrl,
      altKey: chord.alt,
      shiftKey: chord.shift,
    };
    events.push({ type: "keydown", ...base });
    events.push({ type: "keyup", ...base });
  }
  return events;
}

/**
 * Normalize an incoming ChromeOS `KeyboardEvent.key` into a canonical token
 * suitable for matching against `KeyChord.key`.
 */
export function normalizeEventKey(eventKey: string): string {
  if (eventKey in SPECIAL_EVENT_KEY_TO_TOKEN) {
    return SPECIAL_EVENT_KEY_TO_TOKEN[eventKey];
  }
  if (eventKey.length === 1 && /^[a-zA-Z]$/.test(eventKey)) {
    return eventKey.toLowerCase();
  }
  return eventKey;
}

/**
 * Check whether an incoming event's modifiers and key match a parsed `KeyChord`,
 * including Dvorak Shift normalization for `M-S-,` (`<`) and `M-S-.` (`>`).
 */
export function matchesChord(
  chord: KeyChord,
  event: { key: string; ctrlKey?: boolean; altKey?: boolean; shiftKey?: boolean },
): boolean {
  if (
    Boolean(event.ctrlKey) !== chord.ctrl ||
    Boolean(event.altKey) !== chord.alt ||
    Boolean(event.shiftKey) !== chord.shift
  ) {
    return false;
  }

  const normalized = normalizeEventKey(event.key);
  if (normalized === chord.key) {
    return true;
  }

  // Dvorak Shift normalization: M-S-, matches both "," and "<"; M-S-. matches both "." and ">".
  if (chord.shift) {
    if (chord.key === "," && normalized === "<") {
      return true;
    }
    if (chord.key === "." && normalized === ">") {
      return true;
    }
  }

  return false;
}
