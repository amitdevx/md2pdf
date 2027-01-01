import { Page } from 'playwright-core';
import { fontCss } from '../../assets/fonts.js';

let cachedMermaidScriptPath: string | null = null;

export async function initializeMermaid(page: Page): Promise<void> {
  // Mermaid diagrams can reference external assets before the SVG reaches the PDF renderer.
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (url.startsWith('data:') || url.startsWith('blob:')) {
      await route.continue();
    } else {
      await route.abort();
    }
  });

  // Load an empty HTML page with Inter font so we can accurately measure SVG text boundaries
  await page.setContent(`<!DOCTYPE html>
<html>
<head>
  <style>
    ${fontCss}
    body { font-family: 'Inter', sans-serif; }
  </style>
</head>
<body></body>
</html>`, { waitUntil: 'domcontentloaded' });

  // Await fonts loaded
  await page.evaluate(() => document.fonts.ready);

  // Find the absolute path to mermaid.min.js and cache it for the batch
  if (cachedMermaidScriptPath === null) {
    let resolvedPath: string;
    try {
      const { getProjectRoot } = await import('../../utils/path.js');
      const path = await import('node:path');
      const fs = await import('node:fs');
      
      resolvedPath = path.join(getProjectRoot(), 'assets/mermaid.min.js');
      
      if (!fs.existsSync(resolvedPath)) {
        throw new Error('Could not find mermaid library. Ensure it is installed.');
      }
    } catch {
      throw new Error('Could not find mermaid library. Ensure it is installed.');
    }
    cachedMermaidScriptPath = resolvedPath;
  }

  // Inject mermaid into the page
  await page.addScriptTag({ path: cachedMermaidScriptPath });

  // Explicitly verify window.mermaid is ready
  await page.waitForFunction(() => typeof (window as unknown as { mermaid?: { initialize?: unknown } }).mermaid !== 'undefined' && typeof (window as unknown as { mermaid?: { initialize?: unknown } }).mermaid?.initialize === 'function', { timeout: 5000 });
}
