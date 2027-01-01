# Getting Started with md2pdf

`@amitdevx/md2pdf` is a Markdown-to-PDF CLI and Node.js library with support for Mermaid, math, themes, and Obsidian syntax.

Use Node.js 22 or newer and a compatible Chromium browser. Run `node --version` and `md2pdf --version` when comparing environments. For a local install, run `npx md2pdf` from the project directory in place of `md2pdf`.

## Installation

```bash
# Global installation (for CLI usage)
npm install -g @amitdevx/md2pdf

# Local installation (for programmatic usage)
npm install @amitdevx/md2pdf
```

## System Prerequisites

`md2pdf` requires a compatible Chromium-based browser to render PDFs.

Verify your environment, dependencies, and browser setup by running:

```bash
md2pdf doctor
```

If Chromium is not present on your system, run the guided setup to install the browser matching md2pdf’s Playwright version:

```bash
md2pdf init
```

For a local npm installation in an automated environment, use `npx playwright-core install chromium` (add `--with-deps` on Linux if system libraries are missing).

## CLI Usage

The most common way to use `md2pdf` is via the command line.

### Basic Conversion
```bash
md2pdf document.md
```
This will automatically generate `document.pdf` in the same directory.

### Batch processing
Quote the glob so md2pdf expands it. Set `--concurrency 1` to reduce simultaneous work on a low-memory machine.
```bash
md2pdf "docs/*.md" --output out_dir/
```

### Specify Output Path
```bash
md2pdf document.md --output custom-name.pdf
```

### Generate Table of Contents
```bash
md2pdf document.md --toc --toc-depth 3 -o contents.pdf
```

### Add Headers and Footers
```bash
md2pdf document.md --header --footer -o running.pdf
```

### Watch Mode
Watch a document and re-compile automatically on save:
```bash
md2pdf document.md --watch -o live.pdf
```

### Batch Directory Processing & Merging
Recursively process all markdown files in a folder and merge them into a single PDF:
```bash
md2pdf docs/ --recursive --merge -o handbook.pdf
```

### Pipe from Standard Input (stdin)
You can pipe markdown directly into `md2pdf` without saving to a file first using the `--stdin` flag.
```bash
echo "# Hello World" | md2pdf --stdin -o output.pdf
cat some-file.md | md2pdf --stdin -o piped.pdf
```

## Programmatic API Usage

If you're building a Node.js application, you can use the `convert` API directly.

```ts
import { convert } from '@amitdevx/md2pdf';

async function main() {
  const result = await convert({
    input: 'document.md',
    output: 'document.pdf',
    paper: 'A4',
    margin: '20mm'
  });
  
  console.log(`Rendered PDF in ${result.renderTimeMs}ms`);
}

main();
```

See [api.md](./api.md) for full programmatic API documentation.

See the [CLI examples](cli-reference.md) and [layout and troubleshooting guide](troubleshooting.md) for a sample document, output checks and automation guidance.
