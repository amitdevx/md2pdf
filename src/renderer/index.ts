import { baseCss, printCss } from '../assets/css.js';
import { fontCss } from '../assets/fonts.js';
// Lazy-load: only imported when math is actually used
let _katexCss: string | null = null;
async function getKatexCss(): Promise<string> {
  if (_katexCss === null) {
    const { katexCss } = await import('../assets/katex.js');
    _katexCss = katexCss;
  }
  return _katexCss;
}
import { obsidianCss } from '../assets/obsidian.js';
import type { Theme } from '../types/index.js';

function escapeHtml(str: string): string {
  return str.replace(/[&<>'"]/g, tag => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[tag] || tag));
}

export async function renderHtmlTemplate(contentHtml: string, title: string = 'Document', options?: { cssclass?: string; lang?: string; mathEnabled?: boolean; obsidianEnabled?: boolean; theme?: Theme | null; fontSize?: string; lineHeight?: string | number; watermark?: string; noLinkUnderline?: boolean; linkColor?: string; basePath?: string; }): Promise<string> {
  const mathCss = options?.mathEnabled !== false ? await getKatexCss() : '';
  const safeTitle = escapeHtml(title);
  const bodyClass = options?.cssclass ? ` class="${escapeHtml(options.cssclass)}"` : '';
  const themeLinks = options?.theme?.fontUrls?.map(url => `<link href="${escapeHtml(url)}" rel="stylesheet">`).join('\n  ') || '';
  
  const customStyles = [];
  if (options?.fontSize) {
    const cleanSize = options.fontSize.replace(/[^a-zA-Z0-9.%-]/g, '');
    customStyles.push(`:root { --md2pdf-font-size: ${cleanSize} !important; }`);
  }
  if (options?.lineHeight) {
    const cleanHeight = String(options.lineHeight).replace(/[^0-9.]/g, '');
    customStyles.push(`:root { --md2pdf-line-height: ${cleanHeight} !important; }`);
  }
  if (options?.noLinkUnderline || options?.linkColor) {
    let linkCss = 'a {';
    if (options?.noLinkUnderline) linkCss += ' text-decoration: none !important;';
    if (options?.linkColor) linkCss += ` color: ${escapeHtml(options.linkColor.replace(/[^a-zA-Z0-9#(),.\s%-]/g, ''))} !important;`;
    linkCss += ' }';
    customStyles.push(linkCss);
  }
  
  return `<!DOCTYPE html>
<html lang="${escapeHtml(options?.lang || 'en')}">
<head>
  <meta charset="UTF-8">
  <title>${safeTitle}</title>\n  ${options?.basePath ? `<base href="${escapeHtml(options.basePath)}">` : ''}
  ${themeLinks}
  <!-- Bundled local fonts (Inter, JetBrains Mono) -->
  <style>
    ${options?.theme?.fontFaces || ''}
    ${fontCss}
    ${baseCss}
    ${options?.theme?.css || ''}
    ${printCss}
    ${mathCss}
    ${options?.obsidianEnabled !== false ? obsidianCss : ''}
    ${customStyles.join('\n    ')}
  </style>
</head>
<body${bodyClass}>
  <div class="markdown-body">
    ${contentHtml}
  </div>
</body>
</html>`;
}
