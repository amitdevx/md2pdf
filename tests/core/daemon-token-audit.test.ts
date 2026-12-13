import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

describe('daemon token file permissions', () => {
  it('replaces permissive files and refuses symlinks', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-token-audit-'));
    const previous = process.env.MD2PDF_HOME;
    process.env.MD2PDF_HOME = dir;
    vi.resetModules();
    try {
      const { generateToken, readToken } = await import('../../src/daemon/token.js');
      const target = path.join(dir, 'daemon.token');
      const first = generateToken();
      expect(readToken()).toBe(first);
      if (process.platform !== 'win32') {
        expect(fs.statSync(target).mode & 0o077).toBe(0);
        fs.chmodSync(target, 0o644);
        expect(readToken()).toBeNull();
      }
      const second = generateToken();
      expect(second).not.toBe(first);
      if (process.platform !== 'win32') expect(fs.statSync(target).mode & 0o077).toBe(0);
      fs.unlinkSync(target);
      const outside = path.join(dir, 'outside');
      fs.writeFileSync(outside, 'outside stays intact');
      fs.symlinkSync(outside, target);
      expect(readToken()).toBeNull();
      generateToken();
      expect(fs.readFileSync(outside, 'utf8')).toBe('outside stays intact');
      expect(fs.lstatSync(target).isFile()).toBe(true);
    } finally {
      if (previous === undefined) delete process.env.MD2PDF_HOME;
      else process.env.MD2PDF_HOME = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
