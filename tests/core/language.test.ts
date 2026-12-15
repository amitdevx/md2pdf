import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { injectMetadata } from '../../src/pdf/metadata.js';
import { renderHtmlTemplate } from '../../src/renderer/index.js';

describe('document language', () => {
  it('writes a language-only metadata update into the saved PDF', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'md2pdf-language-'));
    try {
      const file = path.join(directory, 'output.pdf');
      const initial = await PDFDocument.create();
      initial.addPage().drawText('LANGUAGE_ONLY_TOKEN');
      await fs.writeFile(file, await initial.save());
      expect(await injectMetadata(file, { lang: 'fr-FR' })).toBe(1);
      const written = await PDFDocument.load(await fs.readFile(file));
      expect(written.catalog.lookup(PDFName.of('Lang'), PDFString).decodeText()).toBe('fr-FR');
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  });

  it('preserves the HTML default and escapes an explicitly supplied language', async () => {
    expect(await renderHtmlTemplate('<p>Body</p>')).toContain('<html lang="en">');
    expect(await renderHtmlTemplate('<p>Body</p>', 'Title', { lang: 'fr-FR' })).toContain('<html lang="fr-FR">');
    const html = await renderHtmlTemplate('<p>Body</p>', 'Title', { lang: 'fr" onload="alert(1)' });
    expect(html).toContain('<html lang="fr&quot; onload=&quot;alert(1)">');
    expect(html).not.toContain('lang="fr" onload=');
  });
});
