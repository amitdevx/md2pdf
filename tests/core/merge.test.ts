import { expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { PDFDocument } from 'pdf-lib';
import { mergePDFs } from '../../src/features/merge.js';

it('fails without publishing an incomplete merge when an intermediate PDF is missing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-missing-part-'));
  try {
    const doc = await PDFDocument.create();
    doc.addPage().drawText('Existing chapter');
    const part = path.join(dir, 'first.pdf');
    const destination = path.join(dir, 'merged.pdf');
    fs.writeFileSync(part, await doc.save());
    await expect(mergePDFs([part, path.join(dir, 'missing.pdf')], destination)).rejects.toMatchObject({ code: 'ENOENT' });
    expect(fs.existsSync(destination)).toBe(false);
    await expect(mergePDFs([], destination)).rejects.toThrow(/no publishable inputs/i);
    expect(fs.existsSync(destination)).toBe(false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
