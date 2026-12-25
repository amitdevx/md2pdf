# Layout limits and troubleshooting

Start with [installation](getting-started.md), then use the [CLI reference](cli-reference.md) or [Node.js API](api.md). These examples target the version in this repository. Check the installed version before comparing results.

## Make a small control document

In a fresh directory, save the following as `report.md`. Keep the blank lines around the table and diagram.

````markdown
# Release notes

First marker

| Area | Result |
| --- | --- |
| Browser | Opens the report |
| Mermaid | Prints the diagram |

## Conversion

```mermaid
graph TD
  A[Read] -->|convert| B[Print]
```

Last marker
````

Run each command from that directory. Use new filenames on subsequent runs.

```sh
node --version
md2pdf --version
md2pdf doctor
md2pdf report.md --no-cache -o control.pdf
md2pdf report.md --paper A3 --no-cache -o large.pdf
md2pdf report.md --theme dracula --mermaid-theme dark --no-cache -o dark.pdf
```

Open all three files. Both markers should appear once, in order. Check the two table rows, the arrow, the word “convert” and both node labels. A3 should change the physical page size. A viewer using “fit page” can hide that difference. The dark diagram should have dark nodes and a visible connector on white.

If this works, add your original sections, assets, config and plugins back one at a time. If it fails, check the browser and diagnostics below before changing your Markdown.

## Tables and page breaks

Chromium allocates space from the paper size, margins, font metrics and cell contents. There is no guaranteed maximum number of columns or rows that fits a page. A4 portrait with 20 mm margins has about 170 mm of usable width. Repeating headers and tall cells also consume space.

- Use a header and separator row. Escape a literal pipe as `\\|` inside a cell. Keep headings short and put units in the heading.
- The built-in styles prefer whole words and use smaller padding and type for tables with seven or more columns. Long identifiers and inline code can still wrap inside a token. A row taller than the printable area can span pages. Custom styles and installed fonts can change wrapping.
- If paths dominate, use short link labels and put full paths below the table. Split a wide table into two tables sharing an ID column. Keep large code blocks and diagrams outside cells.
- Try `md2pdf report.md --paper A3 --margin 15mm -o wide.pdf`. Check the last column, the longest cell, and every page boundary. Avoid shrinking the font until it is hard to read.
- For landscape, save the following as `print.json` and run `md2pdf report.md --config print.json -o landscape.pdf`. Landscape is a configuration option in this version.

```json
{
  "paper": "A4",
  "landscape": true,
  "margin": "15mm"
}
```

Use `--h1-new-page` for chapter starts or `--hr-page-break` for Markdown horizontal rules. If pages look unexpectedly empty, remove those options and check for large blocks, oversized margins and custom headers or footers. Keep space for templates with `--margin-top 25mm --margin-bottom 25mm`.

## Diagnose a symptom

| Symptom | What to check |
| --- | --- |
| Browser missing or launch fails | Run `md2pdf doctor`. Try `--browser "/path/to/chrome"` with the actual executable. Check OS libraries, permissions and architecture. See [errors](errors.md). |
| No new PDF | Check the output path, overwrite prompt, permissions and frontmatter for `publish: false`. Use a new output filename. A dry run only previews work. |
| Old content | Save dependencies, close the viewer and convert to a new path with `--no-cache`. In watch mode, check the changed marker in the PDF after saving an embedded note. |
| Missing image | Read the warning. Check filename case, relative paths, vault and attachment directories, file size and network policy. Offline remote images cannot load. Failed images display a text placeholder with available alt text. Supply local copies for offline printing. |
| Diagram is faint or fails | Check the fence language and syntax. Try `--mermaid-theme neutral`. A diagram override can supersede the global Mermaid theme. Explicit line colors can reduce contrast. Use `--permissive-mermaid` to locate syntax failures and remove it for final validation. See [Mermaid](mermaid.md). |
| Equation appears literally | Check delimiters, escaping, macros and whether `--no-math` is active. Automatic equation numbering is unsupported. See [math](math.md). |
| Missing glyphs or changed line breaks | Compare browser and installed fonts across machines. Check body text and watermark separately. Test the actual characters you need and inspect the rendered page. |
| Wrong theme or options | Run `md2pdf list-themes`. Compare a minimal file with an explicit `--config` and then add the desired `--profile`. Check frontmatter and CLI overrides. See [configuration](configuration.md). |
| Batch conversion runs out of memory | Try `--concurrency 1`, isolate the failing input, reduce oversized images and split long chapters. |
| Plugin appears inactive | Check registration and supported hooks in [plugins](plugins.md). Theme and export hooks are currently unused by the conversion pipeline. |

## Automation and agents

Capture the working directory, executable version, OS, Node version and browser path. Pass arguments as an array when launching a subprocess. Keep stdout, stderr and the exit status separate.

```sh
md2pdf doctor --json
md2pdf report.md --dry-run --json-errors -o planned.pdf
md2pdf report.md --json-errors --no-cache -o checked.pdf
```

1. Parse doctor output as one JSON document. Check which diagnostics actually ran. A cached check has a different meaning from a fresh browser launch.
2. Parse dry-run stdout one nonempty line at a time as NDJSON. Check each input and destination before writing. Previewing inputs does not verify conversion.
3. On conversion failure, inspect the structured error and per-file results when available. Preserve raw diagnostics if JSON parsing fails. Use the [error reference](errors.md) to choose the next action. Avoid retrying the same invalid input.
4. On success, verify the expected new output. Check each split section and the order of merged documents. Inspect the actual pages even when the command exits successfully.

With Poppler installed, run these optional checks on an unencrypted output.

```sh
pdfinfo checked.pdf
pdftotext -layout checked.pdf checked.txt
pdftotext -bbox checked.pdf words.html
pdffonts checked.pdf
pdfimages -list checked.pdf
pdftoppm -png -r 150 checked.pdf checked
```

Compare page size and count, then check the markers and whole table words. Removing whitespace can hide split words. Layout extraction can interleave columns. Inspect the rendered PNGs for clipping, missing images and diagram contrast. Vector diagrams may have no entry in the image list. In an absolute pixel difference, black means matching pixels. Compare the two original pages to interpret doubled outlines.

For a reproducible issue, include the smallest input, sanitized config, exact command, versions, expected result, actual result and affected page number. Remove credentials, private paths and sensitive document content before sharing.
