import { describe, it, expect } from 'vitest';
import { parseMarkdown } from '../../src/parser/index.js';

describe('Markdown Parser', () => {
  it('should parse basic markdown into html', async () => {
    const markdown = '# Hello World\nThis is a test.';
    const { html } = await parseMarkdown(markdown);
    
    expect(html).toContain('<h1');
    expect(html).toContain('Hello World</h1>');
    expect(html).toContain('<p>This is a test.</p>');
  });

  it('should parse tables', async () => {
    const markdown = '| Col 1 | Col 2 |\n|---|---|\n| A | B |';
    const { html } = await parseMarkdown(markdown);
    
    expect(html).toContain('<table>');
    expect(html).toContain('<th>Col 1</th>');
    expect(html).toContain('<td>A</td>');
  });

  it('should format code blocks correctly', async () => {
    const markdown = '```javascript\nconst a = 1;\n```';
    const { html } = await parseMarkdown(markdown);
    
    expect(html).toContain('class="shiki github-light"');
    expect(html).toContain('const</span>');
  });

  it('should parse pagebreaks', async () => {
    const markdown = '# Hello\n<!-- pagebreak -->\n# World';
    const { html } = await parseMarkdown(markdown, { pageBreaks: { h1NewPage: true } });
    
    // First H1 should not have page break
    expect(html).toContain('<h1 id="hello">Hello</h1>');
    
    // Second H1 should have page break
    expect(html).toContain('class="md2pdf-page-break-before" id="world">World</h1>');
    
    // Manual page break
    expect(html).toContain('<div class="md2pdf-page-break" style="page-break-before: always;"></div>');
  });

  it('should parse Obsidian wiki links', async () => {
    const markdown = '[[Page Name]] and [[Page Name|Alias]]';
    const { html } = await parseMarkdown(markdown);
    
    expect(html).toContain('<a class="wiki-link" data-target="Page Name" data-unresolved="true">Page Name</a>');
    expect(html).toContain('<a class="wiki-link" data-target="Page Name" data-unresolved="true">Alias</a>');
  });

  it('should parse Obsidian callouts', async () => {
    const markdown = '> [!WARNING] Custom Title\n> Body text';
    const { html } = await parseMarkdown(markdown);
    
    expect(html).toContain('<div class="callout" data-type="warning">');
    expect(html).toContain('<span class="callout-title-text">Custom Title</span>');
    expect(html).toContain('Body text');
  });

  it('should parse Obsidian tags', async () => {
    const markdown = 'This is a #tag and #nested/tag.';
    const { html } = await parseMarkdown(markdown);
    
    expect(html).toContain('<span class="tag">#tag</span>');
    expect(html).toContain('<span class="tag">#nested/tag</span>');
  });
});

import { resolveObsidianEmbeds } from '../../src/plugins/obsidian/embeds.js';
import path from 'node:path';

describe('Obsidian Embeds Resolver', () => {
  it('should detect circular dependencies and not crash', async () => {
    const fixtureDir = path.resolve(process.cwd(), 'tests/fixtures');
    const markdown = '![[vault/circular-1.md]]';
    const resolved = await resolveObsidianEmbeds(markdown, fixtureDir, undefined, path.join(fixtureDir, 'test.md'));
    
    expect(resolved).toContain('Circular reference to');
  });

  it('should correctly transclude notes', async () => {
    const fixtureDir = path.resolve(process.cwd(), 'tests/fixtures');
    const markdown = '![[vault/embedded-note.md]]';
    const resolved = await resolveObsidianEmbeds(markdown, fixtureDir, undefined, path.join(fixtureDir, 'test.md'));
    
    expect(resolved).toContain('This note is embedded.');
  });

  it('transcludes only the referenced block', async () => {
    const fixtureDir = path.resolve(process.cwd(), 'tests/fixtures');
    const resolved = await resolveObsidianEmbeds('![[vault/embedded-note.md#^block-id]]', fixtureDir, undefined, path.join(fixtureDir, 'test.md'));

    expect(resolved).toContain('Here is a block.');
    expect(resolved).not.toContain('This note is embedded.');
    expect(resolved).not.toContain('Inner Section');
    expect(resolved).not.toContain('And another block.');
    expect(resolved).not.toContain('^block-id');
  });
});
