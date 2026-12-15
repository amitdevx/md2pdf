import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { convert } from '../../src/core/index.js';

describe('local image file boundary', () => {
  it.skipIf(process.platform === 'win32')('allows an in-root image and blocks sibling, traversal, and symlink targets', async () => {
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
      fs.symlinkSync(path.join(sibling, 'secret.svg'), path.join(allowed, 'link.svg'));
      expect(fs.realpathSync(path.join(allowed, 'link.svg'))).toBe(fs.realpathSync(path.join(sibling, 'secret.svg')));

      const input = path.join(allowed, 'input.md');
      fs.writeFileSync(input, [
        '![Allowed](safe.svg)',
        '![Sibling](../workspace-evil/secret.svg)',
        '![Traversal](../traversal.svg)',
        '![Symlink](link.svg)'
      ].join('\n\n'));
      const result = await convert({ input, output: path.join(allowed, 'output.pdf'), cache: false });
      expect(result.pageCounts).toBeGreaterThan(0);
      expect(result.warnings.filter(w => w.startsWith('Security block:'))).toHaveLength(3);
      expect(result.html).toContain(Buffer.from(safeSvg).toString('base64'));
      expect(result.html).not.toContain(Buffer.from(secretSvg).toString('base64'));
      for (const label of ['Sibling', 'Traversal', 'Symlink']) {
        expect(result.html).toContain(`[Blocked image: ${label}]`);
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }, 120000);
});
