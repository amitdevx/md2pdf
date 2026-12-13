import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { renderMermaidBlocks } from '../../src/plugins/mermaid/renderer.js';
import { parseMarkdown } from '../../src/parser/index.js';
import type { MermaidBlock } from '../../src/plugins/mermaid/detector.js';

describe('Mermaid audit regressions', () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ args: ['--no-sandbox'] }); });
  afterAll(async () => { await browser?.close(); });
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
    expect(result[0].svgHtml).toContain('.edgeLabel rect{opacity:1!important;}');
    expect(result[0].svgHtml).toContain('clear edge label');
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
