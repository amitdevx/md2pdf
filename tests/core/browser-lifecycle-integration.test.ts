import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { globalBrowserManager as manager } from '../../src/core/browser-manager.js';
import { extractPdfText, inspectPdf } from '../helpers/pdf.js';

const root = process.env.MD2PDF_TEST_ARTIFACTS
  ? path.resolve(process.env.MD2PDF_TEST_ARTIFACTS, 'browser-lifecycle')
  : fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-browser-live-'));
fs.mkdirSync(root, { recursive: true });
const originalBrowser = process.env.MD2PDF_BROWSER;
afterAll(async () => {
  await manager.forceClose();
  if (originalBrowser === undefined) delete process.env.MD2PDF_BROWSER;
  else process.env.MD2PDF_BROWSER = originalBrowser;
  if (!process.env.MD2PDF_TEST_ARTIFACTS) fs.rmSync(root, { recursive: true, force: true });
});

describe('real browser lifecycle', () => {
  it('recovers from a real missing executable, shares concurrent acquisition and relaunches after disconnect', async () => {
    await manager.forceClose();
    process.env.MD2PDF_BROWSER = path.join(root, 'missing-browser');
    await expect(manager.acquireBrowser()).rejects.toThrow(/not found/i);
    process.env.MD2PDF_BROWSER = chromium.executablePath();
    const [first, concurrent] = await Promise.all([manager.acquireBrowser(), manager.acquireBrowser()]);
    expect(first).toBe(concurrent);
    const page = await first.newPage();
    await page.setContent('<h1>RECOVERY_FIRST_TOKEN</h1>');
    await page.pdf({ path: path.join(root, 'first.pdf') });
    await first.close();
    const next = await manager.acquireBrowser();
    expect(next).not.toBe(first);
    const nextPage = await next.newPage();
    await nextPage.setContent('<h1>RECOVERY_SECOND_TOKEN</h1>');
    await nextPage.pdf({ path: path.join(root, 'second.pdf') });
    for (const [file, marker] of [['first.pdf', 'RECOVERY_FIRST_TOKEN'], ['second.pdf', 'RECOVERY_SECOND_TOKEN']]) {
      const output = path.join(root, file);
      expect((await inspectPdf(output)).pageCount).toBe(1);
      expect(extractPdfText(output)).toContain(marker);
    }
    await manager.forceClose();
    expect(next.isConnected()).toBe(false);
  }, 90000);

  it('cleans up an actual browser launch interrupted by shutdown and permits a subsequent acquisition', async () => {
    await manager.forceClose();
    process.env.MD2PDF_BROWSER = chromium.executablePath();
    const pending = manager.acquireBrowser();
    const observed = pending.catch(error => error);
    await manager.forceClose();
    expect(await observed).toBeInstanceOf(Error);
    const browser = await manager.acquireBrowser();
    expect(browser.isConnected()).toBe(true);
    await manager.forceClose();
    expect(browser.isConnected()).toBe(false);
  }, 90000);
});
