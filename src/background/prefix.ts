/**
 * Safely invoke `chrome.action.openPopup()`, catching both synchronous throws
 * and asynchronous Promise rejections so the service worker never emits an
 * unhandled rejection.
 */
export function openPrefixPopup(
  openPopup: () => Promise<void>,
  warn: (msg: string, err: unknown) => void = (msg, err) =>
    console.warn(msg, err),
): void {
  try {
    void Promise.resolve(openPopup()).catch((err) => {
      warn("openPopup failed:", err);
    });
  } catch (err) {
    warn("openPopup failed:", err);
  }
}
