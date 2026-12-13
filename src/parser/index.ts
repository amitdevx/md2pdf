import type { MermaidBlock } from '../plugins/mermaid/index.js';
import { Md2PdfError, Md2PdfErrorCode } from '../errors/index.js';

let shikiHighlighter: import('shiki').Highlighter | null = null;

interface PipelineRunner {
  use(...args: unknown[]): PipelineRunner;
  process(content: string): Promise<{ messages: unknown[]; [key: string]: unknown }>;
}

interface PipelineBuilder {
  use(...args: unknown[]): PipelineBuilder;
  (): PipelineRunner;
}

// Cache the pre-shiki pipeline (everything up to but not including the mermaid detector + shiki)
const processorCache = new Map<string, PipelineBuilder>();

function rehypeExpandDetails() {
  return async (tree: import('hast').Root) => {
    const { visit } = await import('unist-util-visit');
    visit(tree, 'element', (node) => {
      if (node.tagName === 'details') {
        node.properties = node.properties || {};
        node.properties.open = true;
      }
    });
  };
}

function rehypeSanitizeStyle() {
  return async (tree: import('hast').Root) => {
    const { visit } = await import('unist-util-visit');
    visit(tree, 'element', (node: import('hast').Element) => {
      if (node.properties && node.properties.style) {
        if (typeof node.properties.style === 'string') {
          node.properties.style = node.properties.style
            .replace(/url\s*\([^)]*\)?/gi, '')
            .replace(/@import\s+[^;]+;?/gi, '')
            .replace(/expression\s*\([^)]*\)?/gi, '');
        }
      }
    });
  };
}

export async function parseMarkdown(
  markdown: string,
  options?: { 
    registry?: import('../plugins/registry.js').PluginRegistry;
    theme?: string;
    toc?: boolean; 
    tocDepth?: number; 
    tocTitle?: string;
    tocPageBreak?: boolean;
    pageBreaks?: {
      h1NewPage?: boolean;
      hrAsPageBreak?: boolean;
    };
    captions?: {
      enable?: boolean;
      figures?: boolean;
      tables?: boolean;
      figLabel?: string;
      tabLabel?: string;
    };
    mermaidBlocks?: MermaidBlock[];
    math?: {
      enabled?: boolean;
      macros?: Record<string, string>;
      strict?: boolean;
    };
    obsidian?: {
      resolveLinks?: boolean;
      showTags?: boolean;
    };
    shikiTheme?: string;
    outline?: boolean;
    renderContext?: import('../types/context.js').RenderContext;
  }
): Promise<{ html: string; warnings: string[] }> {
  const warnings: string[] = [];
  const mermaidBlocks = options?.mermaidBlocks || [];
  
  const { getSingletonHighlighter, bundledLanguages } = await import('shiki');

  // Dynamically detect languages used in the markdown (excluding mermaid, handled separately)
  const codeBlockRegex = /(?:```|~~~)([a-zA-Z0-9_\-+]+)/g;
  const matches = [...markdown.matchAll(codeBlockRegex)];
  const detectedLangs = Array.from(new Set(matches.map(m => m[1].toLowerCase()).filter(l => l !== 'mermaid')));
  const validLangs = detectedLangs.filter(lang => lang in bundledLanguages);
  const shikiLangs = validLangs.length > 0 ? validLangs : ['txt'];

  // Only load the active theme requested instead of 6 themes upfront
  const activeTheme = options?.shikiTheme || 'github-light';
  if (!shikiHighlighter) {
    shikiHighlighter = await getSingletonHighlighter({
      themes: [activeTheme],
      langs: []
    });
  } else if (!shikiHighlighter.getLoadedThemes().includes(activeTheme)) {
    try {
      const { bundledThemes } = await import('shiki');
      if (activeTheme in bundledThemes) {
        await shikiHighlighter.loadTheme(bundledThemes[activeTheme as keyof typeof bundledThemes]);
      }
    } catch {
      warnings.push(`Failed to load shiki theme '${activeTheme}'`);
    }
  }

  if (shikiLangs.length > 0) {
    await shikiHighlighter.loadLanguage(...(shikiLangs as Parameters<typeof shikiHighlighter.loadLanguage>));
  }

  const markdownPluginNames = options?.registry?.getMarkdownPlugins().map(p => p.name).join(',') || '';
  const htmlPluginNames = options?.registry?.getHtmlPlugins().map(p => p.name).join(',') || '';

  // Cache key for the pre-shiki pipeline (no mermaid blocks - those are per-file)
  const cacheKey = JSON.stringify({
    math: options?.math,
    toc: options?.toc,
    tocDepth: options?.tocDepth,
    tocTitle: options?.tocTitle,
    tocPageBreak: options?.tocPageBreak,
    pageBreaks: options?.pageBreaks,
    captions: options?.captions,
    obsidian: options?.obsidian,
    mdPlugins: markdownPluginNames,
    htmlPlugins: htmlPluginNames
  });

  let baseProcessor = processorCache.get(cacheKey);

  if (baseProcessor) {
    // Move to end for LRU behavior
    processorCache.delete(cacheKey);
    processorCache.set(cacheKey, baseProcessor);
  }

  if (!baseProcessor) {
    
      const { unified } = await import('unified');
      const { default: remarkParse } = await import('remark-parse');
      const { default: remarkBlockRefs } = await import('../plugins/obsidian/block-refs.js');
      const { default: remarkWikiLinks } = await import('../plugins/obsidian/wiki-links.js');
      const { default: remarkTags } = await import('../plugins/obsidian/tags.js');
      const { default: remarkHighlight } = await import('../plugins/obsidian/highlight.js');
      const { default: remarkMath } = await import('remark-math');
      const { default: remarkGfm } = await import('remark-gfm');
      const { default: remarkRehype } = await import('remark-rehype');
      const { default: rehypePageBreaks } = await import('../plugins/layout/page-breaks.js');
      const { default: rehypeCaptions } = await import('../plugins/layout/captions.js');
      const { default: rehypeKatex } = await import('rehype-katex');
      const { default: rehypeSlug } = await import('rehype-slug');
      const { default: rehypeCallouts } = await import('../plugins/obsidian/callouts.js');
      const { default: rehypeToc } = await import('../plugins/layout/toc.js');


    let proc: PipelineBuilder = unified() as unknown as PipelineBuilder;
    proc = proc
      .use(remarkParse)
      .use(remarkBlockRefs)
      .use(remarkWikiLinks, { resolveLinks: options?.obsidian?.resolveLinks })
      .use(remarkTags, { showTags: options?.obsidian?.showTags })
      .use(remarkHighlight);

    if (options?.math?.enabled !== false) {
      await import('katex/contrib/mhchem');
      proc = proc.use(remarkMath);
    }

    if (options?.registry) {
      for (const p of options.registry.getMarkdownPlugins()) {
        proc = proc.use(p.plugin, p.options);
      }
    }

    const rehypeSanitize = (await import('rehype-sanitize')).default;
    const rehypeRaw = (await import('rehype-raw')).default;
    const { defaultSchema } = await import('rehype-sanitize');
    
    // We want to allow some styling/classes if users use them, but block dangerous things
    // like meta refresh, iframes, script, object, embed.
    
    // Strip existing restrictive className rules from defaultSchema
    const cleanAttributes: Record<string, unknown[]> = {};
    for (const [tag, attrs] of Object.entries(defaultSchema.attributes || {})) {
      cleanAttributes[tag] = (attrs as unknown[]).filter((attr: unknown) => 
        attr !== 'className' && (!Array.isArray(attr) || attr[0] !== 'className')
      );
    }
    
    const customSchema = {
      ...defaultSchema,
      tagNames: [...(defaultSchema.tagNames || []), 'span', 'mark', 'caption', 'figure', 'figcaption'],
      protocols: {
        ...(defaultSchema.protocols || {}),
        src: ['http', 'https', 'data', 'file', ''],
      },
      attributes: {
        ...cleanAttributes,
        '*': [...(cleanAttributes['*'] || []), 'className', 'style', 'id'],
        'code': [...(cleanAttributes.code || []), 'dataMermaidMeta'],
        'a': [...(cleanAttributes.a || []), 'dataTarget', 'dataUnresolved'],
        'div': [...(cleanAttributes.div || []), 'dataType'],
      }
    };

    proc = proc
      .use(remarkGfm)
      .use(remarkRehype, { allowDangerousHtml: true })
      .use(() => async (tree: import('hast').Root) => {
        const { visit } = await import('unist-util-visit');
        visit(tree, 'element', node => {
          if (node.tagName === 'code' && typeof node.data?.meta === 'string') {
            node.properties.dataMermaidMeta = node.data.meta;
          }
        });
      })
      .use(rehypeRaw)
      .use(rehypePageBreaks, options?.pageBreaks)
      .use(rehypeSanitize, customSchema)
      .use(rehypeSanitizeStyle)
      .use(rehypeCaptions, options?.captions);

    if (options?.math?.enabled !== false) {
      proc = proc.use(rehypeKatex, {
        strict: options?.math?.strict ?? false,
        macros: options?.math?.macros,
        throwOnError: false,
        errorColor: '#cc0000',
      });
    }

    if (options?.registry) {
      for (const p of options.registry.getHtmlPlugins()) {
        proc = proc.use(p.plugin, p.options);
      }
    }

    proc = proc
      .use(rehypeSlug)
      .use(rehypeCallouts)
      .use(rehypeToc, {
        enable: options?.toc,
        depth: options?.tocDepth,
        title: options?.tocTitle,
        tocPageBreak: options?.tocPageBreak,
      })
      .use(rehypeExpandDetails);

    baseProcessor = proc;
    processorCache.set(cacheKey, baseProcessor);
    if (processorCache.size > 10) {
      const firstKey = processorCache.keys().next().value;
      if (firstKey) processorCache.delete(firstKey);
    }
  }

  // Build the final per-file pipeline:
  //   baseProcessor → mermaid detector (mutates mermaidBlocks, replaces <pre><code.language-mermaid> with placeholders)
  //                 → shiki (highlights remaining code blocks, AFTER mermaid placeholders are already gone)
  //                 → stringify
  
  // Prevent V8 stack overflow from pathologically nested blockquotes
  let maxNestingDepth = 0;
  for (let i = 0, len = markdown.length; i < len; i++) {
    if (markdown[i] === '>') {
      let depth = 0;
      while (i < len && (markdown[i] === '>' || markdown[i] === ' ')) {
        if (markdown[i] === '>') depth++;
        i++;
      }
      if (depth > maxNestingDepth) maxNestingDepth = depth;
      // Skip the rest of the line
      while (i < len && markdown[i] !== '\n') i++;
    } else {
      // Skip the rest of the line
      while (i < len && markdown[i] !== '\n') i++;
    }
  }
  if (maxNestingDepth > 200) {
    throw new Md2PdfError(
      Md2PdfErrorCode.ERR_DOCUMENT_TOO_COMPLEX,
      'Document Too Complex',
      `The document contains blockquote nesting ${maxNestingDepth} levels deep. Maximum supported depth is 200.`
    );
  }

  let file;
  try {
    
      const { rehypeMermaidDetector } = await import('../plugins/mermaid/index.js');
      const { default: rehypeShikiFromHighlighter } = await import('@shikijs/rehype/core');
      const { default: rehypeOutline } = await import('../plugins/layout/outline.js');
      const { default: rehypeStringify } = await import('rehype-stringify');


    file = await baseProcessor()
      .use(rehypeMermaidDetector, { blocks: mermaidBlocks })
      .use(() => rehypeShikiFromHighlighter(shikiHighlighter!, {
        theme: options?.shikiTheme || 'github-light',
        fallbackLanguage: 'txt',
        onError: (err: unknown) => {
          if (err instanceof Error) {
            warnings.push(err.message);
          } else {
            warnings.push(String(err));
          }
        }
      }))
      .use(rehypeOutline, { enable: options?.outline, context: options?.renderContext })
      .use(rehypeStringify, { allowDangerousHtml: true })
      .process(markdown);
  } catch (e) {
    if (e instanceof RangeError) {
      throw new Md2PdfError(
        Md2PdfErrorCode.ERR_DOCUMENT_TOO_COMPLEX,
        'Document Too Complex',
        'The document structure is too deeply nested for the parser to process.'
      );
    }
    throw e;
  }

  // Add any warnings from unified itself
  file.messages.forEach((msg: unknown) => {
    const m = msg as {
      source?: string;
      cause?: { message?: string };
      line?: number;
      place?: { line?: number };
      position?: { start?: { line?: number } };
      node?: { position?: { start?: { line?: number } } };
      reason?: string;
      message?: string;
    };
    if (m.source === 'rehype-katex' && m.cause) {
      let lineNum = m.line || m.place?.line || m.position?.start?.line || m.node?.position?.start?.line;
      if (!lineNum && typeof m.cause?.message === 'string') {
        const errorFrag = m.cause.message.match(/at position \d+:\s*(.+)$/);
        if (errorFrag && errorFrag[1]) {
          const target = errorFrag[1].trim().slice(0, 15);
          if (target) {
            const lines = markdown.split('\n');
            const foundIdx = lines.findIndex((l: string) => l.includes(target));
            if (foundIdx !== -1) lineNum = foundIdx + 1;
          }
        }
      }
      warnings.push(`KaTeX warning (line ${lineNum || 'unknown'}): ${m.cause.message || m.reason}`);
    } else {
      warnings.push(m.reason || m.message || 'Parser warning');
    }
  });
  
  return { html: String(file), warnings };
}
