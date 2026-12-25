import fs from 'node:fs/promises';
import path from 'node:path';
import mime from 'mime-types';
import { containsPath } from '../../security/local-files.js';

export function attachmentCandidates(target: string, currentDir: string, vaultRoot: string, attachmentFolder?: string) {
  const folders = ['assets', 'attachments', 'files', 'Attachments'];
  if (attachmentFolder) folders.unshift(attachmentFolder);
  return [
    path.resolve(currentDir, target),
    ...folders.map(folder => path.resolve(vaultRoot, folder, target)),
    path.resolve(vaultRoot, target)
  ];
}

export async function resolveAttachmentPath(
  target: string,
  currentFilePath: string,
  vaultRoot: string,
  attachmentFolder?: string
): Promise<string | null> {
  const currentDir = path.dirname(currentFilePath);
  const roots = await Promise.all([vaultRoot, currentDir].map(dir => fs.realpath(dir).catch(() => undefined)));
  for (const candidate of attachmentCandidates(target, currentDir, vaultRoot, attachmentFolder)) {
    try {
      const real = await fs.realpath(candidate);
      if (roots.some(root => root && containsPath(root, real)) && (await fs.stat(real)).isFile()) return real;
    } catch { /* Try the next search directory. */ }
  }
  return null;
}

export async function getBase64DataUri(filePath: string, warnings: string[], maxMb: number = 10): Promise<string | null> {
  try {
    const file = await fs.open(filePath, 'r');
    try {
      const stats = await file.stat();
      if (stats.size > maxMb * 1024 * 1024) {
        warnings.push(`Attachment ${filePath} is larger than ${maxMb}MB and will be skipped.`);
        return null;
      }
      const data = await file.readFile();
      const mimeType = mime.lookup(filePath) || 'application/octet-stream';
      return `data:${mimeType};base64,${data.toString('base64')}`;
    } finally {
      await file.close();
    }
  } catch {
    return null;
  }
}
