import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import type { Browser } from 'playwright-core';
const launch = vi.hoisted(() => vi.fn());
vi.mock('../../src/pdf/browser.js', () => ({ getBrowser: launch }));
function browser() {
  const events = new EventEmitter();
  let connected = true;
  return Object.assign(events, {
    isConnected: () => connected,
    close: vi.fn(async () => { connected = false; events.emit('disconnected'); }),
  }) as unknown as Browser;
}
beforeEach(() => { vi.resetModules(); launch.mockReset(); });
describe('browser manager lifecycle', () => {
  it('retries after failed launch', async () => {
    const {globalBrowserManager: manager} = await import('../../src/core/browser-manager.js');
    const b = browser();
    launch.mockRejectedValueOnce(new Error('launch failed')).mockResolvedValueOnce(b);
    await expect(manager.acquireBrowser()).rejects.toThrow('launch failed');
    await expect(manager.acquireBrowser()).resolves.toBe(b);
    await manager.forceClose();
  });
  it('shares a concurrent launch and relaunches after disconnect', async () => {
    const {globalBrowserManager: manager} = await import('../../src/core/browser-manager.js');
    const b = browser(), next = browser();
    launch.mockResolvedValueOnce(b).mockResolvedValueOnce(next);
    expect(await Promise.all([manager.acquireBrowser(), manager.acquireBrowser()])).toEqual([b,b]);
    expect(launch).toHaveBeenCalledTimes(1);
    await b.close();
    await expect(manager.acquireBrowser()).resolves.toBe(next);
    await manager.forceClose();
  });
  it('closes a browser that finishes launching during shutdown', async () => {
    const {globalBrowserManager: manager} = await import('../../src/core/browser-manager.js');
    const b = browser();
    let finish!: (value: Browser) => void;
    launch.mockReturnValue(new Promise<Browser>(resolve => { finish = resolve; }));
    const pending = manager.acquireBrowser();
    const observed = pending.catch(error => error);
    const closing = manager.forceClose();
    finish(b);
    await closing;
    expect(await observed).toBeInstanceOf(Error);
    expect(b.close).toHaveBeenCalledTimes(1);
    expect(b.isConnected()).toBe(false);
  });
});
