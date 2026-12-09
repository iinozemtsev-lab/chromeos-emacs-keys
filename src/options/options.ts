import {
  loadStorageConfig,
  matchBypassUrl,
  parseBypassUrlPatterns,
  saveStorageConfig,
} from "../shared/storage";

const form = document.getElementById("options-form") as HTMLFormElement;
const patternsInput = document.getElementById(
  "bypass-patterns",
) as HTMLTextAreaElement;
const patternsFeedback = document.getElementById("patterns-feedback")!;
const testUrlInput = document.getElementById("test-url") as HTMLInputElement;
const testUrlResult = document.getElementById("test-url-result")!;
const nonBrowserCheckbox = document.getElementById(
  "bypass-non-browser",
) as HTMLInputElement;
const saveBtn = document.getElementById("save-btn") as HTMLButtonElement;
const saveStatus = document.getElementById("save-status")!;

function updateTestUrlResult(
  patterns: ReturnType<typeof parseBypassUrlPatterns>["patterns"],
): void {
  const url = testUrlInput.value.trim();
  if (!url) {
    testUrlResult.textContent = "Enter a URL to test against the patterns above";
    testUrlResult.className = "feedback";
    return;
  }
  const matched = matchBypassUrl(url, patterns);
  if (matched) {
    testUrlResult.textContent = `Bypassed — matched line ${matched.lineNumber}: ${matched.raw}`;
    testUrlResult.className = "feedback ok";
  } else {
    testUrlResult.textContent = "Not bypassed — Emacs keys active";
    testUrlResult.className = "feedback";
  }
}

function updatePatternsFeedback(): boolean {
  const parsed = parseBypassUrlPatterns(patternsInput.value);
  updateTestUrlResult(parsed.patterns);

  if (parsed.errors.length > 0) {
    patternsInput.classList.add("invalid");
    patternsFeedback.textContent = parsed.errors
      .map((err) => `Line ${err.lineNumber}: ${err.error}`)
      .join("\n");
    patternsFeedback.className = "feedback error";
    saveBtn.disabled = true;
    return false;
  }

  patternsInput.classList.remove("invalid");
  if (parsed.patterns.length === 0) {
    patternsFeedback.textContent =
      "No active patterns (all browser URLs use Emacs keys)";
    patternsFeedback.className = "feedback";
  } else {
    const count = parsed.patterns.length;
    patternsFeedback.textContent = `${count} pattern${count === 1 ? "" : "s"} active (case-insensitive substring match)`;
    patternsFeedback.className = "feedback ok";
  }
  saveBtn.disabled = false;
  return true;
}

async function persist(): Promise<void> {
  if (!updatePatternsFeedback()) {
    saveStatus.textContent = "Fix invalid pattern(s) before saving.";
    saveStatus.className = "error";
    return;
  }
  try {
    await saveStorageConfig({
      bypassUrlPatterns: patternsInput.value,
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

patternsInput.addEventListener("input", () => {
  saveStatus.textContent = "";
  updatePatternsFeedback();
});

testUrlInput.addEventListener("input", () => {
  const parsed = parseBypassUrlPatterns(patternsInput.value);
  updateTestUrlResult(parsed.patterns);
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
    patternsInput.value = config.bypassUrlPatterns;
    nonBrowserCheckbox.checked = config.bypassNonBrowser;
    updatePatternsFeedback();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    saveStatus.textContent = `Load failed: ${msg}`;
    saveStatus.className = "error";
  }
}

void init();
