import { z } from 'zod';

const marginSchema = z.union([
  z.string(),
  z.object({
    top: z.string().optional(),
    bottom: z.string().optional(),
    left: z.string().optional(),
    right: z.string().optional(),
  })
]);

const headerFooterSchema = z.union([
  z.boolean(),
  z.object({
    enabled: z.boolean().optional(),
    template: z.string().optional(),
  })
]);

const baseConfigSchema = z.object({
  offline: z.boolean().optional(),
  addTitle: z.boolean().optional(),
  merge: z.string().optional(),
  watch: z.boolean().optional(),
  watermark: z.string().optional(),
  splitByHeading: z.union([z.literal(1), z.literal(2)]).optional(),
  password: z.string().optional(),
  coverPage: z.string().optional(),
  noLinkUnderline: z.boolean().optional(),
  linkUnderline: z.boolean().optional(),
  linkColor: z.string().optional(),
  theme: z.string().optional(),
  paper: z.enum(['A4', 'Letter', 'Legal', 'A3']).optional(),
  landscape: z.boolean().optional(),
  margin: marginSchema.optional(),
  toc: z.boolean().optional(),
  tocDepth: z.number().min(1).max(6).optional(),
  tocTitle: z.string().optional(),
  tocPageBreak: z.boolean().optional(),
  header: headerFooterSchema.optional(),
  footer: headerFooterSchema.optional(),
  mermaid: z.union([
    z.boolean(),
    z.object({
      enabled: z.boolean().optional(),
      timeout: z.number().optional(),
      theme: z.string().optional(),
      themeVariables: z.record(z.string(), z.string()).optional(),
      maxWidth: z.string().optional(),
      maxHeight: z.string().optional(),
    })
  ]).optional(),
  math: z.union([
    z.boolean(),
    z.object({
      enabled: z.boolean().optional(),
      macros: z.record(z.string(), z.string()).optional(),
      numbering: z.union([z.enum(['document', 'section']), z.literal(false)]).optional(),
      strict: z.boolean().optional(),
    })
  ]).optional(),
  metadata: z.object({
    title: z.string().optional(),
    author: z.string().optional(),
    subject: z.string().optional(),
    keywords: z.array(z.string()).optional(),
    lang: z.string().optional(),
  }).optional(),
  obsidian: z.object({
    vaultRoot: z.string().optional(),
    attachmentFolder: z.string().optional(),
    resolveWikiLinks: z.boolean().optional(),
    embedNotes: z.boolean().optional(),
    maxEmbedDepth: z.number().optional(),
    maxAttachmentSizeMb: z.number().optional(),
  }).optional(),
  pageBreaks: z.object({
    h1NewPage: z.boolean().optional(),
    hrAsPageBreak: z.boolean().optional(),
  }).optional(),
  captions: z.union([
    z.boolean(),
    z.object({
      enable: z.boolean().optional(),
      figures: z.boolean().optional(),
      tables: z.boolean().optional(),
      figLabel: z.string().optional(),
      tabLabel: z.string().optional(),
    })
  ]).optional(),
  output: z.object({
    dir: z.string().optional(),
    filename: z.string().optional(),
    merge: z.boolean().optional(),
  }).optional(),
  outline: z.boolean().optional(),
  fontSize: z.string().optional(),
  lineHeight: z.union([z.string(), z.number()]).optional(),
  pageNumbers: z.union([z.boolean(), z.enum(['bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left'])]).optional(),
  addDate: z.boolean().optional(),
  addFilename: z.boolean().optional(),
  documentMeta: z.boolean().optional(),
  plugins: z.array(z.any()).optional(),
});

const strippedBaseConfigSchema = baseConfigSchema.strip();

export const configSchema = strippedBaseConfigSchema.extend({
  profiles: z.record(z.string(), strippedBaseConfigSchema).optional(),
}).strip();

export function validateConfig(config: unknown) {
  return configSchema.parse(config);
}
