# Plugins

Conversions with plugins run in the caller’s process even when the daemon is running. This keeps JavaScript functions and their state available. These conversions bypass the PDF cache because a plugin can change its output without changing its name or the document. Use a new output path or `--force` when regenerating an existing CLI output.

md2pdf supports Markdown (remark), HTML (rehype), and render plugins. Pass plugin objects through the `plugins` configuration setting or the public `convert()` API. See [Plugin Authoring](./PLUGIN_AUTHORING.md) for examples.

| Plugin type | Supported behavior |
|---|---|
| `markdown` | Runs in the remark pipeline. |
| `html` | Runs in the rehype pipeline. |
| `render` | Runs `beforeRender`, `afterPageLoad`, and `afterPdf` hooks. |

The type definitions also contain `theme` and `export` plugin interfaces, but the conversion pipeline does not consume registered theme or export plugins. Do not rely on those interfaces to select a theme or produce another output format. Use a built-in theme or custom CSS for styling; PDF is the supported output format.

`setup` runs before conversion and `teardown` runs after conversion. Render hooks have a ten-second timeout. A failing hook aborts that conversion. The `afterPageLoad` hook receives a restricted Playwright page; it cannot navigate, reload, print, close, or install routes.
