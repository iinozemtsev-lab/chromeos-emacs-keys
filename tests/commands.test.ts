import { describe, expect, it, vi } from "vitest";
import { openPrefixPopup } from "../src/background/prefix";
import {
  type NormalWindow,
  type PopupChromeApi,
  type SplitTab,
  dispatchPrefixCommand,
  filterTabs,
  focusSwitcherTab,
  listNormalTabs,
  moveSelection,
} from "../src/popup/commands";

function createMockApi(opts: {
  activeTab?: SplitTab;
  windowTabs?: SplitTab[];
  windows?: NormalWindow[];
  hasUnsplit?: boolean;
} = {}): PopupChromeApi {
  const activeTab = opts.activeTab;
  const windowTabs = opts.windowTabs ?? (activeTab ? [activeTab] : []);
  const windows = opts.windows ?? [{ id: 1, focused: true, tabs: windowTabs }];

  return {
    tabs: {
      query: vi.fn(async (queryInfo) => {
        if (queryInfo.active && queryInfo.currentWindow) {
          return activeTab ? [activeTab] : [];
        }
        return windowTabs;
      }),
      create: vi.fn(async (props) => ({ id: 99, ...props })),
      update: vi.fn(async (tabId, props) => ({ id: tabId, ...props })),
      remove: vi.fn(async () => {}),
      unsplit: opts.hasUnsplit === false ? undefined : vi.fn(async () => {}),
    },
    windows: {
      getAll: vi.fn(async () => windows),
      update: vi.fn(async (windowId, info) => ({ id: windowId, ...info })),
    },
  };
}

describe("dispatchPrefixCommand", () => {
  describe("command 3 (split view)", () => {
    it("splits active tab when not already in split view", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1, splitViewId: -1 },
      });
      const res = await dispatchPrefixCommand("3", api);
      expect(res).toEqual({ action: "close" });
      expect(api.tabs.create).toHaveBeenCalledWith({ splitWithTabId: 10 });
    });

    it("returns error when active tab is already in a split view", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1, splitViewId: 42 },
      });
      const res = await dispatchPrefixCommand("3", api);
      expect(res.action).toBe("status");
      if (res.action === "status") {
        expect(res.isError).toBe(true);
        expect(res.message).toMatch(/already in a split/i);
      }
      expect(api.tabs.create).not.toHaveBeenCalled();
    });

    it("returns explicit error when Split View API is unsupported", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1 },
        hasUnsplit: false,
      });
      const res = await dispatchPrefixCommand("3", api);
      expect(res.action).toBe("status");
      if (res.action === "status") {
        expect(res.isError).toBe(true);
        expect(res.message).toMatch(/not supported/i);
      }
      expect(api.tabs.create).not.toHaveBeenCalled();
    });

    it("returns explicit error when chrome.tabs.create rejects", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1, splitViewId: -1 },
      });
      vi.mocked(api.tabs.create).mockRejectedValueOnce(
        new Error("Cannot split pinned tab"),
      );
      const res = await dispatchPrefixCommand("3", api);
      expect(res.action).toBe("status");
      if (res.action === "status") {
        expect(res.isError).toBe(true);
        expect(res.message).toContain("Cannot split pinned tab");
      }
    });
  });

  describe("command 1 (unsplit, keep active)", () => {
    it("unsplits active tab when in split view", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1, splitViewId: 7 },
      });
      const res = await dispatchPrefixCommand("1", api);
      expect(res).toEqual({ action: "close" });
      expect(api.tabs.unsplit).toHaveBeenCalledWith(10);
    });

    it("returns brief non-error notice when not in split view", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1, splitViewId: -1 },
      });
      const res = await dispatchPrefixCommand("1", api);
      expect(res).toEqual({
        action: "status",
        message: "Not in a split view.",
        isError: false,
      });
      expect(api.tabs.unsplit).not.toHaveBeenCalled();
    });

    it("returns explicit error when Split View API is unsupported", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1, splitViewId: 7 },
        hasUnsplit: false,
      });
      const res = await dispatchPrefixCommand("1", api);
      expect(res.action).toBe("status");
      if (res.action === "status") {
        expect(res.isError).toBe(true);
      }
    });

    it("returns explicit error when unsplit rejects", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1, splitViewId: 7 },
      });
      vi.mocked(api.tabs.unsplit!).mockRejectedValueOnce(new Error("Unsplit denied"));
      const res = await dispatchPrefixCommand("1", api);
      expect(res.action).toBe("status");
      if (res.action === "status") {
        expect(res.isError).toBe(true);
        expect(res.message).toContain("Unsplit denied");
      }
    });
  });

  describe("command 0 (unsplit, keep other)", () => {
    it("unsplits active tab and focuses paired tab", async () => {
      const active: SplitTab = { id: 10, windowId: 1, splitViewId: 7 };
      const paired: SplitTab = { id: 11, windowId: 1, splitViewId: 7 };
      const api = createMockApi({
        activeTab: active,
        windowTabs: [active, paired],
      });
      const res = await dispatchPrefixCommand("0", api);
      expect(res).toEqual({ action: "close" });
      expect(api.tabs.unsplit).toHaveBeenCalledWith(10);
      expect(api.tabs.update).toHaveBeenCalledWith(11, { active: true });
    });

    it("is a safe no-op with notice when not in split view", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1, splitViewId: -1 },
      });
      const res = await dispatchPrefixCommand("0", api);
      expect(res).toEqual({
        action: "status",
        message: "Not in a split view.",
        isError: false,
      });
      expect(api.tabs.unsplit).not.toHaveBeenCalled();
    });
  });

  describe("command o (other pane / next window)", () => {
    it("focuses paired pane when in split view", async () => {
      const active: SplitTab = { id: 10, windowId: 1, splitViewId: 7 };
      const paired: SplitTab = { id: 11, windowId: 1, splitViewId: 7 };
      const api = createMockApi({
        activeTab: active,
        windowTabs: [active, paired],
      });
      const res = await dispatchPrefixCommand("o", api);
      expect(res).toEqual({ action: "close" });
      expect(api.tabs.update).toHaveBeenCalledWith(11, { active: true });
      expect(api.windows.update).not.toHaveBeenCalled();
    });

    it("cycles normal windows deterministically by id when not in split view", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 20, splitViewId: -1 },
        windows: [
          { id: 30, focused: false },
          { id: 10, focused: false },
          { id: 20, focused: true },
        ],
      });
      const res = await dispatchPrefixCommand("o", api);
      expect(res).toEqual({ action: "close" });
      expect(api.windows.update).toHaveBeenCalledWith(30, { focused: true });

      // Wraps from highest id (30) back to lowest id (10).
      const apiWrap = createMockApi({
        activeTab: { id: 12, windowId: 30, splitViewId: -1 },
        windows: [
          { id: 30, focused: true },
          { id: 10, focused: false },
          { id: 20, focused: false },
        ],
      });
      await dispatchPrefixCommand("o", apiWrap);
      expect(apiWrap.windows.update).toHaveBeenCalledWith(10, { focused: true });
    });

    it("returns brief notice when only one normal window exists", async () => {
      const api = createMockApi({
        activeTab: { id: 10, windowId: 1, splitViewId: -1 },
        windows: [{ id: 1, focused: true }],
      });
      const res = await dispatchPrefixCommand("o", api);
      expect(res).toEqual({
        action: "status",
        message: "No other browser window.",
        isError: false,
      });
    });
  });

  describe("command k (close tab)", () => {
    it("removes active tab and closes popup", async () => {
      const api = createMockApi({
        activeTab: { id: 55, windowId: 1 },
      });
      const res = await dispatchPrefixCommand("k", api);
      expect(res).toEqual({ action: "close" });
      expect(api.tabs.remove).toHaveBeenCalledWith(55);
    });
  });

  describe("command b (switcher)", () => {
    it("returns switcher action", async () => {
      const api = createMockApi();
      const res = await dispatchPrefixCommand("b", api);
      expect(res).toEqual({ action: "switcher" });
    });
  });

  it("returns error status when querying active tab rejects", async () => {
    const api = createMockApi();
    vi.mocked(api.tabs.query).mockRejectedValueOnce(new Error("Query failed"));
    const res = await dispatchPrefixCommand("3", api);
    expect(res.action).toBe("status");
    if (res.action === "status") {
      expect(res.isError).toBe(true);
      expect(res.message).toContain("Query failed");
    }
  });
});

describe("tab switcher helpers", () => {
  it("lists tabs across normal windows sorted by window id", async () => {
    const api = createMockApi({
      windows: [
        {
          id: 2,
          tabs: [{ id: 20, windowId: 2, title: "Docs", url: "https://docs.google.com/d/1" }],
        },
        {
          id: 1,
          tabs: [{ id: 10, windowId: 1, title: "GitHub", url: "https://github.com/org/repo" }],
        },
      ],
    });
    const tabs = await listNormalTabs(api);
    expect(tabs.map((t) => t.id)).toEqual([10, 20]);
    expect(tabs[0].host).toBe("github.com");
    expect(tabs[1].host).toBe("docs.google.com");
  });

  it("filters tabs by title, host, and multi-term queries", () => {
    const tabs = [
      { id: 1, windowId: 1, title: "Pull Requests", url: "https://github.com/a/b", host: "github.com", active: true },
      { id: 2, windowId: 1, title: "Design Doc", url: "https://docs.google.com/x", host: "docs.google.com", active: false },
      { id: 3, windowId: 2, title: "Extensions", url: "chrome://extensions", host: "chrome", active: false },
    ];
    expect(filterTabs(tabs, "")).toHaveLength(3);
    expect(filterTabs(tabs, "github")).toHaveLength(1);
    expect(filterTabs(tabs, "doc google")).toHaveLength(1);
    expect(filterTabs(tabs, "chrome")).toHaveLength(1);
    expect(filterTabs(tabs, "nonexistent")).toHaveLength(0);
  });

  it("moves selection with wrap-around", () => {
    expect(moveSelection(0, 1, 3)).toBe(1);
    expect(moveSelection(2, 1, 3)).toBe(0);
    expect(moveSelection(0, -1, 3)).toBe(2);
    expect(moveSelection(0, 1, 0)).toBe(-1);
  });

  it("activates tab before focusing window so popup blur cannot drop tabs.update", async () => {
    const api = createMockApi();
    const callOrder: string[] = [];
    vi.mocked(api.tabs.update).mockImplementation(async (tabId, props) => {
      callOrder.push("tabs.update");
      return { id: tabId, ...props };
    });
    vi.mocked(api.windows.update).mockImplementation(async (windowId, info) => {
      callOrder.push("windows.update");
      return { id: windowId, ...info };
    });

    await focusSwitcherTab(
      { id: 42, windowId: 7, title: "Test", url: "https://example.com", host: "example.com", active: false },
      api,
    );
    expect(api.tabs.update).toHaveBeenCalledWith(42, { active: true });
    expect(api.windows.update).toHaveBeenCalledWith(7, { focused: true });
    expect(callOrder).toEqual(["tabs.update", "windows.update"]);
  });
});

describe("openPrefixPopup", () => {
  it("catches rejected openPopup promises and synchronous throws", async () => {
    const warn = vi.fn();
    openPrefixPopup(() => Promise.reject(new Error("No active window")), warn);
    await Promise.resolve();
    expect(warn).toHaveBeenCalledTimes(1);

    openPrefixPopup(() => {
      throw new Error("Sync failure");
    }, warn);
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
