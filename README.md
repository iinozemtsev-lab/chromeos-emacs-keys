# chromeos-emacs-keys

System-wide ChromeOS Manifest V3 IME extension providing Emacs keybindings on `us(dvorak-alt-intl)`.

## Features (Wave 1)

- **22 Emacs bindings** on `us(dvorak-alt-intl)` (`C-d`, `C-h`, `M-d`, `C-a`, `C-e`, `C-f`, `C-b`, `M-f`, `M-b`, `C-p`, `C-n`, `C-k`, `C-y`, `C-w`, `M-w`, `C-/`, `C-g`, `M-S-,`, `M-S-.`, `C-m`, `M-C-f`, `M-C-a`).
- **Context-aware**: skips text-editing translations when no text input is focused (`contextID === 0`), while preserving browser shortcuts (`M-C-f` -> `C-f`, `M-C-a` -> `C-a`).
- **Configurable bypass**: window-title regex (`bypassTitleRegex`) and non-browser window bypass (`bypassNonBrowser`, default `true` for Crostini/Linux apps).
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
