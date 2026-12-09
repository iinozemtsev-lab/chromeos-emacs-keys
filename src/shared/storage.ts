export const DEFAULT_BYPASS_URL_PATTERNS = [
  "# VS Code web / tunnels",
  "vscode\\.dev",
  "# GitHub Codespaces",
  "[a-z0-9-]+\\.github\\.dev",
].join("\n");

export interface StorageConfig {
  bypassUrlPatterns: string;
  bypassNonBrowser: boolean;
}

export const CONFIG_STORAGE_KEY = "config";
export const SESSION_STATE_KEY = "imeSession";

export const DEFAULT_STORAGE_CONFIG: StorageConfig = {
  bypassUrlPatterns: DEFAULT_BYPASS_URL_PATTERNS,
  bypassNonBrowser: true,
};

export interface CompiledBypassPattern {
  lineNumber: number;
  raw: string;
  regex: RegExp;
}

export interface BypassPatternError {
  lineNumber: number;
  raw: string;
  error: string;
}

export interface ParsedBypassUrlPatterns {
  patterns: CompiledBypassPattern[];
  errors: BypassPatternError[];
}

/**
 * Parse multiline bypass URL patterns (one regex per line, `#` for comments).
 * Each non-empty, non-comment line is compiled independently with `new RegExp(trimmed, "i")`
 * for case-insensitive substring matching.
 */
export function parseBypassUrlPatterns(raw: string): ParsedBypassUrlPatterns {
  const patterns: CompiledBypassPattern[] = [];
  const errors: BypassPatternError[] = [];

  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const lineNumber = i + 1;
    const trimmed = lines[i].trim();
    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }
    try {
      const regex = new RegExp(trimmed, "i");
      patterns.push({ lineNumber, raw: trimmed, regex });
    } catch (err) {
      errors.push({
        lineNumber,
        raw: trimmed,
        error: err instanceof Error ? err.message : "Invalid regular expression",
      });
    }
  }

  return { patterns, errors };
}

/**
 * Match a URL against compiled bypass patterns in order, returning the first
 * matching pattern or `null` if `url` is empty or no pattern matches.
 */
export function matchBypassUrl(
  url: string,
  patterns: CompiledBypassPattern[],
): CompiledBypassPattern | null {
  if (!url) {
    return null;
  }
  for (const pattern of patterns) {
    if (pattern.regex.test(url)) {
      return pattern;
    }
  }
  return null;
}

export function normalizeStorageConfig(raw: unknown): StorageConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_STORAGE_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  return {
    bypassUrlPatterns:
      typeof obj.bypassUrlPatterns === "string"
        ? obj.bypassUrlPatterns
        : DEFAULT_STORAGE_CONFIG.bypassUrlPatterns,
    bypassNonBrowser:
      typeof obj.bypassNonBrowser === "boolean"
        ? obj.bypassNonBrowser
        : DEFAULT_STORAGE_CONFIG.bypassNonBrowser,
  };
}

export async function loadStorageConfig(): Promise<StorageConfig> {
  const result = await chrome.storage.sync.get(CONFIG_STORAGE_KEY);
  return normalizeStorageConfig(result[CONFIG_STORAGE_KEY]);
}

export async function saveStorageConfig(config: StorageConfig): Promise<void> {
  await chrome.storage.sync.set({
    [CONFIG_STORAGE_KEY]: normalizeStorageConfig(config),
  });
}
