/**
 * Decide `isBypassed` when no browser window is focused (`!win || !win.focused || win.id === WINDOW_ID_NONE`).
 * While the extension's own popup holds focus (`popupOpen === true`), preserve `currentBypassed`
 * so opening the `C-S-x` popup does not stick `isBypassed = true` after the popup closes.
 */
export function resolveNonBrowserBypass(
  currentBypassed: boolean,
  popupOpen: boolean,
  bypassNonBrowser: boolean,
): boolean {
  return popupOpen ? currentBypassed : bypassNonBrowser;
}
