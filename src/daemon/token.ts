import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { getMd2PdfHome } from '../core/home.js';

const TOKEN_DIR = getMd2PdfHome();
const TOKEN_FILE = path.join(TOKEN_DIR, 'daemon.token');

/** Generate a 256-bit token and persist it in a regular file. */
export function generateToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(TOKEN_DIR, { recursive: true, mode: 0o700 });
  const temp = path.join(TOKEN_DIR, `daemon.token.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`);
  try {
    const fd = fs.openSync(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, 0o600);
    try { fs.writeFileSync(fd, token, 'utf8'); } finally { fs.closeSync(fd); }
    fs.chmodSync(temp, 0o600);
    fs.renameSync(temp, TOKEN_FILE);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch { /* already absent */ }
    throw error;
  }
  return token;
}

/** Read only a regular token file; enforce owner-only mode on POSIX systems. */
export function readToken(): string | null {
  try {
    const stat = fs.lstatSync(TOKEN_FILE);
    if (!stat.isFile() || (process.platform !== 'win32' && (stat.mode & 0o077) !== 0)) return null;
    const fd = fs.openSync(TOKEN_FILE, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
      const current = fs.fstatSync(fd);
      if (!current.isFile() || (process.platform !== 'win32' && (current.mode & 0o077) !== 0)) return null;
      return fs.readFileSync(fd, 'utf8').trim();
    } finally { fs.closeSync(fd); }
  } catch { return null; }
}
