# Plugin Authoring Guide

This guide explains how to author and publish custom plugins for md2pdf.

## Overview

Plugins in md2pdf are simple objects that conform to specific interfaces. You can write them inline in your config file, or package them as npm modules.

To get started, you can use the factory helpers provided by the core package to ensure strict typing:

```ts
import { 
  createMarkdownPlugin, 
  createHtmlPlugin, 
  createRenderPlugin, 
  createThemePlugin, 
  createExportPlugin 
} from '@amitdevx/md2pdf';
```

The conversion pipeline currently uses Markdown, HTML, and render plugins. Theme and export plugins can be registered, but conversion does not use them. The examples for those two types below describe the interface only.

## Plugin Types

### 1. Markdown Plugin

Markdown plugins allow you to hook into the `remark` processing pipeline. You can write custom `unified` plugins to parse new syntax or transform the AST.

```ts
import { createMarkdownPlugin } from '@amitdevx/md2pdf';
// Your unified plugin here

export const myMarkdownPlugin = createMarkdownPlugin({
  name: 'my-custom-markdown',
  plugin: myUnifiedPlugin,
  options: { /* options for the unified plugin */ }
});
```

### 2. HTML Plugin

HTML plugins let you hook into the `rehype` processing pipeline.

```ts
import { createHtmlPlugin } from '@amitdevx/md2pdf';
import { visit } from 'unist-util-visit';

export const myPlugin = createHtmlPlugin({
  name: 'highlight-pre',
  plugin: () => (tree) => {
    visit(tree, 'element', (node: any) => {
      if (node.tagName === 'pre') {
        node.properties.className = [...(node.properties.className ?? []), 'custom-pre']
      }
    })
  }
});
```

### 3. Render Plugin

Render plugins give you access to the rendering pipeline, from raw HTML before rendering, to the Playwright Page object, and finally the resulting PDF buffer.

```ts
import { createRenderPlugin } from '@amitdevx/md2pdf';
import { PDFDocument } from 'pdf-lib';

export default function watermark(options: { text: string; opacity?: number }) {
  return createRenderPlugin({
    name: 'watermark',
    hooks: {
      afterPdf: async (pdf, ctx) => {
        const doc = await PDFDocument.load(pdf);
        // ... add watermark text to each page
        return Buffer.from(await doc.save());
      }
    }
  });
}
```

### 4. Theme Plugin (registration only)

The registry accepts theme plugins, but conversion does not select registered themes. Use custom CSS for styling until theme registration is connected to conversion.

```ts
import { createThemePlugin } from '@amitdevx/md2pdf';

export const brandTheme = createThemePlugin({
  name: 'my-brand-plugin',
  theme: {
    name: 'my-brand',
    description: 'Custom corporate theme with brand colors',
    css: 'body { color: #333; }',
    shikiTheme: 'github-dark'
  }
});
```

### 5. Export Plugin (registration only)

The registry accepts export plugins, but conversion does not invoke them. PDF remains the supported output format.

```ts
import { createExportPlugin } from '@amitdevx/md2pdf';

export const htmlExport = createExportPlugin({
  name: 'html-export',
  format: 'html',
  extension: 'html',
  export: async (html, ctx) => {
    return Buffer.from(html, 'utf-8');
  }
});
```

## The RenderContext API

In Render and Export plugins, you have access to a context object:

```ts
export interface RenderContext {
  /** Resolved input file path */
  inputPath: string
  /** Target output file path */
  outputPath: string
  /** Parsed frontmatter (from gray-matter) */
  frontmatter: Record<string, unknown>
  /** Final merged options for this render */
  options: ResolvedMd2PdfConfig
  /** Logger: use instead of console.log */
  logger: Logger
}
```

## Plugin Lifecycle

Plugins can optionally define `setup` and `teardown` hooks. 
- `setup(registry)`: Called once during initialization.
- `teardown()`: Called after all processing is complete.

## Security & Architecture Hardening

Starting with `v0.7.1`, the plugin architecture implements strict security and reliability boundaries:

1. **Read-only Context**: The render context passed to hooks uses a proxy that rejects property assignment and wraps nested objects. Plugins can read configuration and metadata.
2. **Restricted Playwright Page**: The `afterPageLoad` hook receives a proxy that blocks `close`, `goto`, `pdf`, `route`, `reload`, and `waitForNavigation`.
3. **Strict Timeouts**: Render hooks (`beforeRender`, `afterPageLoad`, `afterPdf`) have a 10,000ms timeout. A hook failure aborts the current conversion.

## Publishing to npm

If you wish to share your plugin, simply publish it as an npm package. For best practices, we recommend prefixing your package name with `md2pdf-plugin-` (e.g. `md2pdf-plugin-watermark`). Users can then install it and add it to their configuration file.
