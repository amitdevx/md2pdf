import { attachmentCandidates } from '../plugins/obsidian/attachments.js';
import { localFileResolver } from '../security/local-files.js';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getMd2PdfHome } from '../core/home.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function getCacheDir(): string {
  return process.env.MD2PDF_CACHE_DIR || path.join(getMd2PdfHome(), 'render-cache');
}

export function clearCache() {
  const md2pdfDir = getCacheDir();
  if (fs.existsSync(md2pdfDir)) {
    fs.rmSync(md2pdfDir, { recursive: true, force: true });
  }
}

function getCachePath(inputPath: string): string {
  let resolvedPath = path.resolve(inputPath);
  if (process.platform === 'win32' || process.platform === 'darwin') {
    resolvedPath = resolvedPath.toLowerCase();
  }
  const pathHash = crypto.createHash('sha256').update(resolvedPath).digest('hex');
  return path.join(getCacheDir(), pathHash);
}

export function computeHash(content: string, options: unknown): string {
  const hash = crypto.createHash('sha256');
  hash.update(content);
  
  const opts = typeof options === 'object' && options !== null ? (options as Record<string, unknown>) : {};
  const stableOptions = { ...opts };
  delete stableOptions.input;
  delete stableOptions.output;
  delete stableOptions.vaultRoot;
  delete stableOptions.sharedBrowser;
  delete stableOptions.sharedContext;
  delete stableOptions.sharedMermaidPage;
  delete stableOptions.__preparsed;
  
  hash.update(JSON.stringify(stableOptions));
  
  try {
    const pkgPath1 = path.resolve(__dirname, '../../package.json');
    const pkgPath2 = path.resolve(__dirname, '../package.json');
    const pkgPath = fs.existsSync(pkgPath1) ? pkgPath1 : pkgPath2;
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    hash.update(pkg.version);
  } catch {
    hash.update('v0.9.8');
  }

  if (typeof opts.theme === 'string' && opts.theme !== 'default' && opts.theme !== 'light' && opts.theme !== 'dark') {
    try {
      if (fs.existsSync(opts.theme)) {
        hash.update(fs.readFileSync(opts.theme, 'utf-8'));
      }
    } catch { /* ignore */ }
  }

  // Hash the actual local dependency graph, including nested note embeds and covers.
  const inputDir = typeof opts.input === 'string' && opts.input !== '-' ? path.dirname(path.resolve(opts.input)) : process.cwd();
  const vaultRoot = typeof opts.obsidian === 'object' && opts.obsidian !== null
    && typeof (opts.obsidian as { vaultRoot?: unknown }).vaultRoot === 'string'
    ? path.resolve((opts.obsidian as { vaultRoot: string }).vaultRoot) : inputDir;
  const seen = new Set<string>();
  const hashFile = (candidate: string, recurse: boolean): void => {
    const resolved = path.resolve(candidate);
    if (seen.has(resolved)) return;
    seen.add(resolved);
    hash.update(resolved);
    try {
      const data = fs.readFileSync(resolved);
      hash.update(data);
      if (recurse) scan(data.toString('utf8'), path.dirname(resolved));
    } catch {
      hash.update('missing');
    }
  };
  const scan = (text: string, baseDir: string): void => {
    const imageRegex = /!\[[^\]]*\]\((?!https?:\/\/|data:|file:)([^)\s]+)[^)]*\)/g;
    for (const match of text.matchAll(imageRegex)) {
      let target = match[1];
      try { target = decodeURIComponent(target); } catch { /* preserve raw path */ }
      hashFile(path.resolve(baseDir, target), false);
    }
    const embedRegex = /!\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
    let resolveFile: ReturnType<typeof localFileResolver> | undefined;
    for (const match of text.matchAll(embedRegex)) {
      resolveFile ??= localFileResolver([baseDir, vaultRoot]);
      const name = match[1].trim();
      const attachmentFolder = typeof opts.obsidian === 'object' && opts.obsidian !== null
        ? (opts.obsidian as { attachmentFolder?: string }).attachmentFolder : undefined;
      const names = /\.[a-zA-Z0-9]+$/.test(name) ? [name] : [name, `${name}.md`];
      for (const candidate of names.flatMap(value => attachmentCandidates(value, baseDir, vaultRoot, attachmentFolder))) {
        const real = resolveFile(candidate);
        if (real) {
          hashFile(real, /\.md$/i.test(real));
          break;
        }
      }
    }
    for (const match of text.matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
      if (/^(?:https?:|data:|file:)/i.test(match[1])) continue;
      let target = match[1];
      try { target = decodeURIComponent(target); } catch { /* keep literal path */ }
      hashFile(path.resolve(baseDir, target), false);
    }
  };
  scan(content, inputDir);
  if (typeof opts.coverPage === 'string') hashFile(path.resolve(opts.coverPage), /\.md$/i.test(opts.coverPage));

  return hash.digest('hex');
}

export function checkCache(inputPath: string, hash: string, outputPath: string): boolean {
  const cacheBase = getCachePath(inputPath);
  const metaFile = `${cacheBase}.json`;
  const pdfFile = `${cacheBase}.pdf`;

  if (!fs.existsSync(metaFile) || !fs.existsSync(pdfFile)) return false;

  try {
    const entry = JSON.parse(fs.readFileSync(metaFile, 'utf-8'));
    if (entry && entry.hash === hash) {
      fs.copyFileSync(pdfFile, outputPath);
      return true;
    }
  } catch {
    // Ignore invalid
  }
  return false;
}

export function updateCache(inputPath: string, hash: string, outputPath: string) {
  const dir = getCacheDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  const cacheBase = getCachePath(inputPath);
  const metaFile = `${cacheBase}.json`;
  const pdfFile = `${cacheBase}.pdf`;

  const tmpMeta = metaFile + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  const tmpPdf = pdfFile + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';

  fs.copyFileSync(outputPath, tmpPdf);
  fs.writeFileSync(tmpMeta, JSON.stringify({ hash }, null, 2), 'utf-8');
  
  fs.renameSync(tmpPdf, pdfFile);
  fs.renameSync(tmpMeta, metaFile);
}
