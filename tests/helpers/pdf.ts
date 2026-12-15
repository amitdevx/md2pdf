import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as pdfLib from 'pdf-lib';

// Inspect generated PDFs; extraction errors must fail rather than return PDF bytes.

export interface PdfInspection {
  pageCount: number;
  pageSize: { width: number; height: number };
}

export async function inspectPdf(pdfPath: string): Promise<PdfInspection> {
  const bytes = fs.readFileSync(pdfPath);
  const doc = await pdfLib.PDFDocument.load(bytes);
  const pageCount = doc.getPageCount();
  const page = doc.getPage(0);
  const pageSize = page.getSize();
  return { pageCount, pageSize };
}

export function hasPdftotext(): boolean {
  try {
    execFileSync('pdftotext', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function extractPdfText(pdfPath: string, options?: { layout?: boolean; raw?: boolean }): string {
  const flags = options?.raw ? ['-raw'] : options?.layout ? ['-layout'] : [];
  return execFileSync('pdftotext', [...flags, pdfPath, '-'], {
    encoding: 'utf-8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

export function pdfWords(pdfPath: string): Array<{ text: string; xMin: number; yMin: number; xMax: number; yMax: number }> {
  const xml = execFileSync('pdftotext', ['-bbox', pdfPath, '-'], { encoding: 'utf8' });
  return [...xml.matchAll(/<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([^<]*)<\/word>/g)]
    .map(m => ({ xMin: Number(m[1]), yMin: Number(m[2]), xMax: Number(m[3]), yMax: Number(m[4]), text: m[5] }));
}

export function pdfRegionPixels(pdfPath: string, x: number, y: number, width: number, height: number): Buffer {
  const image = execFileSync('pdftoppm', ['-r', '72', '-singlefile', '-gray',
    '-x', String(Math.floor(x)), '-y', String(Math.floor(y)), '-W', String(width), '-H', String(height), pdfPath]);
  const header = image.subarray(0, 100).toString('ascii').match(/^P5\s+(\d+)\s+(\d+)\s+255\s/);
  if (!header || Number(header[1]) !== width || Number(header[2]) !== height) {
    throw new Error('Unexpected Poppler grayscale raster dimensions');
  }
  return image.subarray(header[0].length);
}

export async function verifyEncryptedPdf(
  pdfPath: string,
  correctPassword: string,
  wrongPassword: string
): Promise<{ unauthenticatedFailed: boolean; wrongPasswordFailed: boolean; pageCount: number }> {
  const bytes = fs.readFileSync(pdfPath);

  // 1. Unauthenticated load must fail
  let unauthenticatedFailed = false;
  try {
    await pdfLib.PDFDocument.load(bytes);
  } catch {
    unauthenticatedFailed = true;
  }

  // 2. Configure pdf-lib-encrypt
  // @ts-expect-error - dynamic import of pdf-lib-encrypt
  const { unlockInPlace, configure } = await import('pdf-lib-encrypt');
  configure(pdfLib);

  // 3. Wrong password must fail
  let wrongPasswordFailed = false;
  try {
    const wrongDoc = await pdfLib.PDFDocument.load(bytes, { ignoreEncryption: true });
    await unlockInPlace(wrongDoc, wrongPassword);
  } catch {
    wrongPasswordFailed = true;
  }

  // 4. Correct password must unlock and yield valid doc
  const doc = await pdfLib.PDFDocument.load(bytes, { ignoreEncryption: true });
  await unlockInPlace(doc, correctPassword);
  const pageCount = doc.getPageCount();

  return {
    unauthenticatedFailed,
    wrongPasswordFailed,
    pageCount,
  };
}
