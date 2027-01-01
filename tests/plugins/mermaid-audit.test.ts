import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { renderMermaidBlocks } from '../../src/plugins/mermaid/renderer.js';
import { parseMarkdown } from '../../src/parser/index.js';
import type { MermaidBlock } from '../../src/plugins/mermaid/detector.js';
import { processBeforeRender } from '../../src/renderer/pipeline.js';
import { initializeMermaid } from '../../src/plugins/mermaid/runtime.js';
import { createServer } from 'node:http';

describe('Mermaid audit regressions', () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ args: ['--no-sandbox'] }); });
  afterAll(async () => { await browser?.close(); });
  it('blocks external requests from the initialized diagram page', async () => {
    let requests = 0;
    const server = createServer((_request, response) => {
      requests++;
      response.writeHead(200, { 'Content-Type': 'text/plain' });
      response.end('private content');
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP listener');
    const page = await browser.newPage();
    try {
      await initializeMermaid(page);
      await expect(page.goto(`http://127.0.0.1:${address.port}/private`)).rejects.toThrow();
      expect(requests).toBe(0);
    } finally {
      await page.close();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
  it('preserves sequence parentheses and diagram metadata through the full parser', async () => {
    const blocks: MermaidBlock[] = [];
    await parseMarkdown('```mermaid {theme=dark}\nsequenceDiagram\nA->>B: page.pdf()\n```', {mermaidBlocks:blocks});
    expect(blocks[0].source).toContain('page.pdf()');
    expect(blocks[0].theme).toBe('dark');
  });
  it('retains the mindmap empty-parentheses workaround', async () => {
    const blocks: MermaidBlock[] = [];
    await parseMarkdown('```mermaid\nmindmap\n  root\n    this()\n```', {mermaidBlocks:blocks});
    expect(blocks[0].source).toContain('this&#40;&#41;');
    const result = await renderMermaidBlocks(browser, blocks, []);
    expect(result[0].svgHtml).toContain('<svg');
  });
  it('rejects actual syntax errors in strict mode', async () => {
    await expect(renderMermaidBlocks(browser, [{id:'invalid',source:'invalid diagram'}], [])).rejects.toThrow('Mermaid Syntax Error');
  });
  it('accepts auth-error labels', async () => {
    const result = await renderMermaidBlocks(browser,[{id:'valid',source:'graph TD\nA[auth-error] --> B[OK]'}],[]);
    expect(result[0].svgHtml).toContain('auth-error');
  });
  it('prints edge labels over an opaque background', async () => {
    const result = await renderMermaidBlocks(browser,[{id:'edge-label',source:'graph LR\nA[Start] -->|clear edge label| B[Finish]'}],[]);
    const page = await browser.newPage();
    try {
      await page.setContent(result[0].svgHtml);
      expect(await page.locator('.edgeLabel text').textContent()).toBe('clear edge label');
      const opacity = await page.locator('.edgeLabel rect').evaluate(rect => getComputedStyle(rect).opacity);
      expect(opacity).toBe('1');
    } finally {
      await page.close();
    }
  });
  it('keeps built-in palettes out of diagram and explicit global theme overrides', async () => {
    const blocks: MermaidBlock[] = [
      { id: 'inherited', source: 'graph TD\nA[Inherited] --> B' },
      { id: 'override', theme: 'neutral', source: 'graph TD\nA[Override] --> B' },
    ];
    const html = '<div id="inherited" class="mermaid-container"></div><div id="override" class="mermaid-container"></div>';
    const defaults = { theme: 'base' as const, themeVariables: { primaryColor: '#ff79c6', lineColor: '#6272a4' } };
    const inherited = await processBeforeRender(html, browser, blocks, [], { theme: 'dracula', mermaidDefaults: defaults });
    expect(inherited.split('id="override-svg"')[0]).toContain('#ff79c6');
    expect(inherited.split('id="override-svg"')[1]).not.toContain('#ff79c6');
    const explicit = await processBeforeRender(html, browser, blocks, [], { theme: 'dracula', mermaidDefaults: defaults, globalMermaidTheme: 'neutral' });
    expect(explicit).not.toContain('#ff79c6');
    const userVariables = await processBeforeRender(html, browser, blocks, [], {
      theme: 'dracula', mermaidDefaults: defaults, globalMermaidTheme: 'base', themeVariables: { lineColor: '#123456' },
    });
    expect(userVariables).toContain('#123456');
  });
  it('matches three alternating-theme results to their IDs with a controlled failure', async () => {
    const warnings: string[] = [];
    const result = await renderMermaidBlocks(browser,[
      {id:'first',theme:'default',source:'graph TD\nA[FirstLabel] --> B'},
      {id:'second',theme:'dark',source:'invalid SecondLabel diagram'},
      {id:'third',theme:'default',source:'graph TD\nA[ThirdLabel] --> B'},
    ],warnings,'default',undefined,undefined,5000,undefined,undefined,undefined,true);
    const byId = new Map(result.map(r=>[r.id,r.svgHtml]));
    expect(byId.get('first')).toContain('FirstLabel');
    expect(byId.get('second')).toContain('mermaid-error');
    expect(byId.get('second')).toContain('SecondLabel');
    expect(byId.get('third')).toContain('ThirdLabel');
    expect(warnings).toHaveLength(1);
  });
});
