export interface StorageConfig {
  bypassTitleRegex: string;
  bypassNonBrowser: boolean;
}

export const CONFIG_STORAGE_KEY = "config";
export const SESSION_STATE_KEY = "imeSession";

export const DEFAULT_STORAGE_CONFIG: StorageConfig = {
  bypassTitleRegex: "",
  bypassNonBrowser: true,
};

/**
 * Compile a user-provided bypass title regex string (case-insensitive).
 * Returns `null` for empty/whitespace-only strings or invalid regex patterns.
 */
export function compileBypassRegex(raw: string): RegExp | null {
  if (raw.trim() === "") {
    return null;
  }
  try {
    return new RegExp(raw, "i");
  } catch {
    return null;
  }
}

export function normalizeStorageConfig(raw: unknown): StorageConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_STORAGE_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  return {
    bypassTitleRegex:
      typeof obj.bypassTitleRegex === "string"
        ? obj.bypassTitleRegex
        : DEFAULT_STORAGE_CONFIG.bypassTitleRegex,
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
