import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { runCli } from '../contract/helpers.js';
import { inspectPdf, extractPdfText, verifyEncryptedPdf, hasPdftotext, pdfWords, pdfRegionPixels } from '../helpers/pdf.js';

// ponytail: End-to-end PDF output regression tests for documented features and prior regressions

describe('PDF Output Regression Suite', () => {
  const tmpDir = process.env.MD2PDF_TEST_ARTIFACTS
    ? path.resolve(process.env.MD2PDF_TEST_ARTIFACTS)
    : fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-reg-'));
  fs.mkdirSync(tmpDir, { recursive: true });
  const fixturesDir = path.resolve(__dirname, '../fixtures/pdf-output');

  beforeAll(() => {
    expect(hasPdftotext(), 'Install Poppler: PDF text assertions are required').toBe(true);
  });

  afterAll(() => {
    if (process.env.MD2PDF_TEST_ARTIFACTS) return;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  it('renders wide tables without clipping final columns or status markers', async () => {
    const inputPath = path.join(fixturesDir, 'wide-table.md');
    const outputPath = path.join(tmpDir, 'wide-table.pdf');

    const result = runCli(`"${inputPath}" -o "${outputPath}"`);
    expect(result.status).toBe(0);
    expect(fs.existsSync(outputPath)).toBe(true);

    const inspection = await inspectPdf(outputPath);
    expect(inspection.pageCount).toBeGreaterThanOrEqual(1);

    const tableWords = pdfWords(outputPath).map(word => word.text);
    for (const word of ['Test', 'ID', 'Text', 'Check', 'Structural', 'Final', 'Status', 'Marker']) {
      expect(tableWords, `Short table header remains a complete word: ${word}`).toContain(word);
    }

    for (const word of ['T001', 'Underline', 'Verification', 'Content', 'Password', 'Protected']) {
      expect(tableWords, 'Body words must fit without splitting').toContain(word);
    }

    // Raw extraction keeps each cell together; layout extraction interleaves wrapped cells.
    const text = extractPdfText(outputPath, { raw: true }).replace(/\s+/g, '');
    for (const marker of ['FinalStatusMarker', 'STATUS_MARKER_PRESENT', 'MERGE_MARKER_PRESENT']) {
      expect(text.split(marker), `Complete marker appears exactly once: ${marker}`).toHaveLength(2);
    }
    const boxes = execFileSync('pdftotext', ['-bbox', outputPath, '-'], { encoding: 'utf8' });
    const words = [...boxes.matchAll(/<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)"/g)];
    expect(words.length).toBeGreaterThan(20);
    for (const word of words) {
      expect(Number(word[1])).toBeGreaterThanOrEqual(0);
      expect(Number(word[2])).toBeGreaterThanOrEqual(0);
      expect(Number(word[3])).toBeLessThanOrEqual(inspection.pageSize.width);
      expect(Number(word[4])).toBeLessThanOrEqual(inspection.pageSize.height);
    }
  }, 60000);

  it('preserves literal markdown code with percent signs and avoids URI malformed crash', async () => {
    const inputPath = path.join(fixturesDir, 'malformed-uri.md');
    const outputPath = path.join(tmpDir, 'malformed-uri.pdf');

    const result = runCli(`"${inputPath}" -o "${outputPath}"`);
    expect(result.status).toBe(0);
    expect(fs.existsSync(outputPath)).toBe(true);

    const inspection = await inspectPdf(outputPath);
    expect(inspection.pageCount).toBeGreaterThanOrEqual(1);

    const text = extractPdfText(outputPath);
    expect(text).toContain('bad%ZZ.png');
    expect(text).toContain('another%FF%ZZ.png');
    expect(text).toContain('NormalTextAfterFence');
    expect(text).toContain('NormalTextAfterInline');
  }, 60000);

  it('wraps a long unbroken table heading while retaining complete content inside the page', async () => {
    const input = path.join(tmpDir, 'long-table-heading.md');
    const output = path.join(tmpDir, 'long-table-heading.pdf');
    const heading = 'LONG_HEADER_' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(5);
    fs.writeFileSync(input, `# Long Table Heading\n\n| ID | ${heading} | Status |\n|---|---|---|\n| T001 | BODY_MARKER | COMPLETE_MARKER |\n`);
    expect(runCli(`"${input}" -o "${output}"`).status).toBe(0);
    expect(extractPdfText(output, { raw: true }).replace(/\s+/g, '')).toContain(heading);
    const inspection = await inspectPdf(output);
    for (const word of pdfWords(output)) {
      expect(word.xMin).toBeGreaterThanOrEqual(0);
      expect(word.xMax).toBeLessThanOrEqual(inspection.pageSize.width);
    }
    expect(extractPdfText(output)).toContain('COMPLETE_MARKER');
  }, 60000);

  it('keeps short labels whole across natural table and code page breaks', async () => {
    const input = path.join(tmpDir, 'natural-flow.md');
    const output = path.join(tmpDir, 'natural-flow.pdf');
    const labels = ['Browser', 'Mermaid', 'Daemon'];
    const records = Array.from({ length: 60 }, (_, index) => 'Record' + index.toString().padStart(3, '0'));
    const rows = records.map((record, index) =>
      `| ${labels[index % labels.length]} | ${record} — café ©. Review the complete rendering and preserve every cell in order. |`);
    const lines = records.map(record => record.replace('Record', 'line'));
    fs.writeFileSync(input, ['| Area | Details |', '|---|---|', ...rows, '', '```text', ...lines, '```'].join('\n'));
    expect(runCli(`"${input}" -o "${output}"`).status).toBe(0);
    expect((await inspectPdf(output)).pageCount).toBeGreaterThan(2);
    const words = pdfWords(output).map(word => word.text);
    for (const label of [...labels, 'café', '©.']) {
      expect(words.filter(word => word === label)).toHaveLength(labels.includes(label) ? 20 : 60);
    }
    expect(words.filter(word => /^(Record|line)\d+$/.test(word))).toEqual([...records, ...lines]);
  });

  it('preserves sequence and mindmap labels with nested Mermaid configuration', async () => {
    const input = path.join(tmpDir, 'diagram-families.md');
    const config = path.join(tmpDir, 'diagram-config.json');
    const output = path.join(tmpDir, 'diagram-families.pdf');
    fs.writeFileSync(config, JSON.stringify({
      mermaid: { enabled: true, theme: 'base', themeVariables: { lineColor: '#123456' } },
    }));
    fs.writeFileSync(input, [
      '```mermaid', 'sequenceDiagram', 'Client->>Server: page.pdf()', '```', '',
      '```mermaid', 'mindmap', '  RootNode', '    ChildNode', '```', '', 'AfterDiagrams',
    ].join('\n'));
    expect(runCli(`"${input}" --config "${config}" -o "${output}"`).status).toBe(0);
    const text = extractPdfText(output);
    for (const label of ['Client', 'Server', 'page.pdf()', 'RootNode', 'ChildNode', 'AfterDiagrams']) {
      expect(text).toContain(label);
    }
    expect(text).not.toMatch(/sequenceDiagram|mindmap|Mermaid Syntax Error/);
  });

  it('prints visible Mermaid connectors on white, including explicit dark overrides', async () => {
    const input = path.join(fixturesDir, 'mermaid-contrast.md');
    for (const theme of ['default', 'dracula', 'dark']) {
      const flags = theme === 'dark' ? '--theme dracula --mermaid-theme dark' : `--theme ${theme}`;
      const output = path.join(tmpDir, `mermaid-contrast-${theme}.pdf`);
      expect(runCli(`"${input}" ${flags} -o "${output}"`).status).toBe(0);
      expect((await inspectPdf(output)).pageCount).toBe(1);
      const words = pdfWords(output);
      const start = words.find(word => word.text === 'Start');
      expect(start, 'Rendered diagram must contain its Start label').toBeDefined();
      expect(words.some(word => word.text === 'Finish')).toBe(true);
      // Sample the connector below Start, away from both the node border and edge label.
      const pixels = pdfRegionPixels(output, (start!.xMin + start!.xMax) / 2 - 2, start!.yMax + 8, 5, 6);
      expect([...pixels].filter(value => value < 180).length, `${theme} connector must contrast with white`).toBeGreaterThan(2);
    }
  }, 120000);

  it('correctly creates an encrypted merged PDF rejecting invalid passwords', async () => {
    const inputA = path.join(fixturesDir, 'chapter_a.md');
    const inputB = path.join(fixturesDir, 'chapter_b.md');
    const outputPath = path.join(tmpDir, 'encrypted-merge.pdf');

    const result = runCli(`"${inputA}" "${inputB}" --merge -o "${outputPath}" --password secret123`);
    expect(result.status).toBe(0);
    expect(fs.existsSync(outputPath)).toBe(true);

    const verification = await verifyEncryptedPdf(outputPath, 'secret123', 'wrongpassword');
    expect(verification.unauthenticatedFailed).toBe(true);
    expect(verification.wrongPasswordFailed).toBe(true);
    expect(verification.pageCount).toBe(2);
  }, 60000);

  it('supports --no-link-underline flag without corrupting link or document content', async () => {
    const inputPath = path.join(fixturesDir, 'link.md');
    const baselinePath = path.join(tmpDir, 'link-baseline.pdf');
    const outputPath = path.join(tmpDir, 'link-no-underline.pdf');

    expect(runCli(`"${inputPath}" -o "${baselinePath}"`).status).toBe(0);
    const result = runCli(`"${inputPath}" -o "${outputPath}" --no-link-underline`);
    expect(result.status).toBe(0);
    expect(fs.existsSync(outputPath)).toBe(true);

    const inspection = await inspectPdf(outputPath);
    expect(inspection.pageCount).toBeGreaterThanOrEqual(1);

    const text = extractPdfText(outputPath);
    expect(text).toContain('Example Link');
    expect(text).toContain('Decorated Wiki Link');
    expect(text).toBe(extractPdfText(baselinePath));
    expect(inspection).toEqual(await inspectPdf(baselinePath));
    // Ordinary links are undecorated by default. Wiki links exercise actual underline removal.
    const render = (pdf: string) => execFileSync('pdftoppm', ['-singlefile', '-r', '72', '-gray', pdf]);
    expect(render(outputPath).equals(render(baselinePath))).toBe(false);
  }, 60000);

  it('generates correct A3 paper dimensions (842pt x 1191pt)', async () => {
    const inputPath = path.join(fixturesDir, 'a3.md');
    const outputPath = path.join(tmpDir, 'a3.pdf');

    const result = runCli(`"${inputPath}" -o "${outputPath}" --paper A3`);
    expect(result.status).toBe(0);
    expect(fs.existsSync(outputPath)).toBe(true);

    const inspection = await inspectPdf(outputPath);
    expect(inspection.pageCount).toBe(1);
    expect(Math.round(inspection.pageSize.width)).toBe(843);
    expect(Math.round(inspection.pageSize.height)).toBe(1191);
  }, 60000);

  it('prevents sandbox escape and blocks images outside allowed root', async () => {
    const sandboxDir = path.join(tmpDir, 'sandbox');
    const evilDir = path.join(tmpDir, 'sandbox-evil');
    fs.mkdirSync(sandboxDir, { recursive: true });
    fs.mkdirSync(evilDir, { recursive: true });

    const evilImage = path.join(evilDir, 'secret.png');
    fs.writeFileSync(evilImage, 'fake image data');

    const mdFile = path.join(sandboxDir, 'test.md');
    fs.writeFileSync(mdFile, '# Sandbox Test\n\n![Secret](../sandbox-evil/secret.png)\n');

    const outputPath = path.join(sandboxDir, 'test.pdf');
    const result = runCli(`"${mdFile}" -o "${outputPath}"`);
    expect(result.status).toBe(0);
    expect(fs.existsSync(outputPath)).toBe(true);

    const text = extractPdfText(outputPath);
    expect(text).toContain('Blocked image');
  }, 60000);
});
