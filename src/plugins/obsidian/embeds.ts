import { resolveAttachmentPath, getBase64DataUri } from './attachments.js';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function resolveObsidianEmbeds(
  markdown: string,
  vaultRoot: string,
  attachmentFolder: string | undefined,
  currentFilePath: string,
  maxEmbedDepth: number = 5,
  maxAttachmentSizeMb: number = 10,
  warnings: string[] = [],
  seen: Set<string> = new Set(),
  depth: number = 0
): Promise<string> {
  // If we've hit the recursion limit, stop
  if (depth >= maxEmbedDepth) {
    warnings.push(`Max embed depth reached (${maxEmbedDepth}). Stopping recursion at: ${currentFilePath}`);
    return markdown;
  }

  // Regex to find ![[target]] or ![[target|alias]]
  const regex = /!\[\[(.*?)\]\]/g;
  
  // Mask code blocks so we don't match embeds inside them
  const maskedMarkdown = markdown.replace(/(`{3,}[\s\S]*?`{3,}|`[^`\n]+`)/g, (match) => ' '.repeat(match.length));
  const matches = [...maskedMarkdown.matchAll(regex)];

  if (matches.length === 0) return markdown;

  let offset = 0;
  let resolvedMarkdown = markdown;

  for (const match of matches) {
    const originalText = match[0];
    const content = match[1];
    
    let target = content;
    let alias = '';
    if (content.includes('|')) {
      const parts = content.split('|');
      target = parts[0];
      alias = parts.slice(1).join('|');
    }

    let section = '';
    if (target.includes('#')) {
      const parts = target.split('#');
      target = parts[0];
      section = parts[1];
    }

    // Resolve the file
    let resolvedPath = await resolveAttachmentPath(target, currentFilePath, vaultRoot, attachmentFolder);

    if (!resolvedPath && !target.match(/\.[a-zA-Z0-9]+$/)) {
      resolvedPath = await resolveAttachmentPath(target + '.md', currentFilePath, vaultRoot, attachmentFolder);
    }

    let replacement = originalText;

    if (resolvedPath) {
      const ext = path.extname(resolvedPath).toLowerCase();
      const imageExts = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif'];

      if (imageExts.includes(ext)) {
        // It's an image
        const dataUri = await getBase64DataUri(resolvedPath, warnings, maxAttachmentSizeMb);
        if (dataUri) {
          // Handle sizing from alias: `300`, `300x200`
          let width = '';
          let height = '';
          if (alias) {
            const trimmedAlias = alias.trim();
            if (trimmedAlias.match(/^\d+$/)) {
              width = trimmedAlias;
            } else if (trimmedAlias.match(/^\d+x\d+$/)) {
              const [w, h] = trimmedAlias.split('x');
              width = w;
              height = h;
            }
          }
          
          if (width || height) {
            replacement = `<img src="${dataUri}" alt="${target}" ${width ? `width="${width}" ` : ''}${height ? `height="${height}" ` : ''}/>`;
          } else {
            replacement = `![${target}](${dataUri})`;
          }
        } else {
          replacement = `> [!FAILURE] Missing Image\n> Could not embed \`${target}\` (file too large or read error).`;
        }
      } else if (ext === '.md' || ext === '') {
        // Transclude note
        let notePath = resolvedPath;
        if (ext === '' && !target.toLowerCase().endsWith('.md')) {
           // Try appending .md if it was omitted
           const withMd = await resolveAttachmentPath(target + '.md', currentFilePath, vaultRoot, attachmentFolder);
           if (withMd) notePath = withMd;
        }

        if (seen.has(notePath)) {
          warnings.push(`Circular embed detected for ${notePath}.`);
          replacement = `> [!WARNING] Circular Embed\n> Circular reference to \`${target}\` detected.`;
        } else if (notePath === currentFilePath) {
          replacement = `> [!WARNING] Self Embed\n> Cannot embed a note into itself (\`${target}\`).`;
        } else {
          try {
            let noteContent = await fs.readFile(notePath, 'utf-8');
            
            // Strip frontmatter from embedded note
            noteContent = noteContent.replace(/^---\n[\s\S]*?\n---\n/, '');

            // Handle section extraction
            if (section) {
              if (section.startsWith('^')) {
                // Block reference
                const blockId = section.substring(1);
                const escapedId = blockId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const marker = new RegExp(`(?:^|\\s)\\^${escapedId}(?=\\s|$)`);
                const lines = noteContent.split('\n');
                const markerLine = lines.findIndex(line => marker.test(line));
                if (markerLine < 0) {
                  noteContent = `> [!WARNING] Missing Block\n> Block \`^${blockId}\` not found in \`${target}\`.`;
                } else {
                  let start = markerLine;
                  while (start > 0 && lines[start - 1].trim() && !/^#{1,6}\s/.test(lines[start - 1])) start--;
                  noteContent = lines.slice(start, markerLine + 1).join('\n').replace(marker, '').trim();
                }
              } else {
                // Heading section
                const lines = noteContent.split('\n');
                const escapedName = section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const headingPattern = new RegExp(`^(#{1,6})\\s+${escapedName}\\s*$`, 'i');

                let sectionLevel = -1;
                let inSection = false;
                const sectionLines: string[] = [];

                for (const line of lines) {
                  if (!inSection) {
                    const m = headingPattern.exec(line);
                    if (m) {
                      sectionLevel = m[1].length;
                      inSection = true;
                    }
                  } else {
                    const nextHeading = /^(#{1,6})\s/.exec(line);
                    if (nextHeading && nextHeading[1].length <= sectionLevel) break;
                    sectionLines.push(line);
                  }
                }

                if (inSection) {
                  noteContent = sectionLines.join('\n').trim();
                } else {
                  noteContent = `> [!WARNING] Missing Section\n> Section \`#${section}\` not found in \`${target}\`.`;
                }
              }
            }

            // Dynamically calculate the embedding context's heading level to correctly nest embedded headings.
            const precedingText = markdown.slice(0, match.index);
            const lastHeadingMatch = [...precedingText.matchAll(/^#{1,6}\s+/gm)].pop();
            const currentLevel = lastHeadingMatch ? lastHeadingMatch[0].trim().length : 0;
            
            if (currentLevel > 0) {
              noteContent = noteContent.replace(/^(#{1,6})\s+/gm, (m, h) => {
                const newLevel = Math.min(6, h.length + currentLevel - 1); // rough adjustment
                return '#'.repeat(newLevel) + ' ';
              });
            }

            // Wrap in a div or blockquote to style transclusion
            replacement = `\n<div class="markdown-embed">\n\n${noteContent}\n\n</div>\n`;

            // Recursively process embeds inside the embedded note!
            const newSeen = new Set(seen);
            newSeen.add(currentFilePath); // Add the current file to the seen list
            
            replacement = await resolveObsidianEmbeds(
              replacement,
              vaultRoot,
              attachmentFolder,
              notePath,
              maxEmbedDepth,
              maxAttachmentSizeMb,
              warnings,
              newSeen,
              depth + 1
            );

          } catch {
            replacement = `> [!FAILURE] Error Reading Note\n> Could not read \`${target}\`.`;
          }
        }
      }
    } else {
      warnings.push(`attachment "${target}" not found`);
      replacement = `> [!FAILURE] Missing Attachment\n> \`${target}\` not found.`;
    }

    const startIndex = match.index! + offset;
    resolvedMarkdown = resolvedMarkdown.slice(0, startIndex) + replacement + resolvedMarkdown.slice(startIndex + originalText.length);
    offset += replacement.length - originalText.length;
  }

  return resolvedMarkdown;
}
