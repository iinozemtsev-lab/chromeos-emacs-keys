export const KEEPALIVE_INTERVAL_MS = 20_000;
export const KEEPALIVE_ALARM_NAME = "emacs-keys-keepalive-watchdog";

export class KeepaliveManager {
  private active = false;
  private timer: ReturnType<typeof setInterval> | null = null;

  start(): void {
    this.active = true;
    this.ensureInterval();
    chrome.alarms.create(KEEPALIVE_ALARM_NAME, { periodInMinutes: 1 });
  }

  stop(): void {
    this.active = false;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    chrome.alarms.clear(KEEPALIVE_ALARM_NAME);
  }

  handleAlarm(alarm: chrome.alarms.Alarm): void {
    if (alarm.name !== KEEPALIVE_ALARM_NAME || !this.active) {
      return;
    }
    this.ensureInterval();
    this.ping();
  }

  private ensureInterval(): void {
    if (this.timer !== null) {
      return;
    }
    this.timer = setInterval(() => {
      if (this.active) {
        this.ping();
      }
    }, KEEPALIVE_INTERVAL_MS);
  }

  private ping(): void {
    chrome.runtime.getPlatformInfo(() => {
      void chrome.runtime.lastError;
    });
  }
}
