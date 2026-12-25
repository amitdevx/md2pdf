import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';

const fixturesDir = path.resolve(__dirname, '../fixtures-json-errors');

import { runCliJson as helperRunCliJson, isRoot } from './helpers';
import { runCli } from '../helpers/cli.js';

function runCliJson(args: string): any {
  const result = helperRunCliJson(args);
  if (!result.json) {
    throw new Error(`Failed to parse JSON output: ${result.stderr}`);
  }
  return result.json;
}

describe('JSON Errors Contract (20 Cases)', () => {
  afterAll(() => {
    const toDelete = ['bad-yaml.md', 'bad.md', 'chmod.md', 'complex.md', 'large.md', 'pub-false.md', 'pub.md', 'rce.md', 'test.txt', 'temp.txt', 'temp_skip.md', 'bad_yaml.md', 'basic.pdf', 'bad-yaml.pdf', 'bad.pdf', 'pub-false.pdf', 'pub.pdf', 'complex.pdf', 'rce.pdf', 'large.pdf', 'test.pdf'];
    for (const file of toDelete) {
      try { fs.unlinkSync(path.join(fixturesDir, file)); } catch { /* ignore */ }
    }
  });
  let basicMd = '';

  beforeAll(() => {
    basicMd = path.join(fixturesDir, 'basic.md');
    if (!fs.existsSync(basicMd)) {
      fs.mkdirSync(fixturesDir, { recursive: true });
      fs.writeFileSync(basicMd, '# Hello World');
    }
  });

  it('missing file', () => {
    const res = runCliJson('nonexistent.md');
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_INVALID_INPUT');
  });

  it('directory input with no markdown', () => {
    const emptyDir = path.join(__dirname, 'empty-dir');
    if (!fs.existsSync(emptyDir)) fs.mkdirSync(emptyDir);
    const res = runCliJson(`"${emptyDir}"`);
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_NO_INPUT');
  });

  it('wrong extension', () => {
    const txt = path.join(fixturesDir, 'test.txt');
    if (!fs.existsSync(txt)) fs.writeFileSync(txt, 'test');
    const res = runCliJson(`"${txt}"`);
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_INVALID_INPUT');
  });

  it('publish false', () => {
    const pubFalse = path.join(fixturesDir, 'pub.md');
    fs.writeFileSync(pubFalse, '---\npublish: false\n---\n# test');
    const res = runCliJson(`"${pubFalse}"`);
    expect(res.success).toBe(true);
    expect(res.skipped).toBe(1);
  });

  it('bad yaml', () => {
    const badYaml = path.join(fixturesDir, 'bad.md');
    fs.writeFileSync(badYaml, '---\nbad: : yaml\n---\n# test');
    const res = runCliJson(`"${badYaml}"`);
    expect(res.success).toBe(false);
    expect(res.results[0].code).toBe('ERR_CONFIG_ERROR');
  });

  it('rejects a directory as the destination for a single document', () => {
    const result = helperRunCliJson(`"${basicMd}" -o "${fixturesDir}"`);
    expect(result.status).toBe(1);
    expect(result.json).toMatchObject({ success: false, error: { code: 'ERR_INVALID_INPUT', title: 'Output is a Directory' } });
  });

  it.skipIf(process.platform === 'win32')('traversal cold', () => {
    const res = runCliJson(`"${basicMd}" -o /etc/out.pdf --no-cache`);
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_PATH_TRAVERSAL');
  });

  it('validates protected output paths before using a warm cache', async () => {
    const cwd = fs.mkdtempSync(path.join(fixturesDir, 'warm-'));
    try {
      const env = { MD2PDF_CACHE_DIR: path.join(cwd, 'cache') };
      const warm = await runCli([basicMd, '-o', 'warm.pdf', '--json-errors'], { cwd, env });
      expect(warm.status, warm.stderr).toBe(0);
      expect(fs.readdirSync(env.MD2PDF_CACHE_DIR).some(name => name.endsWith('.pdf'))).toBe(true);
      const target = process.platform === 'win32' ? 'C:\\Windows\\System32\\md2pdf-test.pdf' : '/etc/md2pdf-test.pdf';
      const result = await runCli([basicMd, '-o', target, '--json-errors'], { cwd, env });
      expect(result.status).toBe(1);
      expect(JSON.parse(result.stdout)).toMatchObject({ success: false, error: { code: 'ERR_PATH_TRAVERSAL' } });
    } finally {
      fs.rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('browser not found', () => {
    const res = runCliJson(`"${basicMd}" --browser /does/not/exist --no-cache`);
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_INVALID_BROWSER');
  });

  it('browser warm', () => {
    const res = runCliJson(`"${basicMd}" --browser /does/not/exist`);
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_INVALID_BROWSER');
  });

  it('rce ---js attack', () => {
    const rce = path.join(fixturesDir, 'rce.md');
    fs.writeFileSync(rce, '---js\nconsole.log(1)\n---\n# test');
    const res = runCliJson(`"${rce}"`);
    expect(res.success).toBe(false);
    expect(res.results[0].code).toBe('ERR_CONFIG_ERROR');
  });

  it('doc too complex cold', () => {
    const complex = path.join(fixturesDir, 'complex.md');
    fs.writeFileSync(complex, '> '.repeat(201) + 'test');
    const res = runCliJson(`"${complex}" --no-cache`);
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_DOCUMENT_TOO_COMPLEX');
  });

  it('doc too complex warm', () => {
    const complex = path.join(fixturesDir, 'complex.md');
    fs.writeFileSync(complex, '> '.repeat(201) + 'test');
    const res = runCliJson(`"${complex}"`);
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_DOCUMENT_TOO_COMPLEX');
  });

  it('invalid theme', () => {
    const res = runCliJson(`"${basicMd}" --theme non-existent-theme -f --no-cache`);
    expect(res.success).toBe(false);
    expect(res.results[0].code).toBe('ERR_INVALID_THEME');
  });

  it('no args', () => {
    const res = runCliJson('');
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_NO_INPUT');
  });

  it('success', () => {
    // Use --force so a stale file from a prior run never causes a silent skip
    const outPdf = path.join(fixturesDir, 'success2.pdf');
    const res = runCliJson(`"${basicMd}" -o "${outPdf}" --force`);
    expect(res.success).toBe(true);
    try { fs.unlinkSync(outPdf); } catch { /* ignore */ }
  });

  it.skipIf(isRoot || process.platform === 'win32')('chmod 000', () => {
    const chmod = path.join(fixturesDir, 'chmod.md');
    if (fs.existsSync(chmod)) {
      try { fs.chmodSync(chmod, 0o666); } catch { /* ignore */ }
    }
    fs.writeFileSync(chmod, '# test');
    fs.chmodSync(chmod, 0o000);
    const res = runCliJson(`"${chmod}"`);
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_PERMISSION_DENIED');
  });
  it('file too large', () => {
    const largeMd = path.join(fixturesDir, 'large.md');
    fs.writeFileSync(largeMd, 'a'.repeat(31 * 1024 * 1024));
    const res = runCliJson(`"${largeMd}"`);
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_FILE_TOO_LARGE');
  });
});
  it('no arguments with --json-errors --quiet', () => {
    const res = helperRunCliJson('-q');
    expect(res.json.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_NO_INPUT');
    // Ensure stderr is completely empty when -q is passed
    expect(res.stderr.trim()).toBe('');
  });

  it('no arguments only --json-errors', () => {
    const res = runCliJson('');
    expect(res.success).toBe(false);
    expect(res.json ? res.json.error.code : (res as any).error?.code).toBe('ERR_NO_INPUT');
    
  });

  
