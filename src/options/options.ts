import {
  loadStorageConfig,
  saveStorageConfig,
  validateBypassRegex,
} from "../shared/storage";

const form = document.getElementById("options-form") as HTMLFormElement;
const regexInput = document.getElementById("bypass-regex") as HTMLInputElement;
const regexFeedback = document.getElementById("regex-feedback")!;
const nonBrowserCheckbox = document.getElementById(
  "bypass-non-browser",
) as HTMLInputElement;
const saveBtn = document.getElementById("save-btn") as HTMLButtonElement;
const saveStatus = document.getElementById("save-status")!;

function updateRegexFeedback(): boolean {
  const result = validateBypassRegex(regexInput.value);
  if (result.empty) {
    regexInput.classList.remove("invalid");
    regexFeedback.textContent = "Disabled (empty)";
    regexFeedback.className = "feedback";
    saveBtn.disabled = false;
    return true;
  }
  if (result.valid) {
    regexInput.classList.remove("invalid");
    regexFeedback.textContent = "Valid regex (case-insensitive)";
    regexFeedback.className = "feedback ok";
    saveBtn.disabled = false;
    return true;
  }
  regexInput.classList.add("invalid");
  regexFeedback.textContent = `Invalid regex: ${result.error}`;
  regexFeedback.className = "feedback error";
  saveBtn.disabled = true;
  return false;
}

async function persist(): Promise<void> {
  if (!updateRegexFeedback()) {
    saveStatus.textContent = "Fix invalid regex before saving.";
    saveStatus.className = "error";
    return;
  }
  try {
    await saveStorageConfig({
      bypassTitleRegex: regexInput.value,
      bypassNonBrowser: nonBrowserCheckbox.checked,
    });
    saveStatus.textContent = "Saved";
    saveStatus.className = "";
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    saveStatus.textContent = `Save failed: ${msg}`;
    saveStatus.className = "error";
  }
}

regexInput.addEventListener("input", () => {
  saveStatus.textContent = "";
  updateRegexFeedback();
});

nonBrowserCheckbox.addEventListener("change", () => {
  saveStatus.textContent = "";
  void persist();
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  void persist();
});

async function init(): Promise<void> {
  try {
    const config = await loadStorageConfig();
    regexInput.value = config.bypassTitleRegex;
    nonBrowserCheckbox.checked = config.bypassNonBrowser;
    updateRegexFeedback();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    saveStatus.textContent = `Load failed: ${msg}`;
    saveStatus.className = "error";
  }
}

void init();
