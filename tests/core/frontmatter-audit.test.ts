import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { load } from 'js-yaml';
import { convert } from '../../src/core/index.js';
import { parseFrontmatter } from '../../src/parser/frontmatter.js';

vi.mock('js-yaml', { spy: true });

describe('frontmatter YAML security', () => {
  it('preserves ordinary YAML metadata and explicit JSON frontmatter', () => {
    const yaml = parseFrontmatter('---\ndate: 2026-12-25\noriginal: &note\n  title: Example\ncopy: *note\n---\nBody');
    expect(yaml.data).toEqual({
      date: new Date('2026-12-25T00:00:00.000Z'),
      original: { title: 'Example' },
      copy: { title: 'Example' },
    });
    expect(yaml.content).toBe('Body');
    expect(parseFrontmatter('---json\n{"title":"Example"}\n---\nBody').data).toEqual({ title: 'Example' });
  });

  it.each(['', 'yaml', 'YML'])('uses the direct YAML parser for delimiter --- %s', async language => {
    vi.mocked(load).mockClear();
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'md2pdf-frontmatter-'));
    try {
      const input = path.join(directory, 'input.md');
      await fs.writeFile(input, `---${language}\npublish: false\n---\n# Skipped document`);
      await expect(convert({ input, output: path.join(directory, 'output.pdf'), cache: false }))
        .rejects.toMatchObject({ code: 'ERR_PUBLISH_SKIPPED' });
      expect(load).toHaveBeenCalledWith(expect.stringContaining('publish: false'));
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });
});
