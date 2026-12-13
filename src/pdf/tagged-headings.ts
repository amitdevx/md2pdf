import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef } from 'pdf-lib';

/** Resolve heading page indexes from Chromium's tagged PDF structure. */
export async function headingPagesFromTaggedPdf(bytes: Uint8Array): Promise<{ level: number; pageIndex: number }[]> {
  const doc = await PDFDocument.load(bytes);
  const rootRef = doc.catalog.get(PDFName.of('StructTreeRoot'));
  if (!rootRef) return [];
  const context = doc.context;
  const pageRefs = doc.getPages().map(page => page.ref.toString());
  const result: { level: number; pageIndex: number }[] = [];
  const pageFor = (value: unknown, seen = new Set<string>()): number => {
    if (!value) return -1;
    if (value instanceof PDFRef) {
      const key = value.toString();
      if (seen.has(key)) return -1;
      seen.add(key);
    }
    const object = context.lookup(value as PDFRef);
    if (object instanceof PDFDict) {
      const ref = object.get(PDFName.of('Pg'));
      if (ref) return pageRefs.indexOf(ref.toString());
      return pageFor(object.get(PDFName.of('K')), seen);
    }
    if (object instanceof PDFArray) {
      for (let i = 0; i < object.size(); i++) {
        const page = pageFor(object.get(i), seen);
        if (page >= 0) return page;
      }
    }
    return -1;
  };
  const walk = (value: unknown, seen = new Set<string>()) => {
    if (!value) return;
    if (value instanceof PDFRef) {
      const key = value.toString();
      if (seen.has(key)) return;
      seen.add(key);
    }
    const object = context.lookup(value as PDFRef);
    if (object instanceof PDFArray) {
      for (let i = 0; i < object.size(); i++) walk(object.get(i), seen);
    } else if (object instanceof PDFDict) {
      const tag = object.get(PDFName.of('S'))?.toString();
      const match = /^\/H([1-6])$/.exec(tag || '');
      if (match) {
        const pageIndex = pageFor(object);
        if (pageIndex >= 0) result.push({ level: Number(match[1]), pageIndex });
      }
      walk(object.get(PDFName.of('K')), seen);
    }
  };
  walk(rootRef);
  return result;
}
