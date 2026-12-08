import { KeymapEngine } from "../keymap/engine";
import {
  CONFIG_STORAGE_KEY,
  DEFAULT_STORAGE_CONFIG,
  SESSION_STATE_KEY,
  type StorageConfig,
  compileBypassRegex,
  loadStorageConfig,
  normalizeStorageConfig,
} from "../shared/storage";
import { KeepaliveManager } from "./keepalive";

interface SessionState {
  activeContextId: number;
  engineID: string | null;
}

const engine = new KeymapEngine();
const keepalive = new KeepaliveManager();

let config: StorageConfig = { ...DEFAULT_STORAGE_CONFIG };
let bypassRegex: RegExp | null = null;
let isBypassed = false;
let activeContextId = 0;
let activeEngineID: string | null = null;

let initPromise: Promise<void> | null = null;
let eventQueue: Promise<void> = Promise.resolve();

function applyConfig(next: StorageConfig): void {
  config = next;
  bypassRegex = compileBypassRegex(next.bypassTitleRegex);
}

async function persistSessionState(): Promise<void> {
  const state: SessionState = {
    activeContextId,
    engineID: activeEngineID,
  };
  await chrome.storage.session.set({ [SESSION_STATE_KEY]: state });
}

async function refreshBypassForWindow(windowId: number): Promise<void> {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    isBypassed = config.bypassNonBrowser;
    return;
  }
  try {
    const tabs = await chrome.tabs.query({ active: true, windowId });
    const title = tabs[0]?.title ?? "";
    isBypassed = bypassRegex ? bypassRegex.test(title) : false;
  } catch {
    isBypassed = false;
  }
}

async function refreshBypassState(): Promise<void> {
  try {
    const win = await chrome.windows.getLastFocused({ populate: true });
    if (!win || !win.focused || win.id === undefined || win.id === chrome.windows.WINDOW_ID_NONE) {
      isBypassed = config.bypassNonBrowser;
      return;
    }
    const activeTab = win.tabs?.find((t) => t.active);
    if (activeTab) {
      isBypassed = bypassRegex ? bypassRegex.test(activeTab.title ?? "") : false;
      return;
    }
    await refreshBypassForWindow(win.id);
  } catch {
    isBypassed = false;
  }
}

function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const [loadedConfig, sessionResult] = await Promise.all([
        loadStorageConfig(),
        chrome.storage.session.get(SESSION_STATE_KEY),
      ]);
      applyConfig(loadedConfig);

      const session = sessionResult[SESSION_STATE_KEY] as Partial<SessionState> | undefined;
      if (session) {
        if (typeof session.activeContextId === "number") {
          activeContextId = session.activeContextId;
        }
        if (typeof session.engineID === "string" || session.engineID === null) {
          activeEngineID = session.engineID;
        }
      }

      if (activeEngineID) {
        keepalive.start();
      }

      await refreshBypassState();
    })();
  }
  return initPromise;
}

function sendKeyEventsAsync(
  contextID: number,
  keyData: chrome.input.ime.KeyboardEvent[],
): Promise<void> {
  return new Promise((resolve) => {
    chrome.input.ime.sendKeyEvents({ contextID, keyData }, () => {
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

async function processKeyEvent(
  _engineID: string,
  keyData: chrome.input.ime.KeyboardEvent,
): Promise<void> {
  await ensureInitialized();

  let handled = false;
  try {
    const result = engine.handleKeyEvent(
      {
        type: keyData.type === "keyup" ? "keyup" : "keydown",
        key: keyData.key ?? "",
        ctrlKey: keyData.ctrlKey,
        altKey: keyData.altKey,
        shiftKey: keyData.shiftKey,
      },
      {
        isBypassed,
        activeContextId,
      },
    );

    handled = result.handled;

    if (result.synthesize.length > 0) {
      await sendKeyEventsAsync(
        activeContextId,
        result.synthesize.map((ev) => ({
          type: ev.type,
          key: ev.key,
          code: ev.code,
          keyCode: ev.keyCode,
          ctrlKey: ev.ctrlKey,
          altKey: ev.altKey,
          shiftKey: ev.shiftKey,
          requestId: "",
        })),
      );
    }
  } finally {
    if (keyData.requestId !== undefined) {
      chrome.input.ime.keyEventHandled(keyData.requestId, handled);
    }
  }
}

// ChromeOS IME async listener takes ["async"] as extraInfoSpec.
(
  chrome.input.ime.onKeyEvent.addListener as unknown as (
    callback: (engineID: string, keyData: chrome.input.ime.KeyboardEvent) => void,
    extraInfoSpec?: string[],
  ) => void
)((engineID, keyData) => {
  eventQueue = eventQueue
    .then(() => processKeyEvent(engineID, keyData))
    .catch(() => {
      if (keyData.requestId !== undefined) {
        chrome.input.ime.keyEventHandled(keyData.requestId, false);
      }
    });
}, ["async"]);

chrome.input.ime.onActivate.addListener((engineID) => {
  void ensureInitialized().then(async () => {
    activeEngineID = engineID;
    keepalive.start();
    await persistSessionState();
    await refreshBypassState();
  });
});

chrome.input.ime.onDeactivated.addListener(() => {
  void ensureInitialized().then(async () => {
    activeEngineID = null;
    activeContextId = 0;
    keepalive.stop();
    await persistSessionState();
  });
});

chrome.input.ime.onFocus.addListener((context) => {
  void ensureInitialized().then(async () => {
    activeContextId = context.contextID;
    await persistSessionState();
  });
});

chrome.input.ime.onBlur.addListener((contextID) => {
  void ensureInitialized().then(async () => {
    if (activeContextId === contextID) {
      activeContextId = 0;
      await persistSessionState();
    }
  });
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  void ensureInitialized().then(() => refreshBypassForWindow(activeInfo.windowId));
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.title !== undefined && tab.active && tab.windowId !== undefined) {
    void ensureInitialized().then(() => refreshBypassForWindow(tab.windowId));
  }
});

chrome.windows.onFocusChanged.addListener((windowId) => {
  void ensureInitialized().then(() => refreshBypassForWindow(windowId));
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && CONFIG_STORAGE_KEY in changes) {
    void ensureInitialized().then(async () => {
      applyConfig(normalizeStorageConfig(changes[CONFIG_STORAGE_KEY].newValue));
      await refreshBypassState();
    });
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  keepalive.handleAlarm(alarm);
});

void ensureInitialized();
