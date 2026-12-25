import { describe, expect, it } from 'vitest';
import { detectBrowserError } from '../../src/errors/detect.js';
import { Md2PdfErrorCode } from '../../src/errors/index.js';

describe('browser error classification', () => {
  it.each([
    ['missing executable', new Error('browserType.launch: spawn /usr/bin/chromium ENOENT'), Md2PdfErrorCode.ERR_BROWSER_MISSING],
    ['permission denied', Object.assign(new Error('browserType.launch: spawn /usr/bin/chromium EACCES'), { path: '/usr/bin/chromium' }), Md2PdfErrorCode.ERR_PERMISSION_DENIED],
    ['incompatible binary', new Error('browserType.launch: bad CPU type in executable'), Md2PdfErrorCode.ERR_UNSUPPORTED_ARCH],
    ['sandbox restriction', new Error('browserType.launch: Failed to move to new namespace: Operation not permitted'), Md2PdfErrorCode.ERR_SANDBOX],
  ])('%s', (_name, error, code) => {
    expect(detectBrowserError(error).code).toBe(code);
  });

  it('distinguishes output write permissions from browser executable permissions', () => {
    const outputPath = '/tmp/output.pdf';
    const error = Object.assign(new Error('EACCES: permission denied, open'), { path: outputPath, syscall: 'open' });
    const classified = detectBrowserError(error, { outputPath });
    expect(classified.code).toBe(Md2PdfErrorCode.ERR_PERMISSION_DENIED);
    expect(classified.message).toContain('output file');
  });
});
