import { KeymapEngine } from "../keymap/engine";
import {
  CONFIG_STORAGE_KEY,
  type CompiledBypassPattern,
  DEFAULT_STORAGE_CONFIG,
  SESSION_STATE_KEY,
  type StorageConfig,
  loadStorageConfig,
  matchBypassUrl,
  normalizeStorageConfig,
  parseBypassUrlPatterns,
} from "../shared/storage";
import { resolveNonBrowserBypass } from "./bypass";
import { KeepaliveManager } from "./keepalive";

interface SessionState {
  activeContextId: number;
  engineID: string | null;
}

const engine = new KeymapEngine();
const keepalive = new KeepaliveManager();

let config: StorageConfig = { ...DEFAULT_STORAGE_CONFIG };
let bypassPatterns: CompiledBypassPattern[] = [];
let isBypassed = false;
let activeContextId = 0;
let activeEngineID: string | null = null;
let bypassRefreshGen = 0;
let openPopupCount = 0;
let popupDisconnectTimer: ReturnType<typeof setTimeout> | null = null;

let initPromise: Promise<void> | null = null;
let eventQueue: Promise<void> = Promise.resolve();

function applyConfig(next: StorageConfig): void {
  config = next;
  bypassPatterns = parseBypassUrlPatterns(next.bypassUrlPatterns).patterns;
}

async function persistSessionState(): Promise<void> {
  const state: SessionState = {
    activeContextId,
    engineID: activeEngineID,
  };
  await chrome.storage.session.set({ [SESSION_STATE_KEY]: state });
}

function setBypassed(next: boolean): void {
  if (!isBypassed && next) {
    engine.clearMark();
  }
  isBypassed = next;
}

async function refreshBypassState(): Promise<void> {
  const gen = ++bypassRefreshGen;
  try {
    const win = await chrome.windows.getLastFocused({ populate: true });
    if (gen !== bypassRefreshGen) {
      return;
    }
    if (
      !win ||
      !win.focused ||
      win.id === undefined ||
      win.id === chrome.windows.WINDOW_ID_NONE
    ) {
      setBypassed(
        resolveNonBrowserBypass(
          isBypassed,
          openPopupCount > 0,
          config.bypassNonBrowser,
        ),
      );
      return;
    }

    let activeTab = win.tabs?.find((t) => t.active);
    if (!activeTab) {
      const tabs = await chrome.tabs.query({ active: true, windowId: win.id });
      if (gen !== bypassRefreshGen) {
        return;
      }
      activeTab = tabs[0];
    }

    const url = activeTab?.url ?? "";
    setBypassed(matchBypassUrl(url, bypassPatterns) !== null);
  } catch {
    if (gen === bypassRefreshGen) {
      setBypassed(false);
    }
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

      const session = sessionResult[SESSION_STATE_KEY] as
        | Partial<SessionState>
        | undefined;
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
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

function enqueueWork(fn: () => Promise<void>): void {
  eventQueue = eventQueue.then(fn).catch(() => {});
}

function sendKeyEventsAsync(
  contextID: number,
  keyData: chrome.input.ime.KeyboardEvent[],
): Promise<void> {
  return new Promise((resolve) => {
    chrome.input.ime.sendKeyEvents({ contextID, keyData }, () => {
      if (chrome.runtime.lastError) {
        console.warn("sendKeyEvents failed:", chrome.runtime.lastError.message);
      }
      resolve();
    });
  });
}

async function processKeyEvent(
  _engineID: string,
  keyData: chrome.input.ime.KeyboardEvent,
): Promise<void> {
  let responded = false;
  const replyHandled = (handled: boolean): void => {
    if (!responded && keyData.requestId !== undefined) {
      responded = true;
      chrome.input.ime.keyEventHandled(keyData.requestId, handled);
    }
  };

  let handled = false;
  try {
    await ensureInitialized();

    const result = engine.handleKeyEvent(
      {
        type: keyData.type === "keyup" ? "keyup" : "keydown",
        key: keyData.key ?? "",
        code: keyData.code,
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
  } catch {
    handled = false;
  } finally {
    replyHandled(handled);
  }
}

// ChromeOS IME async listener takes ["async"] as extraInfoSpec.
(
  chrome.input.ime.onKeyEvent.addListener as unknown as (
    callback: (engineID: string, keyData: chrome.input.ime.KeyboardEvent) => void,
    extraInfoSpec?: string[],
  ) => void
)((engineID, keyData) => {
  enqueueWork(() => processKeyEvent(engineID, keyData));
}, ["async"]);

chrome.input.ime.onActivate.addListener((engineID) => {
  enqueueWork(async () => {
    await ensureInitialized();
    activeEngineID = engineID;
    keepalive.start();
    await persistSessionState();
    await refreshBypassState();
  });
});

chrome.input.ime.onDeactivated.addListener(() => {
  enqueueWork(async () => {
    await ensureInitialized();
    activeEngineID = null;
    activeContextId = 0;
    engine.clearMark();
    keepalive.stop();
    await persistSessionState();
  });
});

chrome.input.ime.onFocus.addListener((context) => {
  enqueueWork(async () => {
    await ensureInitialized();
    if (context.contextID !== activeContextId) {
      engine.clearMark();
    }
    activeContextId = context.contextID;
    await persistSessionState();
  });
});

chrome.input.ime.onBlur.addListener((contextID) => {
  enqueueWork(async () => {
    await ensureInitialized();
    engine.clearMark();
    if (activeContextId === contextID) {
      activeContextId = 0;
      await persistSessionState();
    }
  });
});

chrome.tabs.onActivated.addListener(() => {
  enqueueWork(async () => {
    await ensureInitialized();
    await refreshBypassState();
  });
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.url !== undefined && tab.active) {
    enqueueWork(async () => {
      await ensureInitialized();
      await refreshBypassState();
    });
  }
});

chrome.windows.onFocusChanged.addListener(() => {
  enqueueWork(async () => {
    await ensureInitialized();
    await refreshBypassState();
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && CONFIG_STORAGE_KEY in changes) {
    enqueueWork(async () => {
      await ensureInitialized();
      applyConfig(normalizeStorageConfig(changes[CONFIG_STORAGE_KEY].newValue));
      await refreshBypassState();
    });
  }
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "popup") {
    return;
  }
  openPopupCount += 1;
  if (popupDisconnectTimer !== null) {
    clearTimeout(popupDisconnectTimer);
    popupDisconnectTimer = null;
  }

  port.onDisconnect.addListener(() => {
    openPopupCount = Math.max(0, openPopupCount - 1);
    enqueueWork(async () => {
      await ensureInitialized();
      await refreshBypassState();
    });

    if (popupDisconnectTimer !== null) {
      clearTimeout(popupDisconnectTimer);
    }
    popupDisconnectTimer = setTimeout(() => {
      popupDisconnectTimer = null;
      enqueueWork(async () => {
        await ensureInitialized();
        await refreshBypassState();
      });
    }, 150);
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  enqueueWork(async () => {
    await ensureInitialized();
    keepalive.handleAlarm(alarm);
  });
});

void ensureInitialized().catch(() => {});
