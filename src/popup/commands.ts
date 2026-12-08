export interface SplitTab {
  id?: number;
  windowId?: number;
  title?: string;
  url?: string;
  active?: boolean;
  splitViewId?: number;
}

export interface NormalWindow {
  id?: number;
  focused?: boolean;
  tabs?: SplitTab[];
}

export interface PopupChromeApi {
  tabs: {
    query(queryInfo: {
      active?: boolean;
      currentWindow?: boolean;
      windowId?: number;
    }): Promise<SplitTab[]>;
    create(createProperties: {
      splitWithTabId?: number;
      [key: string]: unknown;
    }): Promise<SplitTab>;
    update(
      tabId: number,
      updateProperties: { active?: boolean },
    ): Promise<SplitTab | undefined>;
    remove(tabIds: number): Promise<void>;
    unsplit?: (tabId: number) => Promise<void>;
  };
  windows: {
    getAll(queryOptions: {
      windowTypes?: string[];
      populate?: boolean;
    }): Promise<NormalWindow[]>;
    update(
      windowId: number,
      updateInfo: { focused?: boolean },
    ): Promise<NormalWindow | undefined>;
  };
}

export type CommandResult =
  | { action: "close" }
  | { action: "switcher" }
  | { action: "status"; message: string; isError: boolean };

export interface SwitcherTabItem {
  id: number;
  windowId: number;
  title: string;
  url: string;
  host: string;
  active: boolean;
}

export function getDefaultPopupApi(): PopupChromeApi {
  const rawTabs = chrome.tabs as unknown as PopupChromeApi["tabs"];
  const rawWindows = chrome.windows as unknown as PopupChromeApi["windows"];
  return {
    tabs: {
      query: (info) => rawTabs.query(info),
      create: (props) => rawTabs.create(props),
      update: (tabId, props) => rawTabs.update(tabId, props),
      remove: (tabId) => rawTabs.remove(tabId),
      unsplit:
        typeof rawTabs.unsplit === "function"
          ? (tabId) => rawTabs.unsplit!(tabId)
          : undefined,
    },
    windows: {
      getAll: (opts) => rawWindows.getAll(opts),
      update: (winId, info) => rawWindows.update(winId, info),
    },
  };
}

export function isSplitViewSupported(
  tabsApi: PopupChromeApi["tabs"],
  tab: SplitTab,
): boolean {
  return typeof tabsApi.unsplit === "function" && "splitViewId" in tab;
}

export function isInSplitView(tab: SplitTab): boolean {
  return typeof tab.splitViewId === "number" && tab.splitViewId !== -1;
}

function formatError(prefix: string, err: unknown): string {
  const detail = err instanceof Error ? err.message : String(err);
  return detail ? `${prefix}: ${detail}` : prefix;
}

async function getActiveTab(api: PopupChromeApi): Promise<SplitTab | undefined> {
  const tabs = await api.tabs.query({ active: true, currentWindow: true });
  return tabs[0];
}

async function findPairedSplitTab(
  api: PopupChromeApi,
  activeTab: SplitTab,
): Promise<SplitTab | undefined> {
  if (!isInSplitView(activeTab)) {
    return undefined;
  }
  const queryInfo =
    typeof activeTab.windowId === "number"
      ? { windowId: activeTab.windowId }
      : {};
  const tabs = await api.tabs.query(queryInfo);
  return tabs.find(
    (t) => t.id !== activeTab.id && t.splitViewId === activeTab.splitViewId,
  );
}

/**
 * Execute a single-key `C-S-x` follow-up command (`3`, `1`, `0`, `o`, `b`, `k`).
 */
export async function dispatchPrefixCommand(
  key: string,
  api: PopupChromeApi,
): Promise<CommandResult> {
  if (key === "b") {
    return { action: "switcher" };
  }

  let activeTab: SplitTab | undefined;
  try {
    activeTab = await getActiveTab(api);
  } catch (err) {
    return {
      action: "status",
      message: formatError("Failed to query active tab", err),
      isError: true,
    };
  }

  if (key === "3") {
    if (!activeTab || activeTab.id === undefined) {
      return { action: "status", message: "No active tab found.", isError: true };
    }
    if (!isSplitViewSupported(api.tabs, activeTab)) {
      return {
        action: "status",
        message: "Split View is not supported on this ChromeOS version.",
        isError: true,
      };
    }
    if (isInSplitView(activeTab)) {
      return {
        action: "status",
        message: "Active tab is already in a split view.",
        isError: true,
      };
    }
    try {
      await api.tabs.create({ splitWithTabId: activeTab.id });
      return { action: "close" };
    } catch (err) {
      return {
        action: "status",
        message: formatError("Split View failed", err),
        isError: true,
      };
    }
  }

  if (key === "1") {
    if (!activeTab || activeTab.id === undefined) {
      return { action: "status", message: "No active tab found.", isError: true };
    }
    if (!isSplitViewSupported(api.tabs, activeTab)) {
      return {
        action: "status",
        message: "Split View is not supported on this ChromeOS version.",
        isError: true,
      };
    }
    if (!isInSplitView(activeTab)) {
      return {
        action: "status",
        message: "Not in a split view.",
        isError: false,
      };
    }
    try {
      await api.tabs.unsplit!(activeTab.id);
      return { action: "close" };
    } catch (err) {
      return {
        action: "status",
        message: formatError("Unsplit failed", err),
        isError: true,
      };
    }
  }

  if (key === "0") {
    if (!activeTab || activeTab.id === undefined) {
      return { action: "status", message: "No active tab found.", isError: true };
    }
    if (!isSplitViewSupported(api.tabs, activeTab)) {
      return {
        action: "status",
        message: "Split View is not supported on this ChromeOS version.",
        isError: true,
      };
    }
    if (!isInSplitView(activeTab)) {
      return {
        action: "status",
        message: "Not in a split view.",
        isError: false,
      };
    }
    try {
      const pairedTab = await findPairedSplitTab(api, activeTab);
      await api.tabs.unsplit!(activeTab.id);
      if (pairedTab?.id !== undefined) {
        await api.tabs.update(pairedTab.id, { active: true });
      }
      return { action: "close" };
    } catch (err) {
      return {
        action: "status",
        message: formatError("Unsplit failed", err),
        isError: true,
      };
    }
  }

  if (key === "o") {
    if (activeTab && isInSplitView(activeTab)) {
      try {
        const pairedTab = await findPairedSplitTab(api, activeTab);
        if (pairedTab?.id !== undefined) {
          await api.tabs.update(pairedTab.id, { active: true });
          return { action: "close" };
        }
      } catch (err) {
        return {
          action: "status",
          message: formatError("Focus pane failed", err),
          isError: true,
        };
      }
    }

    try {
      const windows = await api.windows.getAll({ windowTypes: ["normal"] });
      const sorted = windows
        .filter((w): w is NormalWindow & { id: number } => typeof w.id === "number")
        .sort((a, b) => a.id - b.id);

      if (sorted.length <= 1) {
        return {
          action: "status",
          message: "No other browser window.",
          isError: false,
        };
      }

      let currentIdx = sorted.findIndex((w) => w.id === activeTab?.windowId);
      if (currentIdx === -1) {
        currentIdx = sorted.findIndex((w) => w.focused);
      }
      if (currentIdx === -1) {
        currentIdx = 0;
      }

      const nextWin = sorted[(currentIdx + 1) % sorted.length];
      await api.windows.update(nextWin.id, { focused: true });
      return { action: "close" };
    } catch (err) {
      return {
        action: "status",
        message: formatError("Switch window failed", err),
        isError: true,
      };
    }
  }

  if (key === "k") {
    if (!activeTab || activeTab.id === undefined) {
      return { action: "status", message: "No active tab found.", isError: true };
    }
    try {
      await api.tabs.remove(activeTab.id);
      return { action: "close" };
    } catch (err) {
      return {
        action: "status",
        message: formatError("Close tab failed", err),
        isError: true,
      };
    }
  }

  return {
    action: "status",
    message: `Unknown command: ${key}`,
    isError: true,
  };
}

export function formatTabHost(url?: string): string {
  if (!url) {
    return "";
  }
  try {
    const parsed = new URL(url);
    return parsed.hostname || parsed.protocol.replace(/:$/, "");
  } catch {
    return url;
  }
}

export async function listNormalTabs(
  api: PopupChromeApi,
): Promise<SwitcherTabItem[]> {
  const windows = await api.windows.getAll({
    windowTypes: ["normal"],
    populate: true,
  });
  const sortedWindows = [...windows].sort(
    (a, b) => (a.id ?? 0) - (b.id ?? 0),
  );

  const items: SwitcherTabItem[] = [];
  for (const win of sortedWindows) {
    for (const tab of win.tabs ?? []) {
      const windowId = tab.windowId ?? win.id;
      if (typeof tab.id !== "number" || typeof windowId !== "number") {
        continue;
      }
      const url = tab.url ?? "";
      items.push({
        id: tab.id,
        windowId,
        title: tab.title || url || "Untitled",
        url,
        host: formatTabHost(url),
        active: Boolean(tab.active),
      });
    }
  }
  return items;
}

export function filterTabs(
  tabs: SwitcherTabItem[],
  query: string,
): SwitcherTabItem[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return tabs;
  }
  const terms = trimmed.split(/\s+/);
  return tabs.filter((tab) => {
    const haystack = `${tab.title} ${tab.host} ${tab.url}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function moveSelection(
  currentIndex: number,
  delta: number,
  count: number,
): number {
  if (count <= 0) {
    return -1;
  }
  if (currentIndex < 0 || currentIndex >= count) {
    return delta >= 0 ? 0 : count - 1;
  }
  return (((currentIndex + delta) % count) + count) % count;
}

export async function focusSwitcherTab(
  tab: SwitcherTabItem,
  api: PopupChromeApi,
): Promise<void> {
  // Activate the target tab before focusing its window so blurring the popup's
  // host window cannot tear down the popup before tabs.update runs.
  await api.tabs.update(tab.id, { active: true });
  await api.windows.update(tab.windowId, { focused: true });
}
