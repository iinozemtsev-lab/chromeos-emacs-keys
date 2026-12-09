import {
  type SwitcherTabItem,
  dispatchPrefixCommand,
  filterTabs,
  focusSwitcherTab,
  getDefaultPopupApi,
  listNormalTabs,
  moveSelection,
} from "./commands";

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);

const api = getDefaultPopupApi();
const popupPort = (() => {
  try {
    return chrome.runtime.connect({ name: "popup" });
  } catch {
    return null;
  }
})();
void popupPort;
const commandView = document.getElementById("command-view")!;
const switcherView = document.getElementById("switcher-view")!;
const filterInput = document.getElementById("filter-input") as HTMLInputElement;
const tabListEl = document.getElementById("tab-list")!;
const statusBanner = document.getElementById("status-banner")!;

let mode: "command" | "switcher" = "command";
let allTabs: SwitcherTabItem[] = [];
let filteredTabs: SwitcherTabItem[] = [];
let selectedIndex = 0;

function showStatus(message: string, isError: boolean): void {
  statusBanner.textContent = message;
  statusBanner.className = `status ${isError ? "error" : "info"}`;
}

function clearStatus(): void {
  statusBanner.textContent = "";
  statusBanner.className = "status hidden";
}

function renderTabList(): void {
  tabListEl.innerHTML = "";
  if (filteredTabs.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-tabs";
    empty.textContent = "No matching tabs";
    tabListEl.appendChild(empty);
    return;
  }

  filteredTabs.forEach((tab, idx) => {
    const li = document.createElement("li");
    li.className = idx === selectedIndex ? "tab-item selected" : "tab-item";

    const titleEl = document.createElement("div");
    titleEl.className = "tab-title";
    titleEl.textContent = tab.title;

    const hostEl = document.createElement("div");
    hostEl.className = "tab-host";
    hostEl.textContent = tab.host || tab.url;

    li.appendChild(titleEl);
    li.appendChild(hostEl);
    li.addEventListener("click", () => {
      void activateSelectedTab(idx);
    });
    tabListEl.appendChild(li);
  });

  const selectedEl = tabListEl.children[selectedIndex] as HTMLElement | undefined;
  selectedEl?.scrollIntoView({ block: "nearest" });
}

async function activateSelectedTab(index: number): Promise<void> {
  const tab = filteredTabs[index];
  if (!tab) {
    return;
  }
  try {
    await focusSwitcherTab(tab, api);
    window.close();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showStatus(`Failed to switch tab: ${msg}`, true);
  }
}

async function enterSwitcherMode(): Promise<void> {
  mode = "switcher";
  clearStatus();
  commandView.classList.add("hidden");
  switcherView.classList.remove("hidden");
  filterInput.focus();

  try {
    allTabs = await listNormalTabs(api);
    filteredTabs = filterTabs(allTabs, filterInput.value);
    selectedIndex = filteredTabs.length > 0 ? 0 : -1;
    renderTabList();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showStatus(`Failed to list tabs: ${msg}`, true);
  }
}

async function runCommand(key: string): Promise<void> {
  clearStatus();
  try {
    const result = await dispatchPrefixCommand(key, api);
    if (result.action === "close") {
      window.close();
      return;
    }
    if (result.action === "switcher") {
      await enterSwitcherMode();
      return;
    }
    showStatus(result.message, result.isError);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    showStatus(`Command failed: ${msg}`, true);
  }
}

function isQuitShortcut(e: KeyboardEvent): boolean {
  if (e.key === "Escape") {
    return true;
  }
  return e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "g";
}

document.addEventListener("keydown", (e) => {
  if (MODIFIER_KEYS.has(e.key)) {
    return;
  }

  if (isQuitShortcut(e)) {
    e.preventDefault();
    window.close();
    return;
  }

  if (mode === "command") {
    if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key.length === 1) {
      e.preventDefault();
      void runCommand(e.key);
    }
    return;
  }

  if (
    e.key === "ArrowDown" ||
    (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "n")
  ) {
    e.preventDefault();
    selectedIndex = moveSelection(selectedIndex, 1, filteredTabs.length);
    renderTabList();
    return;
  }

  if (
    e.key === "ArrowUp" ||
    (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "p")
  ) {
    e.preventDefault();
    selectedIndex = moveSelection(selectedIndex, -1, filteredTabs.length);
    renderTabList();
    return;
  }

  if (e.key === "Enter") {
    e.preventDefault();
    void activateSelectedTab(selectedIndex);
  }
});

filterInput.addEventListener("input", () => {
  filteredTabs = filterTabs(allTabs, filterInput.value);
  selectedIndex = filteredTabs.length > 0 ? 0 : -1;
  renderTabList();
});

for (const item of document.querySelectorAll<HTMLElement>(".cmd-item[data-cmd]")) {
  item.addEventListener("click", () => {
    const cmd = item.dataset.cmd;
    if (cmd) {
      void runCommand(cmd);
    }
  });
}

window.focus();
