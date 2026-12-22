export const baseCss = `
:root {
  /* Typography */
  --md2pdf-font-family-body: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --md2pdf-font-family-heading: inherit;
  --md2pdf-font-family-mono: 'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --md2pdf-font-size: 11pt;
  --md2pdf-line-height: 1.7;

  /* Colors */
  --md2pdf-color-bg: #ffffff;
  --md2pdf-color-text: #1a1a1a;
  --md2pdf-color-heading: #111111;
  --md2pdf-color-link: #0066cc;
  --md2pdf-color-link-visited: #0066cc;
  --md2pdf-color-code-bg: #f6f8fa;
  --md2pdf-color-code-text: #1a1a1a;
  --md2pdf-color-border: #e1e4e8;
  --md2pdf-color-blockquote-border: #d0d7de;
  --md2pdf-color-hr: #e1e4e8;
  --md2pdf-color-text-muted: #555555;
  --md2pdf-color-tag-bg: #f6f8fa;
  --md2pdf-color-tag-text: #1a1a1a;

  /* Accent */
  --md2pdf-accent-color: #0066cc;
  --md2pdf-accent-text: #ffffff;

  /* Spacing */
  --md2pdf-margin-top: 16px;
  --md2pdf-margin-bottom: 16px;
  --md2pdf-margin-left: 0;
  --md2pdf-margin-right: 0;

  /* Components */
  --md2pdf-code-border-radius: 6px;
  --md2pdf-callout-border-radius: 4px;
  --md2pdf-blockquote-border-width: 4px;
  --md2pdf-table-header-bg: #f6f8fa;
  --md2pdf-table-stripe-bg: #f8f9fa;
}

body {
  font-family: var(--md2pdf-font-family-body);
  font-size: var(--md2pdf-font-size);
  line-height: var(--md2pdf-line-height);
  color: var(--md2pdf-color-text);
  background-color: var(--md2pdf-color-bg);
  margin: 0;
  padding: 0;
  word-wrap: break-word;
}

.markdown-body {
  padding: 0;
  margin: 0;
}

h1, h2, h3, h4, h5, h6 {
  font-family: var(--md2pdf-font-family-heading);
  color: var(--md2pdf-color-heading);
  margin-top: 1.5em;
  margin-bottom: 0.5em;
  font-weight: 600;
  line-height: 1.25;
  page-break-after: avoid;
}

h1 { font-size: 2.027em; border-bottom: 1px solid var(--md2pdf-color-border); padding-bottom: 0.3em; }
h2 { font-size: 1.602em; border-bottom: 1px solid var(--md2pdf-color-border); padding-bottom: 0.3em; }
h3 { font-size: 1.266em; }
h4 { font-size: 1em; }

p, blockquote, ul, ol, dl, table, pre {
  margin-top: 0;
  margin-bottom: 16px;
  widows: 2;
  orphans: 2;
}

a { color: var(--md2pdf-color-link); text-decoration: none; }
a:hover { text-decoration: underline; }

blockquote {
  margin: 1.5em 0;
  padding: 1em 1.5em;
  color: var(--md2pdf-color-text-muted);
  background-color: transparent;
  border-left: var(--md2pdf-blockquote-border-width) solid var(--md2pdf-accent-color);
  font-style: italic;
  border-radius: 0 var(--md2pdf-callout-border-radius) var(--md2pdf-callout-border-radius) 0;
}

code, kbd, pre {
  font-family: var(--md2pdf-font-family-mono);
  font-size: 85%;
}

pre {
  padding: 1em 1.2em;
  overflow-x: auto;
  line-height: 1.45;
  background-color: var(--md2pdf-color-code-bg);
  color: var(--md2pdf-color-code-text);
  border-radius: var(--md2pdf-code-border-radius);
  page-break-inside: avoid;
}

pre code { padding: 0; margin: 0; background-color: transparent; border: 0; color: inherit; }

code {
  padding: 0.2em 0.4em;
  margin: 0;
  background-color: var(--md2pdf-color-code-bg);
  color: var(--md2pdf-color-code-text);
  border-radius: var(--md2pdf-code-border-radius);
}

table {
  border-spacing: 0;
  border-collapse: collapse;
  width: 100%;
  max-width: 100%;
}

table th, table td {
  padding: 6px 8px;
  border: 1px solid var(--md2pdf-color-border);
  word-break: normal;
  overflow-wrap: break-word;
}

/* Cap intrinsic widths for unbroken identifiers without splitting ordinary words. */
table td { max-width: 80ch; }

table:has(tr > :nth-child(7)) { font-size: 90%; }
table:has(tr > :nth-child(7)) td { max-width: 14ch; }
table:has(tr > :nth-child(7)) :is(th, td) { padding-inline: 4px; }

table th {
  min-width: 4ch;
  max-width: 20ch;
}

table code {
  word-break: break-all;
  overflow-wrap: anywhere;
}

table thead {
  display: table-header-group;
}

table th {
  font-weight: 600;
  background-color: var(--md2pdf-table-header-bg);
}

table tr {
  background-color: var(--md2pdf-color-bg);
  border-top: 1px solid var(--md2pdf-color-border);
}

table tr:nth-child(even) { background-color: var(--md2pdf-table-stripe-bg); }

img {
  max-width: 100%;
  height: auto;
  box-sizing: content-box;
  page-break-inside: avoid;
}

figure {
  margin: 1em 0;
  page-break-inside: avoid;
  page-break-after: avoid;
}

figcaption {
  text-align: center;
  font-size: 85%;
  color: var(--md2pdf-color-text-muted);
  margin-top: 0.5em;
}

hr {
  height: 0.25em;
  padding: 0;
  margin: 24px 0;
  background-color: var(--md2pdf-color-hr);
  border: 0;
}

ul { list-style-type: disc; }
ul ul { list-style-type: circle; }
ul ul ul { list-style-type: square; }

ul ul, ol ol, ul ol, ol ul {
  margin-top: 0.5em;
  margin-bottom: 0;
}

/* Lists */
ul, ol {
  padding-left: 2em;
  margin-top: 0;
  margin-bottom: 1em;
}

li {
  margin: 0.25em 0;
}

li > p {
  margin-top: 16px;
}

li + li {
  margin-top: 0.25em;
}

/* Task lists */
.contains-task-list {
  list-style-type: none;
  padding-left: 1.5em;
}

.task-list-item {
  position: relative;
}

.task-list-item input[type="checkbox"] {
  position: absolute;
  left: -1.5em;
  top: 0.25em;
}

/* TOC */
.table-of-contents {
  margin: 2em 0;
}
.toc-title {
  font-size: 1.5em;
  border-bottom: none;
}
.toc-list {
  list-style: none;
  padding-left: 0;
}
.toc-list .toc-list {
  padding-left: 1.5em;
}
.toc-list li {
  margin: 0.2em 0;
}
.toc-list a {
  text-decoration: none;
  color: var(--md2pdf-color-link);
}
.toc-level-1 > a { font-weight: bold; }
.toc-level-3 > a { color: #555; }
.toc-level-4 > a { color: #777; }
.toc-level-5 > a { color: #999; }
.toc-level-6 > a { color: #aaa; }

.toc-separator {
  margin-top: 2em;
}

/* Footnotes */
.footnotes {
  font-size: 9pt;
  margin-top: 2em;
}
.footnotes::before {
  content: "";
  display: block;
  width: 40%;
  border-top: 1px solid var(--md2pdf-color-border);
  margin: 1em 0;
}
.footnotes ol {
  padding-left: 1.2em;
}
.footnotes .sr-only {
  display: none;
}
sup a[data-footnote-ref] {
  font-size: 0.7em;
  text-decoration: none;
}

/* Details and Summary */
details {
  padding: 1em;
  border: 1px solid var(--md2pdf-color-border);
  border-radius: var(--md2pdf-callout-border-radius);
  margin: 1em 0;
  background-color: var(--md2pdf-table-stripe-bg);
}
details > summary {
  font-weight: 600;
  cursor: pointer;
}
details[open] > summary {
  margin-bottom: 0.5em;
}

/* Math */
.katex-display {
  display: block;
  text-align: center;
  margin: 1.5em 0;
  page-break-inside: avoid;
}

.katex {
  color-adjust: exact;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.katex:not(.katex-display) {
  vertical-align: middle;
}

.katex-display {
  max-width: 100%;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 4px 0;
}

.math-error {
  color: #cc0000;
  background-color: #ffcccc;
  padding: 0.1em 0.3em;
  border-radius: 3px;
  font-family: var(--md2pdf-font-family-mono);
}
`;

export const printCss = `
@media print {
  body {
    background-color: var(--md2pdf-color-bg);
    color: var(--md2pdf-color-text);
  }
  
  .markdown-body {
    padding: 0;
    max-width: none;
  }
  
  * {
    color-adjust: exact !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    box-shadow: none !important;
    text-shadow: none !important;
    transition: none !important;
  }
  
  /* Remove link expansion for images */
  a[href^="http"] > img::after {
    content: "";
  }
  
  /* Ensure code blocks wrap in PDF instead of being cut off */
  pre, code, pre code {
    white-space: pre-wrap !important;
    word-wrap: break-word !important;
    overflow-x: hidden !important;
  }

  /* ponytail: Wrap table cells and code tokens to prevent clipping on page boundaries */
  table {
    max-width: 100% !important;
  }
  table th, table td {
    word-break: normal !important;
    overflow-wrap: break-word !important;
  }
  table code {
    word-break: break-all !important;
    overflow-wrap: anywhere !important;
    white-space: pre-wrap !important;
  }

  .katex-display {
    max-width: 100% !important;
    overflow-x: hidden !important;
  }
  .katex-display > .katex {
    max-width: 100% !important;
    font-size: min(1em, calc(100vw / 50));
  }

  .md2pdf-page-break,
  .md2pdf-page-break-before {
    page-break-before: always !important;
    break-before: page !important;
  }

  /* Auto figure/table captions (enabled via --figure-captions/--table-captions).
     md2pdf wraps standalone <img> and <table> in <figure><figcaption>.
     Numbering uses CSS counters so it stays correct across page breaks. */
  .markdown-body {
    counter-reset: figcount tabcount;
  }
  figure.figure {
    margin: 1.5em 0;
  }
  figure.figure-fig {
    break-inside: avoid;
    counter-increment: figcount;
    text-align: center;
  }
  figure.figure-fig > img,
  figure.figure-fig > a > img {
    max-width: 100%;
    height: auto;
  }
  figure.figure-fig > figcaption.caption-fig {
    font-size: 0.9em;
    text-align: center;
    margin-top: 0.5em;
    color: var(--md2pdf-color-text-muted, #666);
  }
  figure.figure-fig > figcaption.caption-fig > .caption-prefix::after {
    content: "\\00a0" counter(figcount);
  }
  figure.figure-tab {
    counter-increment: tabcount;
    max-width: 100%;
    overflow-x: auto;
  }
  figure.figure-tab > table {
    margin-top: 0;
  }
  figure.figure-tab > figcaption.caption-tab {
    font-size: 0.9em;
    text-align: left;
    margin-bottom: 0.5em;
    color: var(--md2pdf-color-text-muted, #666);
  }
  figure.figure-tab > figcaption.caption-tab > .caption-prefix::after {
    content: "\\00a0" counter(tabcount);
  }
}
`;
