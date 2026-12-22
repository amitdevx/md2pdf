import { Browser } from 'playwright-core';

import { MermaidBlock } from './detector.js';
import { getMermaidTheme, MermaidTheme } from './theme-map.js';


export interface RenderedMermaid {
  id: string;
  svgHtml: string;
}


class Mutex {
  private mutex = Promise.resolve();
  lock(): Promise<() => void> {
    let begin: (unlock: () => void) => void = () => {};
    this.mutex = this.mutex.then(() => new Promise(begin));
    return new Promise(res => {
      begin = res;
    });
  }
}
const mermaidMutex = new Mutex();

export async function renderMermaidBlocks(
  browser: Browser,
  blocks: MermaidBlock[],
  warnings: string[],
  md2pdfTheme: string = 'default',
  globalMermaidTheme?: MermaidTheme,
  themeVariables?: Record<string, string>,
  timeoutMs: number = 30000,
  maxWidth: string = '100%',
  maxHeight: string = 'none',
  sharedMermaidPage?: import('playwright-core').Page,
  permissive: boolean = false,
  themeDefaults?: { theme?: MermaidTheme; themeVariables?: Record<string, string> }
): Promise<RenderedMermaid[]> {
  if (blocks.length === 0) return [];

  let context: import('playwright-core').BrowserContext | null = null;
  
  try {
    let page = sharedMermaidPage;
    
    if (!page) {
      context = await browser.newContext({
        deviceScaleFactor: 2, // High-DPI output as requested
      });
      page = await context.newPage();

      await import('./runtime.js').then(m => m.initializeMermaid(page!));
    }

    const payloads = blocks.map(b => {
      const diagramOverride = b.theme && ['default', 'dark', 'base', 'neutral'].includes(b.theme);
      const theme = getMermaidTheme(md2pdfTheme, b.theme, globalMermaidTheme || themeDefaults?.theme);
      return {
        id: b.id,
        source: b.source,
        theme,
        themeVariables: {
          // Mermaid dark assumes a dark canvas, but PDF pages print on white.
          ...(theme === 'dark' ? { lineColor: '#49566e' } : {}),
          ...(!diagramOverride && !globalMermaidTheme ? themeDefaults?.themeVariables : {}),
          ...themeVariables,
        },
        line: b.line,
      };
    });

    let evaluatedResults: Array<{ id: string, svg: string | null, error: string | null }> = [];
    
    try {
      const unlock = sharedMermaidPage ? await mermaidMutex.lock() : () => {};
      try {
      let evaluateTimerId: ReturnType<typeof setTimeout>;
      evaluatedResults = await Promise.race([
        page.evaluate(async ({ blocks, timeout }) => {
          const results = [];
          
          // Group blocks by theme to minimize initialize() calls and prevent CSS style accumulation
          const blocksByTheme = new Map<string, typeof blocks>();
          for (const block of blocks) {
            const key = JSON.stringify([block.theme, block.themeVariables]);
            if (!blocksByTheme.has(key)) blocksByTheme.set(key, []);
            blocksByTheme.get(key)!.push(block);
          }

          for (const themeBlocks of blocksByTheme.values()) {
            const { theme, themeVariables } = themeBlocks[0];
            // @ts-expect-error window.mermaid is injected at runtime
            window.mermaid.initialize({ startOnLoad: false, theme, themeVariables: themeVariables || {}, fontFamily: 'Inter, sans-serif', flowchart: { htmlLabels: false } });
            
            const themePromises = themeBlocks.map(async (block) => {
              try {
                const renderPromise = (async () => {
                  // @ts-expect-error window.mermaid is injected at runtime
                  const { svg } = await window.mermaid.render(block.id + '-svg', block.source);
                  return { id: block.id, svg, error: null };
                })();

                let timerId: ReturnType<typeof setTimeout>;
                const timeoutPromise = new Promise<{ id: string; svg: string | null; error: string | null }>((_, reject) => {
                  timerId = setTimeout(() => reject(new Error(`Mermaid render timed out after ${timeout}ms`)), timeout);
                });

                const res = await Promise.race([renderPromise, timeoutPromise]);
                clearTimeout(timerId!);
                return res;
              } catch (err: unknown) {
                const error = err as Error;
                return { id: block.id, svg: null, error: error.message || String(err) };
              }
            });
            const themeResults = await Promise.all(themePromises);
            results.push(...themeResults);
          }
          return results;
        }, { blocks: payloads, timeout: timeoutMs }).finally(() => clearTimeout(evaluateTimerId)),
        new Promise<never>((_, reject) => {
          evaluateTimerId = setTimeout(() => reject(new Error(`page.evaluate hung for ${timeoutMs + 2000}ms`)), timeoutMs + 2000);
        })
      ]);
      } finally {
        unlock();
      }
    } catch (e: unknown) {
      // If the entire evaluate fails
      const error = e as Error;
      throw new Error(`Mermaid Batch Render Error: ${error.message}`);
    }

    const results: RenderedMermaid[] = [];

    for (let i = 0; i < evaluatedResults.length; i++) {
      const res = evaluatedResults[i];
      const block = payloads.find(payload => payload.id === res.id);
      if (!block) throw new Error(`Unknown Mermaid result ID: ${res.id}`);
      const lineInfo = block.line ? ` at line ${block.line}` : '';
      const snippet = block.source.split('\n').slice(0, 5).map(l => `    ${l}`).join('\n');

      if (res.error) {
        const errMessage = `Mermaid Syntax Error${lineInfo}: ${res.error}\n\n  Diagram snippet:\n${snippet}`;
        if (permissive) {
          warnings.push(`Warning: ${errMessage}`);
          const safeSource = block.source.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          results.push({
            id: block.id,
            svgHtml: `<div class="mermaid-error" style="border: 1px solid #f85149; background: #fff8f8; padding: 12px; border-radius: 6px; font-family: monospace; font-size: 11px; color: #b31d28; margin: 16px 0;"><strong style="display: block; margin-bottom: 6px;">Mermaid Syntax Error${lineInfo}</strong><pre style="margin: 0; white-space: pre-wrap;">${safeSource}</pre></div>`
          });
          continue;
        }
        throw new Error(errMessage);
      }

      let processedSvg = res.svg || '';
      
      if (processedSvg) {
        // Keep edge lines from showing through text in printed PDFs.
        processedSvg = processedSvg.replace(/(<svg\b[^>]*>)/, '$1<style>.edgeLabel rect{opacity:1!important;}</style>');
        if (/class=["'][^"']*\berror-icon\b[^"']*["']/.test(processedSvg)) {
          const errText = `Mermaid Syntax Error${lineInfo}: Check diagram syntax.\n\n  Diagram snippet:\n${snippet}`;
          if (permissive) {
            warnings.push(`Warning: ${errText}`);
            const safeSource = block.source.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            results.push({
              id: block.id,
              svgHtml: `<div class="mermaid-error" style="border: 1px solid #f85149; background: #fff8f8; padding: 12px; border-radius: 6px; font-family: monospace; font-size: 11px; color: #b31d28; margin: 16px 0;"><strong style="display: block; margin-bottom: 6px;">Mermaid Syntax Error${lineInfo}</strong><pre style="margin: 0; white-space: pre-wrap;">${safeSource}</pre></div>`
            });
            continue;
          }
          throw new Error(errText);
        }

        const m = processedSvg.match(/\bviewBox="([^"]+)"/);
        if (m) {
          const parts = m[1].trim().split(/[\s,]+/);
          if (parts.length >= 4) {
            const w = parseFloat(parts[2]);
            const h = parseFloat(parts[3]);
            if (isFinite(w) && isFinite(h) && w > 0 && h > 0) {
              // Strip only hardcoded width/height attributes
              processedSvg = processedSvg.replace(/(<svg[^>]*)\s+width="[^"]*"/, '$1');
              processedSvg = processedSvg.replace(/(<svg[^>]*)\s+height="[^"]*"/, '$1');
              
              const finalMaxWidth = maxWidth || '100%';
              const finalMaxHeight = maxHeight || 'none';

              processedSvg = processedSvg.replace('<svg ', `<svg style="width: ${w}px; max-width: ${finalMaxWidth}; max-height: ${finalMaxHeight}; height: auto; font-family: Inter, sans-serif;" `);
            }
          }
        }
        
        // Wrap in a div to prevent the PDF engine from breaking the SVG across multiple pages
        processedSvg = `<div class="mermaid-diagram" style="page-break-inside: avoid; break-inside: avoid; overflow: hidden; display: flex; justify-content: flex-start;">${processedSvg}</div>`;
      }

      results.push({
        id: block.id,
        svgHtml: processedSvg,
      });
    }

    return results;
  } finally {
    if (context) await context.close();
  }
}
