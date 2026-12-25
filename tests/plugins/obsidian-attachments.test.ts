import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { resolveAttachmentPath, getBase64DataUri } from '../../src/plugins/obsidian/attachments.js';


describe('resolveAttachmentPath', () => {
  it('reads the validated attachment after its directory alias is redirected', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-alias-'));
    try {
      const vault = path.join(root, 'vault');
      const assets = path.join(vault, 'images');
      const alias = path.join(vault, 'alias');
      fs.mkdirSync(assets, { recursive: true });
      fs.writeFileSync(path.join(assets, 'icon.svg'), 'allowed');
      fs.writeFileSync(path.join(root, 'icon.svg'), 'outside');
      const kind = process.platform === 'win32' ? 'junction' : 'dir';
      fs.symlinkSync(assets, alias, kind);
      const checked = await resolveAttachmentPath('alias/icon.svg', path.join(vault, 'index.md'), vault);
      expect(checked).not.toBeNull();
      fs.unlinkSync(alias);
      fs.symlinkSync(root, alias, kind);
      expect(await getBase64DataUri(checked!, [])).toBe('data:image/svg+xml;base64,' + Buffer.from('allowed').toString('base64'));
      expect(await resolveAttachmentPath('alias/icon.svg', path.join(vault, 'index.md'), vault)).toBeNull();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('should return null if file not found anywhere', async () => {
    const result = await resolveAttachmentPath('nonexistent.png', process.cwd(), process.cwd());
    expect(result).toBeNull();
  });
});
