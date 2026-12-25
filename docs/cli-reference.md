# CLI Reference

Check `md2pdf --help` for the installed version. Run `md2pdf doctor --help` for command-specific options. See [layout limits and troubleshooting](troubleshooting.md) for a reproducible input and how to inspect the result.

## Basic Usage
Convert a single markdown file to a PDF:
`md2pdf input.md --output result.pdf`

## Complex Flag Combinations

### The "Full Document" Setup
Generates a highly structured PDF with a table of contents, bookmarks, running headers and footers, page numbers, and custom margins.
`md2pdf input.md --output result.pdf --toc --toc-depth 2 --outline --header --footer --page-numbers bottom-right --margin 20mm`

### Security and Watermarking
Generates a protected PDF with an AES-256 password and a diagonal watermark.
`md2pdf confidential.md --output secure.pdf --password "mysecret123" --watermark "CONFIDENTIAL"`

### Styling & Obsidian Features
Enables Obsidian Vault resolving, custom hyperlink coloring, and theme selection.
`md2pdf vault/note.md --output out.pdf --vault-root ./vault --theme obsidian-dark --link-color "#4287f5" --no-link-underline`

### Cover Pages
Prepends an image, PDF, or markdown file as a cover page before your main content.
`md2pdf report.md --output final.pdf --cover-page assets/cover.png`

### Batch Processing and Merging
Processes multiple files and merges them into a single PDF output.
`md2pdf "chapters/*.md" --output full-book.pdf --merge`

Without `-o`, the destination is `merged.pdf` in the working directory. An output directory receives `merged.pdf`. Existing PDFs beside the Markdown files are left alone. Use `--force` to replace the final destination. Documents marked `publish: false` are excluded. If all inputs are excluded, the merge fails. With `--json-errors`, successful input records point to the same final PDF and report each input’s page count.

### Watch Mode
Watches input files for changes and automatically rebuilds the PDF on save.
`md2pdf draft.md --output live.pdf --watch`

For long-running background service execution, use the dedicated `md2pdf daemon` command (`md2pdf daemon start`).

### Academic and Technical Documents
Generates an academic paper with numbered figures and tables, Table of Contents, and outline bookmarks.
`md2pdf paper.md --output paper.pdf --figure-captions --table-captions --toc --outline`

## Common tasks

Use a fresh output path for each run. Add `--force` only to replace a file you intend to overwrite. Quote paths with spaces.

```sh
md2pdf "My Report.md" --paper Letter --margin "15mm 18mm" --font-size 11pt --line-height 1.5 -o letter.pdf
md2pdf report.md --toc --toc-title Contents --toc-depth 3 --toc-page-break --outline -o indexed.pdf
md2pdf report.md --h1-new-page --hr-page-break --page-numbers bottom-center -o pages.pdf
md2pdf report.md --theme dracula --mermaid-theme dark --mermaid-timeout 15000 -o diagrams.pdf
md2pdf report.md --offline --no-cache --verbose -o local.pdf
md2pdf report.md --split-by-heading 2
md2pdf intro.md chapter.md --merge -o book.pdf
md2pdf "notes/*.md" --dry-run --json-errors -o previews/
```

Use split level 1 for H1 or 2 for H2. When two inputs named `chapter.md` split into the same directory in one run, the first group uses `chapter-part1.pdf`, `chapter-part2.pdf` and so on. The next group uses `chapter-2-part1.pdf`, `chapter-2-part2.pdf` and so on. Check the reported filenames and open each section. For a predictable merge order, pass explicit filenames. A visible TOC and PDF outline are independent. `--toc-depth` limits entries in the visible TOC. When using `--hr-page-break`, put blank lines around a standalone `---` so Markdown parses it as a horizontal rule.

## All Available Flags
- `-V, --version`                 output the current version
- `-o, --output <output>`         Output PDF file (or directory if multiple inputs)
- `--toc`                         Generate a Table of Contents
- `--toc-depth <depth>`           Maximum heading depth for TOC (1-6)
- `--toc-title <title>`           Title for the TOC section
- `--toc-page-break`              Insert a page break after the Table of Contents
- `--font-size <px>`              Base font size (e.g. 14px or 12pt)
- `--line-height <ratio>`         Base line height (e.g. 1.5)
- `--header`                      Enable default running header
- `--footer`                      Enable default running footer
- `--page-numbers [position]`     Show page numbers (top-left, top-center, top-right, bottom-left, bottom-center, bottom-right)
- `--outline`                     Generate PDF bookmarks/outline from headings
- `--header-template <template>`  Custom HTML template for header
- `--footer-template <template>`  Custom HTML template for footer
- `--figure-captions`             Auto-number figure captions under images
- `--table-captions`              Auto-number table captions above tables
- `--paper <format>`              Page format: A4, Letter, Legal, A3 (default: "A4")
- `--margin <margin>`             Page margin (e.g., 20mm, 1in, 0, or CSS shorthand "10mm 15mm")
- `--margin-top <margin>`         Top page margin (e.g., 20mm, 1in)
- `--margin-bottom <margin>`      Bottom page margin (e.g., 20mm, 1in)
- `--margin-left <margin>`        Left page margin (e.g., 20mm, 1in)
- `--margin-right <margin>`       Right page margin (e.g., 20mm, 1in)
- `--permissive-mermaid`          Render error callout box instead of failing build on Mermaid syntax errors
- `--hr-page-break`               Treat --- as a page break
- `--h1-new-page`                 Force a page break before each H1 heading
- `--theme <theme>`               Active md2pdf theme (default, github, obsidian-light, etc.)
- `--mermaid-theme <theme>`       Override theme for Mermaid diagrams (default, dark, base, neutral)
- `--mermaid-timeout <ms>`        Timeout for Mermaid rendering in milliseconds
- `--no-math`                     Disable KaTeX math rendering for LaTeX equations
- `--offline`                     Disable outbound network requests for remote assets
- `-r, --recursive`               Recursively process all markdown files in given directories
- `--merge`                       Concatenate multiple converted Markdown files into a single unified output PDF
- `--password <pass>`             Encrypt the generated PDF with an AES-256 password
- `--cover-page <file>`           Prepend an image, PDF, or Markdown file as a cover page
- `--no-link-underline`           Remove underlines from hyperlinks
- `--link-color <color>`          Custom CSS color for hyperlinks
- `--watch`                       Watch input files for changes and automatically rebuild
- `--watermark <text>`            Overlay a diagonal vector watermark across the generated PDF natively
- `--split-by-heading <level>`    Split the document at H1 or H2 headings (1 or 2)
- `--debug`                       Enable debug diagnostics
- `--verbose`                     Enable verbose output
- `--stdin`                       Read markdown from stdin instead of files
- `--add-title`                   Inject document title and date into markdown body
- `--title <string>`              Explicitly set the document title (implies --add-title)
- `--json-errors`                 Output errors in JSON format
- `--hide-tags`                   Hide inline Obsidian tags in PDF output
- `--resolve-links`               Attempt to visually indicate resolvable vs unresolvable wiki links
- `--config <path>`               Path to configuration file
- `--profile <name>`              Configuration profile to use
- `--vault-root <path>`           Path to the Obsidian vault root directory
- `--attachment-folder <path>`    Default attachment folder for unresolved embeds
- `--max-attachment-size <mb>`    Max attachment size in MB (default: 10)
- `--no-cache`                    Disable incremental rendering cache
- `--concurrency <n>`             Limit concurrent file processing workers
- `--browser <path>`              Path to custom Chromium/Chrome executable
- `-f, --force`                   Force overwrite of existing PDF files
- `--dry-run`                     Preview which files would be processed without actually converting them

- `-q, --quiet`                   Suppress all output except errors
- `-h, --help`                    display help for command

With `--dry-run --json-errors`, stdout is NDJSON: one JSON object per matched input line, each with `type: "dry-run"`, `input`, and absolute `output`. Parse each line independently; the stream is not one JSON document.

## Commands
- `md2pdf doctor [options]`       Check system health and prerequisites
- `md2pdf init`                   Interactive guided setup for new environments
- `md2pdf daemon <action>`        Manage the md2pdf background daemon (start, stop, status)
- `md2pdf list-themes`            List all available built-in themes
- `md2pdf clear-cache`            Clear the incremental rendering cache

## Exit Codes
- `0`: Success
- `1`: Usage, validation, or configuration error (e.g. missing file, invalid argument)
- `2`: Runtime error (e.g. missing browser executable, document conversion failure)
