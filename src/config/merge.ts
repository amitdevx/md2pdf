import type { Md2PdfConfig } from '../types/config.js';
import type { ConvertOptions } from '../types/index.js';

function isObject(item: unknown): item is Record<string, unknown> {
  return Boolean(item && typeof item === 'object' && !Array.isArray(item));
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function deepMerge<T extends object>(target: T, source: unknown): T {
  if (!source || typeof source !== 'object') return target;
  const output = Object.assign(Object.create(null), target);
  if (isObject(target) && isObject(source)) {
    const s = source as Record<string, unknown>;
    const t = target as Record<string, unknown>;
    Object.keys(s).forEach(key => {
      if (FORBIDDEN_KEYS.has(key)) return;
      const tVal = t[key];
      const sVal = s[key];
      if (Array.isArray(tVal) && Array.isArray(sVal)) {
        output[key] = [...tVal, ...sVal];
      } else if (isObject(sVal)) {
        if (!(key in t)) {
          output[key] = sVal;
        } else {
          // A primitive target cannot be recursively merged. Preserve the
          // boolean shorthand for feature settings when a profile adds fields.
          const featureKey = ['mermaid', 'math', 'header', 'footer', 'captions'].includes(key);
          const targetObject = isObject(tVal) ? tVal
            : typeof tVal === 'boolean' && featureKey
              ? { [key === 'captions' ? 'enable' : 'enabled']: tVal }
              : {};
          output[key] = deepMerge(targetObject, sVal);
        }
      } else {
        output[key] = sVal;
      }
    });
  }
  return output as T;
}

export function mergeConfig(
  base: Md2PdfConfig,
  profileName?: string | Record<string, any>,
  cliFlags?: Record<string, any>
): ConvertOptions {
  if (typeof profileName === 'object' && profileName !== null && cliFlags === undefined) {
    cliFlags = profileName;
    profileName = undefined;
  }
  let merged: Md2PdfConfig = deepMerge({}, base);

  if (typeof profileName === 'string' && base.profiles && base.profiles[profileName]) {
    merged = deepMerge(merged, base.profiles[profileName]);
  }
  
  if (cliFlags) {
    // Top-level CLI overrides
    if (cliFlags.offline !== undefined) merged.offline = cliFlags.offline;
    if (cliFlags.addTitle !== undefined) merged.addTitle = cliFlags.addTitle;
    if (cliFlags.theme !== undefined) merged.theme = cliFlags.theme;
    if (cliFlags.paper !== undefined) merged.paper = cliFlags.paper;
    if (cliFlags.margin !== undefined) merged.margin = cliFlags.margin;
    if (cliFlags.toc !== undefined) merged.toc = cliFlags.toc;
    if (cliFlags.tocDepth !== undefined) merged.tocDepth = cliFlags.tocDepth;
    if (cliFlags.tocTitle !== undefined) merged.tocTitle = cliFlags.tocTitle;
    if (cliFlags.tocPageBreak !== undefined) merged.tocPageBreak = cliFlags.tocPageBreak;
    
    // Header/footer
    if (cliFlags.header !== undefined) {
      if (typeof merged.header !== 'object') merged.header = { enabled: cliFlags.header };
      else merged.header.enabled = cliFlags.header;
    }
    if (cliFlags.pageNumbers !== undefined) merged.pageNumbers = cliFlags.pageNumbers;
    if (cliFlags.addDate !== undefined) merged.addDate = cliFlags.addDate;
    if (cliFlags.addFilename !== undefined) merged.addFilename = cliFlags.addFilename;
    if (cliFlags.documentMeta !== undefined) merged.documentMeta = cliFlags.documentMeta;
    if (cliFlags.outline !== undefined) merged.outline = cliFlags.outline;
    if (cliFlags.fontSize !== undefined) merged.fontSize = cliFlags.fontSize;
    if (cliFlags.lineHeight !== undefined) merged.lineHeight = cliFlags.lineHeight;
    if (cliFlags.headerTemplate !== undefined) {
      if (typeof merged.header !== 'object') merged.header = { template: cliFlags.headerTemplate };
      else merged.header.template = cliFlags.headerTemplate;
    }
    if (cliFlags.footer !== undefined) {
      if (typeof merged.footer !== 'object') merged.footer = { enabled: cliFlags.footer };
      else merged.footer.enabled = cliFlags.footer;
    }
    if (cliFlags.footerTemplate !== undefined) {
      if (typeof merged.footer !== 'object') merged.footer = { template: cliFlags.footerTemplate };
      else merged.footer.template = cliFlags.footerTemplate;
    }

    // Mermaid
    if (cliFlags.mermaidTheme !== undefined || cliFlags.mermaidTimeout !== undefined) {
      if (typeof merged.mermaid !== 'object') merged.mermaid = {};
      if (cliFlags.mermaidTheme !== undefined) merged.mermaid.theme = cliFlags.mermaidTheme;
      if (cliFlags.mermaidTimeout !== undefined) merged.mermaid.timeout = Number(cliFlags.mermaidTimeout);
    }

    // Math
    if (cliFlags.math !== undefined) {
      if (typeof merged.math !== 'object') merged.math = { enabled: cliFlags.math };
      else merged.math.enabled = cliFlags.math;
    }

    // Obsidian
    if (cliFlags.resolveLinks !== undefined || cliFlags.vaultRoot !== undefined || cliFlags.attachmentFolder !== undefined || cliFlags.maxAttachmentSize !== undefined) {
      if (typeof merged.obsidian !== 'object') merged.obsidian = {};
      if (cliFlags.resolveLinks !== undefined) merged.obsidian.resolveWikiLinks = cliFlags.resolveLinks;
      if (cliFlags.vaultRoot !== undefined) merged.obsidian.vaultRoot = cliFlags.vaultRoot;
      if (cliFlags.attachmentFolder !== undefined) merged.obsidian.attachmentFolder = cliFlags.attachmentFolder;
      if (cliFlags.maxAttachmentSize !== undefined) merged.obsidian.maxAttachmentSizeMb = Number(cliFlags.maxAttachmentSize);
    }
    
    // Page breaks
    if (cliFlags.hrPageBreak !== undefined || cliFlags.h1NewPage !== undefined) {
      if (typeof merged.pageBreaks !== 'object') merged.pageBreaks = {};
      if (cliFlags.hrPageBreak !== undefined) merged.pageBreaks.hrAsPageBreak = cliFlags.hrPageBreak;
      if (cliFlags.h1NewPage !== undefined) merged.pageBreaks.h1NewPage = cliFlags.h1NewPage;
    }

    // Auto captions
    if (typeof merged.captions === 'boolean') {
      merged.captions = { enable: merged.captions };
    }
    if (cliFlags.figureCaptions !== undefined || cliFlags.tableCaptions !== undefined) {
      if (typeof merged.captions !== 'object' || merged.captions === null) {
        merged.captions = { enable: true };
      } else {
        merged.captions.enable = true;
      }
      if (cliFlags.figureCaptions !== undefined) merged.captions.figures = cliFlags.figureCaptions;
      if (cliFlags.tableCaptions !== undefined) merged.captions.tables = cliFlags.tableCaptions;
    }

    // Output
    if (cliFlags.output !== undefined) {
      if (typeof merged.output !== 'object') merged.output = { filename: cliFlags.output };
      else merged.output.filename = cliFlags.output;
    }
  }

  // Map to ConvertOptions
  return {
    input: cliFlags?.input || '',
    watch: cliFlags?.watch ?? merged.watch,
    splitByHeading: cliFlags?.splitByHeading ?? merged.splitByHeading,
    merge: cliFlags?.merge || merged.merge || (merged.output?.merge ? merged.output.filename || 'merged.pdf' : undefined),
    output: merged.output?.filename || merged.output?.dir || cliFlags?.output || 'output.pdf',
    landscape: cliFlags?.landscape ?? merged.landscape,
    paper: (merged.paper || 'A4') as ConvertOptions['paper'],
    margin: typeof merged.margin === 'string' ? merged.margin : (merged.margin ? `${merged.margin.top||0} ${merged.margin.right||0} ${merged.margin.bottom||0} ${merged.margin.left||0}` : '20mm'),
    marginTop: cliFlags?.marginTop || (typeof merged.margin === 'object' ? merged.margin.top : undefined),
    marginBottom: cliFlags?.marginBottom || (typeof merged.margin === 'object' ? merged.margin.bottom : undefined),
    marginLeft: cliFlags?.marginLeft || (typeof merged.margin === 'object' ? merged.margin.left : undefined),
    marginRight: cliFlags?.marginRight || (typeof merged.margin === 'object' ? merged.margin.right : undefined),
    permissiveMermaid: cliFlags?.permissiveMermaid ?? (typeof merged.mermaid === 'object' && merged.mermaid !== null && 'permissive' in merged.mermaid ? Boolean((merged.mermaid as { permissive?: boolean }).permissive) : false),
    toc: merged.toc ?? false,
    tocDepth: merged.tocDepth ?? 3,
    tocTitle: merged.tocTitle ?? 'Table of Contents',
    tocPageBreak: cliFlags?.tocPageBreak ?? merged.tocPageBreak ?? false,
    fontSize: merged.fontSize,
    lineHeight: merged.lineHeight,
    pageNumbers: merged.pageNumbers,
    addDate: merged.addDate,
    addFilename: merged.addFilename,
    documentMeta: merged.documentMeta,
    outline: merged.outline,
    header: merged.header,
    footer: merged.footer,
    theme: merged.theme || 'default',
    explicitCliTheme: cliFlags?.theme !== undefined,
    mermaid: {
      enabled: typeof merged.mermaid === 'object' ? (merged.mermaid.enabled !== false) : (merged.mermaid !== false),
      theme: typeof merged.mermaid === 'object' && merged.mermaid !== null && 'theme' in merged.mermaid ? (merged.mermaid.theme as ConvertOptions['mermaid'] extends { theme?: infer T } ? T : never) : undefined,
      explicitCliTheme: cliFlags?.mermaidTheme !== undefined,
      themeVariables: typeof merged.mermaid === 'object' ? merged.mermaid.themeVariables : undefined,
      timeout: typeof merged.mermaid === 'object' ? merged.mermaid.timeout : 30000,
      maxWidth: typeof merged.mermaid === 'object' ? merged.mermaid.maxWidth : undefined,
      maxHeight: typeof merged.mermaid === 'object' ? merged.mermaid.maxHeight : undefined,
    },
    math: {
      enabled: typeof merged.math === 'object' ? (merged.math.enabled !== false) : (merged.math !== false),
      macros: typeof merged.math === 'object' ? merged.math.macros : undefined,
      numbering: typeof merged.math === 'object' ? merged.math.numbering : undefined,
      strict: typeof merged.math === 'object' ? merged.math.strict : false,
    },
    pageBreaks: {
      hrAsPageBreak: merged.pageBreaks?.hrAsPageBreak ?? false,
      h1NewPage: merged.pageBreaks?.h1NewPage ?? false,
    },
    obsidian: {
      resolveLinks: cliFlags?.resolveLinks ?? merged.obsidian?.resolveWikiLinks ?? false,
      showTags: !cliFlags?.hideTags,
      vaultRoot: merged.obsidian?.vaultRoot,
      attachmentFolder: merged.obsidian?.attachmentFolder,
      maxAttachmentSizeMb: merged.obsidian?.maxAttachmentSizeMb,
      embedNotes: merged.obsidian?.embedNotes,
      maxEmbedDepth: merged.obsidian?.maxEmbedDepth,
    },
    metadata: merged.metadata ? {
      ...merged.metadata,
      keywords: Array.isArray(merged.metadata.keywords) 
        ? merged.metadata.keywords.join(', ') 
        : merged.metadata.keywords
    } : undefined,
    plugins: merged.plugins,
    cache: cliFlags?.cache !== false && !merged.plugins?.length,
    offline: cliFlags?.offline !== undefined ? cliFlags.offline : (merged.offline ?? false),
    addTitle: cliFlags?.addTitle !== undefined ? cliFlags.addTitle : (merged.addTitle ?? (cliFlags?.title !== undefined)),
    title: cliFlags?.title !== undefined ? cliFlags.title : merged.metadata?.title,
    watermark: cliFlags?.watermark || merged.watermark,
    password: cliFlags?.password || merged.password,
    coverPage: cliFlags?.coverPage || merged.coverPage,
    noLinkUnderline: (cliFlags?.linkUnderline === false) || cliFlags?.noLinkUnderline || merged.noLinkUnderline || (merged.linkUnderline === false),
    linkColor: cliFlags?.linkColor || merged.linkColor,
    captions: typeof merged.captions === 'object' && merged.captions !== null ? {
      enable: merged.captions.enable !== false,
      figures: merged.captions.figures ?? (cliFlags?.tableCaptions !== undefined ? false : true),
      tables: merged.captions.tables ?? (cliFlags?.figureCaptions !== undefined ? false : true),
      figLabel: merged.captions.figLabel,
      tabLabel: merged.captions.tabLabel,
    } : (merged.captions === true ? {
      enable: true,
      figures: cliFlags?.tableCaptions !== undefined ? false : true,
      tables: cliFlags?.figureCaptions !== undefined ? false : true,
    } : undefined),
  };
}
