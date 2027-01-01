import http from 'node:http';
import path from 'node:path';
import type { ConvertOptions, ConvertResult } from '../types/index.js';
import { Md2PdfError, Md2PdfErrorCode } from '../errors/index.js';
import { formatDaemonError } from './errors.js';
import { readToken } from './token.js';

// Security notice: Loopback HTTP client (127.0.0.1) communicates only with the
// local background md2pdf daemon process authenticated via ~/.md2pdf/daemon.token.
const PORT = 47231;
const HOST = '127.0.0.1';
const STATUS_DEADLINE_MS = 3000;
const CONVERT_DEADLINE_MS = 120000;

export function normalizeDaemonOptions(options: ConvertOptions, cwd = process.cwd()): ConvertOptions {
  const absolute = (value: string) => path.resolve(cwd, value);
  return {
    ...options,
    input: options.input === '-' ? '-' : absolute(options.input),
    output: options.output ? absolute(options.output) : options.output,
    coverPage: options.coverPage ? absolute(options.coverPage) : options.coverPage,
    obsidian: options.obsidian?.vaultRoot
      ? { ...options.obsidian, vaultRoot: absolute(options.obsidian.vaultRoot) }
      : options.obsidian,
  };
}

export async function isDaemonAlive(requireToken = false): Promise<boolean> {
  const token = requireToken ? readToken() : null;
  if (requireToken && !token) return false;

  return new Promise((resolve) => {
    // deepcode ignore CleartextTransmission: loopback only communication for local background daemon
    const endpoint = requireToken ? '/status/authenticated' : '/status';
    const req = http.get(`http://${HOST}:${PORT}${endpoint}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    const deadline = setTimeout(() => req.destroy(new Error('Daemon request timed out')), STATUS_DEADLINE_MS);
    req.on('close', () => clearTimeout(deadline));
    req.on('error', () => resolve(false));
    req.end();
  });
}

export async function stopDaemon(): Promise<boolean> {
  const token = readToken();
  return new Promise((resolve) => {
    // deepcode ignore CleartextTransmission: loopback only communication for local background daemon
    const req = http.request(`http://${HOST}:${PORT}/stop`, {
      method: 'POST',
      headers: {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      }
    }, (res) => {
      resolve(res.statusCode === 200);
    });
    const deadline = setTimeout(() => req.destroy(new Error('Daemon request timed out')), STATUS_DEADLINE_MS);
    req.on('close', () => clearTimeout(deadline));
    req.on('error', () => resolve(false));
    req.end();
  });
}

export async function submitToDaemon(options: ConvertOptions): Promise<ConvertResult> {
  if (options.plugins?.length) {
    throw new Error('Plugin callbacks require local conversion. Use convert() instead of daemon submission.');
  }
  const token = readToken();
  if (!token) {
    throw new Error('Daemon token not found (~/.md2pdf/daemon.token). Is the daemon running?');
  }

  return new Promise((resolve, reject) => {
    const body = JSON.stringify(normalizeDaemonOptions(options));
    // deepcode ignore CleartextTransmission: loopback only communication for local background daemon
    const req = http.request(`http://${HOST}:${PORT}/convert`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        'Content-Length': Buffer.byteLength(body),
      }
    }, (res) => {
      let responseBody = '';
      res.on('data', chunk => responseBody += chunk.toString());
      res.on('aborted', () => { clearTimeout(deadline); reject(new Error('Daemon response was interrupted')); });
      res.on('error', error => { clearTimeout(deadline); reject(error); });
      res.on('end', () => {
        clearTimeout(deadline);
        try {
          const data = JSON.parse(responseBody);
          if (data.success) {
            resolve(data.result);
          } else if ('code' in data) {
            const { code, error } = formatDaemonError(data);
            reject(code === 'ERR_CONVERSION_FAILED'
              ? new Error(error)
              : new Md2PdfError(Md2PdfErrorCode[code], 'Daemon conversion failed', error));
          } else {
            reject(new Error(data.error || 'Daemon conversion failed'));
          }
        } catch {
          reject(new Error('Invalid response from daemon'));
        }
      });
    });

    const deadline = setTimeout(() => req.destroy(new Error('Daemon conversion timed out')), CONVERT_DEADLINE_MS);
    req.on('error', error => { clearTimeout(deadline); reject(error); });
    req.write(body);
    req.end();
  });
}
