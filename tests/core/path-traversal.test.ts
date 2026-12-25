import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isSafeOutputPath } from '../../src/validation/path.js';
import { runConvert } from '../../src/commands/convert';

describe('Path Traversal Security (M-01)', () => {

  beforeEach(() => {
    vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('process.exit'); });
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should block explicit sensitive directories', async () => {
    const sensitivePath = process.platform === 'win32' ? 'C:\\Windows\\System32\\config\\out.pdf' : '/etc/out.pdf';
    await expect(runConvert(['test.md'], { output: sensitivePath, jsonErrors: true })).rejects.toThrow('process.exit');
  });

  it('allows legitimate paths that share only a prefix with a sensitive directory', () => {
    const directory = process.platform === 'win32' ? 'C:\\Windows-backups\\out.pdf' : '/etc-backups/out.pdf';
    expect(isSafeOutputPath(directory)).toBe(true);
  });
});
