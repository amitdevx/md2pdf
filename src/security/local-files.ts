import fs from 'node:fs';
import path from 'node:path';

export function containsPath(root: string, file: string): boolean {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

/** Resolve existing files only. Missing or inaccessible roots grant no access. */
export function localFileResolver(roots: string[]) {
  const allowed = [...new Set(roots)].flatMap(root => {
    try { return [fs.realpathSync(root)]; } catch { return []; }
  });
  return (file: string): string | undefined => {
    try {
      const real = fs.realpathSync(file);
      if (allowed.some(root => containsPath(root, real)) && fs.statSync(real).isFile()) return real;
    } catch { /* Missing or inaccessible file. */ }
    return undefined;
  };
}
