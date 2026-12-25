import { describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import path from 'node:path';

vi.mock('../../src/daemon/token.js', () => ({ readToken: () => 'test-token' }));

describe('daemon reliability boundaries', () => {
  it('bounds silent status and stop requests to three seconds', async () => {
    const server = http.createServer(() => {});
    await new Promise<void>(resolve => server.listen(47231, '127.0.0.1', resolve));
    try {
      const { isDaemonAlive, stopDaemon } = await import('../../src/daemon/client.js');
      for (const request of [isDaemonAlive, stopDaemon]) {
        const start = Date.now();
        expect(await request()).toBe(false);
        expect(Date.now() - start).toBeGreaterThanOrEqual(2900);
        expect(Date.now() - start).toBeLessThan(4500);
      }
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  }, 10000);

  it('sends caller-relative input, output, cover, and vault paths as absolute paths', async () => {
    let received: Record<string, unknown> = {};
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', chunk => body += chunk.toString());
      req.on('end', () => {
        received = JSON.parse(body);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: true, result: { outputPath: 'out.pdf', pageCounts: 1, renderTimeMs: 1, warnings: [] } }));
      });
    });
    await new Promise<void>(resolve => server.listen(47231, '127.0.0.1', resolve));
    try {
      const { submitToDaemon } = await import('../../src/daemon/client.js');
      await submitToDaemon({ input: 'notes/main.md', output: 'out.pdf', coverPage: 'cover.md', obsidian: { vaultRoot: 'notes' } });
      expect(received.input).toBe(path.resolve('notes/main.md'));
      expect(received.output).toBe(path.resolve('out.pdf'));
      expect(received.coverPage).toBe(path.resolve('cover.md'));
      expect((received.obsidian as { vaultRoot: string }).vaultRoot).toBe(path.resolve('notes'));
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('rejects a conversion response interrupted after headers', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.write('{"success":true,"result":');
      res.socket?.destroy();
    });
    await new Promise<void>(resolve => server.listen(47231, '127.0.0.1', resolve));
    try {
      const { submitToDaemon } = await import('../../src/daemon/client.js');
      await expect(submitToDaemon({ input: 'test.md', output: 'test.pdf' })).rejects.toThrow(/interrupted|socket hang up/i);
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('preserves public conversion codes over HTTP without disclosing private details', async () => {
    const { formatDaemonError } = await import('../../src/daemon/errors.js');
    const { submitToDaemon } = await import('../../src/daemon/client.js');
    let code = '';
    const server = http.createServer((request, response) => {
      request.resume();
      response.writeHead(500, { 'Content-Type': 'application/json' });
      const failure = formatDaemonError({ code, message: '/private/path' });
      response.end(JSON.stringify({ success: false, ...failure }));
    });
    await new Promise<void>(resolve => server.listen(47231, '127.0.0.1', resolve));
    try {
      for (code of ['ERR_PERMISSION_DENIED', 'ERR_SANDBOX', 'ERR_UNSUPPORTED_ARCH', 'ERR_INVALID_ARGUMENT']) {
        const result = submitToDaemon({ input: 'input.md', output: 'out.pdf' });
        await expect(result).rejects.toMatchObject({ name: 'Md2PdfError', code });
        await expect(result).rejects.not.toThrow('/private/path');
      }
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('filters unrecognized error codes while retaining allowed codes', async () => {
    const { formatDaemonError } = await import('../../src/daemon/errors.js');
    expect(formatDaemonError({ code: 'EACCES', message: '/private/path' })).toEqual({
      code: 'ERR_CONVERSION_FAILED', error: 'Conversion failed due to an error'
    });
    expect(formatDaemonError({ code: 'ERR_INVALID_INPUT' })).toEqual({
      code: 'ERR_INVALID_INPUT', error: 'Invalid input file provided'
    });
  });
});
