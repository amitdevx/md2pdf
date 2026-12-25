import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkCache, clearCache, computeHash, updateCache } from '../../src/core/cache';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

describe('Cache Module', () => {
  const tempDir = path.join(os.tmpdir(), 'md2pdf-cache-test');

  it('invalidates Obsidian images, HTML images and assets referenced by a Markdown cover', () => {
    const input = path.join(tempDir, 'input.md');
    const cover = path.join(tempDir, 'cover.md');
    const asset = path.join(tempDir, 'asset.svg');
    const options = { input, coverPage: cover };
    for (const source of ['![[asset.svg]]', '<img src="asset.svg">', '# Body']) {
      fs.writeFileSync(cover, source === '# Body' ? '![Cover Image](asset.svg)' : '# Cover');
      fs.writeFileSync(asset, '<svg>old</svg>');
      const before = computeHash(source, options);
      fs.writeFileSync(asset, '<svg>new</svg>');
      expect(computeHash(source, options), source).not.toBe(before);
    }
  });

  beforeEach(() => {
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }
    vi.stubEnv('MD2PDF_CACHE_DIR', path.join(tempDir, 'cache'));
    clearCache();
  });

  afterEach(() => {
    clearCache();
    vi.unstubAllEnvs();
  });

  it('retrieves a cached file across path case changes on Windows', () => {
    const input = path.join(tempDir, 'Case.md');
    const source = path.join(tempDir, 'source.pdf');
    const target = path.join(tempDir, 'target.pdf');
    fs.writeFileSync(source, 'cache marker');
    const platform = Object.getOwnPropertyDescriptor(process, 'platform')!;
    try {
      Object.defineProperty(process, 'platform', { value: 'win32' });
      updateCache(input, 'hash123', source);
      expect(checkCache(path.join(tempDir, 'case.md'), 'hash123', target)).toBe(true);
      expect(fs.readFileSync(target, 'utf8')).toBe('cache marker');
    } finally {
      Object.defineProperty(process, 'platform', platform);
    }
  });

  it('should include plugin names in processor cache hash (H-04)', () => {
    // computeHash should hash the plugins array
    const h1 = computeHash('content', { plugins: [{ name: 'plugin-a' }] });
    const h2 = computeHash('content', { plugins: [{ name: 'plugin-b' }] });
    const h3 = computeHash('content', {});
    
    expect(h1).not.toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('should successfully write, read, and invalidate cache entries', () => {
    const inputPath = path.join(tempDir, 'input.md');
    const outputPath = path.join(tempDir, 'output.pdf');
    const hash = 'dummy-hash-123';

    // Ensure initial state is empty
    expect(checkCache(inputPath, hash, outputPath)).toBe(false);

    // Write a dummy output file so checkCache doesn't fail on existence check
    fs.writeFileSync(outputPath, 'dummy pdf content');

    // Update cache
    updateCache(inputPath, hash, outputPath);

    // Read cache - should succeed
    expect(checkCache(inputPath, hash, outputPath)).toBe(true);

    // Hash mismatch - should fail
    expect(checkCache(inputPath, 'wrong-hash', outputPath)).toBe(false);

    // Clear cache
    clearCache();

    // Cache should be empty again
    expect(checkCache(inputPath, hash, outputPath)).toBe(false);
  });
});
