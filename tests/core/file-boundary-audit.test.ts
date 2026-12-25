import { pdfFileResolver } from '../../src/pdf/index.js';
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { convert } from '../../src/core/index.js';
import { execFileSync } from 'node:child_process';
import { extractPdfText } from '../helpers/pdf.js';

describe('local image file boundary', () => {
  it('allows an in-root image and blocks sibling, traversal, and symlink targets', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-boundary-'));
    try {
      const allowed = path.join(root, 'workspace');
      const sibling = path.join(root, 'workspace-evil');
      fs.mkdirSync(allowed);
      fs.mkdirSync(sibling);
      const safeSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="green"/></svg>';
      const secretSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>';
      fs.writeFileSync(path.join(allowed, 'safe.svg'), safeSvg);
      fs.writeFileSync(path.join(sibling, 'secret.svg'), secretSvg);
      fs.writeFileSync(path.join(root, 'traversal.svg'), secretSvg);
      // Directory junctions exercise real Windows path redirection without admin-only file symlinks.
      fs.symlinkSync(sibling, path.join(allowed, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
      expect(fs.realpathSync(path.join(allowed, 'link', 'secret.svg'))).toBe(fs.realpathSync(path.join(sibling, 'secret.svg')));

      const input = path.join(allowed, 'input.md');
      // Exercise the renderer's file route policy separately from Markdown image preprocessing.
      const resolveFile = pdfFileResolver(input);
      expect(resolveFile(path.join(allowed, 'safe.svg'))).toBe(fs.realpathSync(path.join(allowed, 'safe.svg')));
      const secret = path.join(sibling, 'secret.svg');
      expect(resolveFile(secret)).toBeUndefined();
      expect(resolveFile(path.join(allowed, '..', 'traversal.svg'))).toBeUndefined();
      expect(resolveFile(path.join(allowed, 'link', 'secret.svg'))).toBeUndefined();
      expect(pdfFileResolver(input, sibling)(secret)).toBe(fs.realpathSync(secret));

      fs.writeFileSync(input, [
        '![Allowed](safe.svg)',
        '![Sibling](../workspace-evil/secret.svg)',
        '![Traversal](../traversal.svg)',
        '![Symlink](link/secret.svg)'
      ].join('\n\n'));
      const result = await convert({ input, output: path.join(allowed, 'output.pdf'), cache: false });
      expect(result.pageCounts).toBeGreaterThan(0);
      expect(result.warnings.filter(w => w.startsWith('Security block:'))).toHaveLength(3);
      expect(result.html).toContain(Buffer.from(safeSvg).toString('base64'));
      expect(result.html).not.toContain(Buffer.from(secretSvg).toString('base64'));
      for (const label of ['Sibling', 'Traversal', 'Symlink']) {
        expect(result.html).toContain(`[Blocked image: ${label}]`);
        expect(extractPdfText(path.join(allowed, 'output.pdf'))).toContain(`[Blocked image: ${label}]`);
      }
      const ppm = execFileSync('pdftoppm', ['-singlefile', '-r', '72', path.join(allowed, 'output.pdf')], { maxBuffer: 8 * 1024 * 1024 });
      const header = ppm.subarray(0, 100).toString('ascii').match(/^P6\s+\d+\s+\d+\s+255\s/);
      expect(header).not.toBeNull();
      let green = 0;
      let red = 0;
      for (let i = header![0].length; i + 2 < ppm.length; i += 3) {
        if (ppm[i] < 30 && ppm[i + 1] > 80 && ppm[i + 2] < 30) green++;
        if (ppm[i] > 200 && ppm[i + 1] < 30 && ppm[i + 2] < 30) red++;
      }
      expect(green).toBeGreaterThan(20);
      expect(red).toBe(0);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }, 120000);
});
