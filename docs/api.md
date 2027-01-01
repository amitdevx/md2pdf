# Programmatic API Reference

The `@amitdevx/md2pdf` package exposes a primary `convert` function along with its associated types.

## `convert(options)`

Asynchronously converts a Markdown file to a PDF.

```ts
import { convert, type ConvertOptions, type ConvertResult } from '@amitdevx/md2pdf';

const options: ConvertOptions = { input: 'document.md', output: 'document.pdf' };
const result: ConvertResult = await convert(options);
```

### `ConvertOptions`

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `input` | `string` | **Required** | The path to the input Markdown file. |
| `output` | `string` | **Required** | The path where the PDF will be saved. |
| `theme` | `string` | `'default'` | The CSS theme to apply (built-in themes: default, github, academic, dracula, nord, obsidian-dark, obsidian-light, or custom CSS file path). |
| `paper` | `'A4' \| 'Letter' \| 'Legal' \| 'A3'` | `'A4'` | The paper format for the PDF. |
| `margin` | `string` | `'20mm'` | The margin string applied to all sides. |
| `toc` | `boolean` | `false` | Enables Table of Contents generation. |
| `tocDepth` | `number` | `3` | Maximum heading depth to include in the TOC. |
| `tocTitle` | `string` | `'Table of Contents'` | Title used for the TOC section. |
| `pageNumbers` | `boolean \| 'bottom-center' \| 'bottom-right' \| 'bottom-left' \| 'top-center' \| 'top-right' \| 'top-left'` | Inherited from `documentMeta` or `footer` | Adds page numbers at the selected position; `true` uses bottom center. |
| `offline` | `boolean` | `false` | Skips fetching remote Markdown images. |
| `metadata` | `PdfMetadata` | `undefined` | PDF Document metadata overrides (author, title, etc). |
| `header` | `boolean \| { enabled?: boolean, template?: string }` | `undefined` | Enables running headers on PDF pages. |
| `footer` | `boolean \| { enabled?: boolean, template?: string }` | `undefined` | Enables running footers on PDF pages. |
| `pageBreaks` | `{ h1NewPage?: boolean, hrAsPageBreak?: boolean }` | `undefined` | Configuration for automatic page breaks. |
| `mermaid` | `object` | `{ enabled: true }` | Configuration for Mermaid diagram rendering (theme, timeout, maxWidth, maxHeight). |
| `math` | `object` | `{ enabled: true }` | Configuration for KaTeX math rendering (enabled, macros, and KaTeX strictness). Automatic equation numbering is not implemented; the legacy `numbering` field has no effect. |
| `captions` | `object` | `undefined` | Automatic figure and table caption numbering configuration. |
| `obsidian` | `object` | `undefined` | Compatibility options for Obsidian syntax. |
| `plugins` | `AnyPlugin[]` | `undefined` | Array of custom plugins to extend md2pdf capabilities. |
| `sharedBrowser` | `Browser` | `undefined` | Inject an existing Playwright `Browser` instance (optimizes batch processing). |

### `ConvertResult`

| Property | Type | Description |
|----------|------|-------------|
| `outputPath` | `string` | The absolute path to the generated PDF. |
| `pageCounts` | `number` | The number of pages in the generated PDF (0 if not parsed). |
| `renderTimeMs` | `number` | The total execution time of the conversion in milliseconds. |
| `warnings` | `string[]` | A list of non-fatal warnings generated during conversion. |
| `metadata` | `PdfMetadata \| undefined` | The computed metadata when a new PDF is rendered. |
| `fromCache` | `boolean \| undefined` | True when the existing PDF was restored from the conversion cache. |
| `html` | `string \| undefined` | Intermediate HTML when a new PDF is rendered. |

### `PdfMetadata`

| Property | Type | Description |
|----------|------|-------------|
| `title` | `string` | The PDF document title. |
| `lang` | `string` | The document language in HTML and the PDF language catalog entry. |
| `author` | `string` | The PDF document author. |
| `subject` | `string` | The PDF document subject/description. |
| `keywords` | `string` | Comma-separated keywords for the PDF. |
| `creator` | `string` | Software used to create the document (defaults to `md2pdf`). |
| `producer` | `string` | PDF generator (defaults to `Playwright`). |
| `creationDate` | `Date` | Creation timestamp. |
