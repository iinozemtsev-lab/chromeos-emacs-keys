# chromeos-emacs-keys

System-wide ChromeOS Manifest V3 IME extension providing Emacs keybindings on `us(dvorak-alt-intl)`.

## Features (v0.2)

- **23 Emacs bindings** on `us(dvorak-alt-intl)` (`C-Space`, `C-d`, `C-h`, `M-d`, `C-a`, `C-e`, `C-f`, `C-b`, `M-f`, `M-b`, `C-p`, `C-n`, `C-k`, `C-y`, `C-w`, `M-w`, `C-/`, `C-g`, `M-S-,`, `M-S-.`, `C-m`, `M-C-f`, `M-C-a`), using physical US-QWERTY `code` <-> US-Dvorak mapping to bypass ChromeOS's double-Dvorak `Ctrl` bug.
- **Mark Mode (`C-Space`)**: set a selection mark with `C-Space`, extend the selection using navigation bindings (`C-f`, `C-b`, `M-f`, `M-b`, `C-a`, `C-e`, `C-p`, `C-n`, `M-S-,`, `M-S-.`), act on the selected region (`C-w` cut, `M-w` copy, or other edit commands), or cancel cleanly with `C-g` (collapses the selection without blurring the text field). Note: ChromeOS binds `Ctrl+Space` to input-method switching by default — open the ChromeOS **Shortcuts** app and move input-method switching to e.g. `Super+Space` so `C-Space` is delivered to the IME.
- **`C-S-x` prefix popup**: registered via Chrome extension commands (`_execute_action` -> `Ctrl+Shift+X`), so it works globally in Chrome even when no text field is focused and can be customized at `chrome://extensions/shortcuts`:
  - **Native Split View**: `3` (split tab), `1` (unsplit, keep this pane), `0` (unsplit, keep other pane), `o` (other pane / next browser window).
  - **Filterable tab switcher (`b`)**: filter open browser tabs by title or host (`C-n`/`C-p`, `Enter`, `C-g`).
  - **Close active tab (`k`)**.
- **Context-aware**: skips text-editing translations when no text input is focused (`contextID === 0`), while preserving browser shortcuts (`M-C-f` -> `C-f`, `M-C-a` -> `C-a`).
- **Options UI & configurable bypass**: configure multiline URL bypass patterns (`bypassUrlPatterns`, one case-insensitive regex per line with `#` comments and substring inclusion matching), test URLs live in the Options page, and toggle non-browser / Crostini window auto-bypass (`bypassNonBrowser`, default `true`).
- **MV3 service worker keepalive**: 20s `getPlatformInfo()` heartbeat + 1-minute `chrome.alarms` watchdog while the IME is active.

## Local Build

Requires Node 22+:

```bash
npm ci
npx tsc --noEmit
npm test
npm run build
```

`npm run build` outputs the unpacked extension into `dist/` (without a `"key"` field in `dist/manifest.json`).

Run Python tests for `scripts/patch-key.py`:

```bash
python3 -m unittest discover -s tests -p '*_test.py'
```

## Out-of-Band Extension Key Injection (`scripts/patch-key.py`)

If you want a stable extension ID across unpacked reloads, keep your base64 public key (DER format, no PEM headers) in a local file outside the repo and inject it into a copy of `dist/` or a release `.zip`:

```bash
python3 scripts/patch-key.py --dir dist --key-file ~/.config/chromeos-emacs-keys.key --out /tmp/emacs-keys-unpacked --force
```

Or from a downloaded release zip:

```bash
python3 scripts/patch-key.py --zip chromeos-emacs-keys-v0.1.0.zip --key-file ~/.config/chromeos-emacs-keys.key --out /tmp/emacs-keys-unpacked --force
```

Never commit your `"key"` field into `manifest.json`.

## Installing on ChromeOS

1. Open `chrome://extensions` in Chrome on ChromeOS.
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select `dist/` (or `/tmp/emacs-keys-unpacked` if patched with `scripts/patch-key.py`).
4. Open ChromeOS **Settings** -> **Device** -> **Keyboard and inputs** (or **Inputs**) -> **Input methods** -> **Add input methods**.
5. Enable **Emacs Keys (Dvorak Alt-Intl)** (`English (US)`).
6. Switch to **Emacs Keys (Dvorak Alt-Intl)** from the shelf input-method indicator (or `Ctrl+Space` / `Ctrl+Shift+Space`).
