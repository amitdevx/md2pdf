import { describe, expect, it } from 'vitest';
import { validateConfig } from '../../src/config/validate.js';
import { mergeConfig } from '../../src/config/merge.js';

const samples: Record<string, unknown> = {
  offline: true, addTitle: true, merge: 'merged.pdf', watch: true,
  watermark: 'DRAFT', splitByHeading: 1, password: 'secret', coverPage: 'cover.pdf',
  noLinkUnderline: true, linkUnderline: false, linkColor: '#123456', theme: 'github',
  paper: 'Letter', landscape: true, margin: '12mm', toc: true, tocDepth: 2,
  tocTitle: 'Contents', tocPageBreak: true, header: { enabled: true, template: 'top' },
  footer: { enabled: true, template: 'bottom' },
  mermaid: { enabled: false, timeout: 1500, theme: 'dark', themeVariables: { primaryColor: '#123456' }, maxWidth: '600px', maxHeight: '400px' },
  math: { enabled: false, macros: { '\\RR': '\\mathbb{R}' }, numbering: 'section', strict: true },
  metadata: { title: 'Title', author: 'Author', subject: 'Subject', keywords: ['one'], lang: 'en' },
  obsidian: { vaultRoot: 'notes', attachmentFolder: 'assets', resolveWikiLinks: true, embedNotes: true, maxEmbedDepth: 3, maxAttachmentSizeMb: 2 },
  pageBreaks: { h1NewPage: true, hrAsPageBreak: true },
  captions: { enable: true, figures: true, tables: true, figLabel: 'Figure', tabLabel: 'Table' },
  output: { dir: 'out', filename: 'report.pdf', merge: true },
  outline: true, fontSize: '14px', lineHeight: 1.4, pageNumbers: 'top-right',
  addDate: true, addFilename: true, documentMeta: true, plugins: [],
  profiles: { print: { theme: 'academic' } },
};

const nestedSamples = Object.entries(samples).flatMap(([section, value]) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || section === 'profiles') return [];
  return Object.entries(value).map(([key, inner]) => ({ section, key, inner }));
});

describe('individual configuration keys', () => {
  it.each(Object.entries(samples))('validates %s without stripping it', (key, value) => {
    expect(validateConfig({ [key]: value })).toHaveProperty(key, value);
  });

  it.each(nestedSamples)('validates $section.$key individually', ({ section, key, inner }) => {
    expect(validateConfig({ [section]: { [key]: inner } })).toHaveProperty(section, { [key]: inner });
  });

  it('maps every rendering or security key that should reach conversion', () => {
    const mapped = mergeConfig(validateConfig(samples));
    expect(mapped).toMatchObject({
      offline: true, addTitle: true, watermark: 'DRAFT', password: 'secret',
      coverPage: 'cover.pdf', noLinkUnderline: true, linkColor: '#123456',
      theme: 'github', paper: 'Letter', landscape: true, toc: true, tocDepth: 2,
      tocTitle: 'Contents', tocPageBreak: true, header: { enabled: true, template: 'top' },
      footer: { enabled: true, template: 'bottom' }, mermaid: samples.mermaid,
      math: samples.math, pageBreaks: samples.pageBreaks, outline: true,
      fontSize: '14px', lineHeight: 1.4, pageNumbers: 'top-right',
      addDate: true, addFilename: true, documentMeta: true,
    });
  });
});
