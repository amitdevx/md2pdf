import fs from 'node:fs';
import { PDFDocument, PDFArray, PDFDict, PDFName, PDFRef, PDFString } from 'pdf-lib';
import { injectOutline } from '../pdf/outline.js';

/**
 * Merges multiple PDFs into a single PDF document.
 * @param paths Array of absolute paths to the generated PDFs
 * @param outputPath The path where the merged PDF should be saved
 */
export async function mergePDFs(paths: string[], outputPath: string): Promise<void> {
  if (paths.length === 0) return;
  if (paths.length === 1) {
    if (paths[0] !== outputPath) {
      fs.copyFileSync(paths[0], outputPath);
    }
    return;
  }

  const mergedPdf = await PDFDocument.create();
  const mergedHeadings: { level: number; title: string; id: string; pageIndex: number }[] = [];

  for (const pdfPath of paths) {
    if (!fs.existsSync(pdfPath)) {
      continue;
    }
    const pdfBytes = fs.readFileSync(pdfPath);
    try {
      const pdf = await PDFDocument.load(pdfBytes);
      const pageOffset = mergedPdf.getPageCount();
      const sourceRefs = pdf.getPages().map(page => page.ref.toString());
      const rootRef = pdf.catalog.get(PDFName.of('Outlines'));
      if (rootRef) {
        const root = pdf.context.lookup(rootRef, PDFDict);
        const visit = (ref: PDFRef | undefined, level: number) => {
          if (!ref) return;
          const item = pdf.context.lookup(ref, PDFDict);
          const titleValue = item.get(PDFName.of('Title'));
          const title = titleValue instanceof PDFString ? titleValue.decodeText() : titleValue?.toString() || '';
          const destination = item.get(PDFName.of('Dest'));
          const array = destination instanceof PDFArray ? destination : pdf.context.lookup(destination, PDFArray);
          const sourcePage = array ? sourceRefs.indexOf(array.get(0).toString()) : -1;
          if (sourcePage < 0) throw new Error(`Unresolved bookmark in ${pdfPath}: ${title}`);
          mergedHeadings.push({ level, title, id: '', pageIndex: pageOffset + sourcePage });
          visit(item.get(PDFName.of('First')) as PDFRef | undefined, level + 1);
          visit(item.get(PDFName.of('Next')) as PDFRef | undefined, level);
        };
        visit(root.get(PDFName.of('First')) as PDFRef | undefined, 1);
      }
      const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
      for (const page of copiedPages) {
        mergedPdf.addPage(page);
      }
    } catch (err) {
      console.warn(`Failed to merge ${pdfPath}:`, err instanceof Error ? err.message : err);
      throw err;
    }
  }

  if (mergedHeadings.length) injectOutline(mergedPdf, mergedHeadings);
  const mergedPdfBytes = await mergedPdf.save();
  // Atomic write to prevent partial corrupted output
  const tempPath = outputPath + '.stage';
  fs.writeFileSync(tempPath, mergedPdfBytes);
  fs.renameSync(tempPath, outputPath);
}
