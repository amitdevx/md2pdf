import fs from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';

/** Read the final PDF count for cached output, including encrypted PDFs. */
export async function readPdfPageCount(filePath: string): Promise<number> {
  const pdf = await PDFDocument.load(await fs.readFile(filePath), { ignoreEncryption: true });
  return pdf.getPageCount();
}
