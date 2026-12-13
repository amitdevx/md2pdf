import type { Browser } from 'playwright-core';
import { getBrowser } from '../pdf/browser.js';

class BrowserManager {
  private browser: Browser | null = null;
  private browserPromise: Promise<Browser> | null = null;
  private activeJobCount = 0;
  private closing: Promise<void> | null = null;
  private generation = 0;
  private idleTimer: NodeJS.Timeout | null = null;
  private readonly IDLE_TIMEOUT_MS = 30_000;

  async acquireBrowser(): Promise<Browser> {
    if (this.closing) await this.closing;
    this.activeJobCount++;
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }

    if (this.browser && this.browser.isConnected()) {
      return this.browser;
    }

    if (!this.browserPromise) {
      const generation = this.generation;
      const pending = getBrowser().then(async browser => {
        if (generation !== this.generation) {
          await browser.close();
          throw new Error('Browser launch cancelled by shutdown');
        }
        this.browser = browser;
        browser.on('disconnected', () => {
          if (this.browser === browser) this.browser = null;
        });
        return browser;
      });
      this.browserPromise = pending;
      // Clear only this launch; an older completion must not clear a newer one.
      void pending.then(() => {
        if (this.browserPromise === pending) this.browserPromise = null;
      }, () => {
        if (this.browserPromise === pending) this.browserPromise = null;
      });
    }
    try {
      return await this.browserPromise;
    } catch (error) {
      this.activeJobCount = Math.max(0, this.activeJobCount - 1);
      throw error;
    }
  }

  releaseBrowser(): void {
    this.activeJobCount = Math.max(0, this.activeJobCount - 1);
    if (this.activeJobCount === 0) {
      if (this.idleTimer) clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(async () => {
        if (this.browser?.isConnected() && this.activeJobCount === 0) {
          await this.browser.close();
          this.browser = null;
        }
      }, this.IDLE_TIMEOUT_MS);
      this.idleTimer.unref();
    }
  }

  async forceClose(): Promise<void> {
    if (this.closing) return this.closing;
    this.generation++;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
    const pending = this.browserPromise;
    this.closing = (async () => {
      if (pending) await pending.catch(() => {});
      const browser = this.browser;
      this.browser = null;
      if (browser?.isConnected()) await browser.close();
      this.activeJobCount = 0;
    })();
    try {
      await this.closing;
    } finally {
      this.closing = null;
    }
  }
}

export const globalBrowserManager = new BrowserManager();
