import { describe, it, expect } from 'vitest';
import { parseMarkdown } from '../../src/parser/index.js';

describe('full Markdown pipeline regressions', () => {
  it('preserves highlight text and markup while removing scripts', async () => {
    const result = await parseMarkdown('==highlighted==\n\n<script>alert(1)</script>');
    expect(result.html).toContain('<mark>highlighted</mark>');
    expect(result.html).not.toContain('<script>');
  });
  it('keeps an untitled callout body separate from the default title', async () => {
    const result = await parseMarkdown('> [!NOTE]\n> Complete body.');
    expect(result.html).toContain('callout-title-text">Note</span>');
    expect(result.html).toContain('<p>Complete body.</p>');
  });
  it('resolves repeated wiki targets consistently without changing duplicate headings', async () => {
    const result = await parseMarkdown('# Target\n\n# Target\n\n[[Target]] [[Target]]', { obsidian: { resolveLinks: true } });
    expect(result.html.match(/href="#target"/g)).toHaveLength(2);
    expect(result.html).toContain('id="target-1"');
  });
});
