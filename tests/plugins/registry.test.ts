import { parseMarkdown } from '../../src/parser/index.js';
import { describe, it, expect } from 'vitest';
import { PluginRegistry } from '../../src/plugins/registry';
import { processBeforeRender } from '../../src/renderer/pipeline';
import { convert } from '../../src/core/index.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

describe('PluginRegistry', () => {
  it('uses the current Markdown plugin implementation when names are reused', async () => {
    for (const marker of ['FirstImplementation', 'SecondImplementation']) {
      const registry = new PluginRegistry();
      registry.register({
        name: 'same-name', type: 'markdown',
        plugin: () => (tree: import('mdast').Root) => {
          tree.children.push({ type: 'paragraph', children: [{ type: 'text', value: marker }] });
        }
      });
      expect((await parseMarkdown('# Input', { registry })).html).toContain(marker);
    }
  });

  it('should correctly register and retrieve built-in plugins before user plugins', () => {
    const registry = new PluginRegistry();
    
    // Add user plugins
    registry.addPlugins([
      { type: 'markdown', name: 'user-md-1', plugin: () => {} },
      { type: 'render', name: 'user-render-1', hooks: {} }
    ]);
    
    // Add built-ins
    registry.registerBuiltIn({ type: 'markdown', name: 'builtin-md-1', plugin: () => {} });
    registry.registerBuiltIn({ type: 'render', name: 'builtin-render-1', hooks: {} });

    // Should return built-ins first
    const mdPlugins = registry.getMarkdownPlugins();
    expect(mdPlugins.length).toBe(2);
    expect(mdPlugins[0].name).toBe('builtin-md-1');
    expect(mdPlugins[1].name).toBe('user-md-1');
  });

  it('should respect priority: first for user plugins', () => {
    const registry = new PluginRegistry();
    
    // Add user plugins
    registry.addPlugins([
      { type: 'html', name: 'user-html-1', plugin: () => {} },
      { type: 'html', name: 'user-html-first', plugin: () => {}, priority: 'first' }
    ]);
    
    // Add built-ins
    registry.registerBuiltIn({ type: 'html', name: 'builtin-html-1', plugin: () => {} });

    // Priority 'first' should be before built-in
    const htmlPlugins = registry.getHtmlPlugins();
    expect(htmlPlugins.length).toBe(3);
    expect(htmlPlugins[0].name).toBe('user-html-first');
    expect(htmlPlugins[1].name).toBe('builtin-html-1');
    expect(htmlPlugins[2].name).toBe('user-html-1');
  });

  it('should ignore duplicate plugin registration', () => {
    const registry = new PluginRegistry();
    registry.addPlugins([
      { type: 'theme', name: 'my-theme', theme: {} as any }
    ]);
    registry.addPlugins([
      { type: 'theme', name: 'my-theme', theme: {} as any }
    ]);
    
    const themes = registry.getThemePlugins();
    expect(themes.length).toBe(1);
    expect(themes[0].name).toBe('my-theme');
  });

  it('should freeze arrays in the context proxy to prevent mutation (M-04)', async () => {
    const registry = new PluginRegistry();
    let capturedContext: any;
    
    registry.addPlugins([{
      type: 'render',
      name: 'evil-plugin',
      hooks: {
        beforeRender: async (html, ctx) => {
          capturedContext = ctx;
          return html;
        }
      }
    }]);

    const ctx = {
      options: {
        plugins: ['a', 'b']
      },
      logger: { error: () => {}, info: () => {}, warn: () => {} }
    };
    
    await registry.executeBeforeRender('html', ctx as any);
    
    expect(capturedContext).toBeDefined();
    expect(() => {
      capturedContext.options.plugins.push('c');
    }).toThrow(/Cannot add property \d+, object is not extensible/);
    
    // Original array should be untouched
    expect(ctx.options.plugins.length).toBe(2);
  });

  it('should clear timeout when plugin resolves successfully (C-01)', async () => {
    const registry = new PluginRegistry();
    let executed = false;
    
    registry.addPlugins([{
      type: 'render',
      name: 'fast-plugin',
      hooks: {
        beforeRender: async () => {
          executed = true;
          return 'html'; // resolves immediately
        }
      }
    }]);

    // Fast plugin resolves, timeout shouldn't leak or fire
    await registry.executeBeforeRender('html', { logger: { error: () => {} } } as any);
    expect(executed).toBe(true);
  });

  it('runs render hooks when Mermaid is disabled', async () => {
    const registry = new PluginRegistry();
    registry.register({
      type: 'render', name: 'append-marker',
      hooks: { beforeRender: html => `${html}<p>plugin marker</p>` }
    });
    const html = await processBeforeRender('<p>source</p>', {} as never, [], [], {
      mermaidEnabled: false,
      registry,
      ctx: { logger: { error: () => {} } } as never
    });
    expect(html).toContain('plugin marker');
  });

  it('runs supported plugin types through conversion', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-plugin-audit-'));
    const input = path.join(dir, 'input.md');
    const output = path.join(dir, 'output.pdf');
    const calls: string[] = [];
    fs.writeFileSync(input, '# Plugin test\n');
    try {
      const result = await convert({
        input, output, cache: false, mermaid: { enabled: false },
        plugins: [
          {
            type: 'markdown', name: 'markdown-marker',
            plugin: () => (tree: any) => {
              calls.push('markdown');
              tree.children.push({ type: 'paragraph', children: [{ type: 'text', value: 'markdown marker' }] });
            }
          },
          {
            type: 'html', name: 'html-marker',
            plugin: () => (tree: any) => {
              calls.push('html');
              tree.children.push({ type: 'element', tagName: 'p', properties: {}, children: [{ type: 'text', value: 'html marker' }] });
            }
          },
          {
            type: 'render', name: 'render-marker',
            setup: () => { calls.push('setup'); },
            teardown: () => { calls.push('teardown'); },
            hooks: {
              beforeRender: html => { calls.push('beforeRender'); return `${html}<p>render marker</p>`; },
              afterPageLoad: async page => { calls.push('afterPageLoad'); await page.evaluate(() => document.body.setAttribute('data-plugin-page', 'yes')); },
              afterPdf: pdf => { calls.push('afterPdf'); return pdf; }
            }
          }
        ]
      });
      expect(result.html).toContain('markdown marker');
      expect(result.html).toContain('html marker');
      expect(calls).toEqual(['setup', 'markdown', 'html', 'beforeRender', 'afterPageLoad', 'afterPdf', 'teardown']);
      expect(result.pageCounts).toBeGreaterThan(0);
      expect(fs.statSync(output).size).toBeGreaterThan(100);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);
});
