/**
 * convert.ts - CLI orchestrator (~100 lines)
 *
 * Responsibilities:
 *   1. Resolve globs → concrete file paths
 *   2. Load config
 *   3. Emit early errors (no input, vault root, unsupported flags)
 *   4. Validate all inputs via validateInputFiles()
 *   5. Route to handleSingle() or handleBatch()
 *
 * The actual conversion logic lives in:
 *   src/commands/handlers/single.ts  - single file fast-path + cache bypass
 *   src/commands/handlers/batch.ts   - concurrent worker pool
 */
import fs from 'node:fs';
import path from 'node:path';
import pc from 'picocolors';
import { loadConfig } from '../config/loader.js';
import { jsonOut, renderCliError, EXIT, emitJsonErrorAndExit } from '../cli/formatter.js';
import type { Md2PdfError } from '../errors/index.js';

import type { CliOptions } from '../cli/options.js';
import { validateInputFiles } from '../validation/index.js';
import { handleSingle } from './handlers/single.js';
import { handleBatch } from './handlers/batch.js';
import { getMd2PdfHome } from '../core/home.js';
import { watchFiles } from '../features/watch.js';
import { splitMarkdownByHeading } from '../features/split.js';
import { mergeConfig } from '../config/merge.js';
import type { Md2PdfConfig } from '../types/config.js';

export async function runConvert(inputsRaw: string[], options: CliOptions) {
  let scratchDirToCleanup: string | undefined;
  try {
  let inputs: string[] = [];
  if (options.stdin) {
    const rawMarkdown = await new Promise<string>((resolve, reject) => {
      let data = '';
      let byteCount = 0;
      const MAX_STDIN_BYTES = 100 * 1024 * 1024; // 100MB for batch piping
      process.stdin.setEncoding('utf-8');
      process.stdin.on('data', chunk => {
        byteCount += Buffer.byteLength(chunk, 'utf-8');
        if (byteCount > MAX_STDIN_BYTES) {
          process.stdin.destroy();
          reject(new Error('ERR_FILE_TOO_LARGE: Stdin input exceeds maximum size.'));
          return;
        }
        data += chunk;
      });
      process.stdin.on('error', reject);
      process.stdin.on('end', () => resolve(data));
    });

    let chunks: string[] = [];
    if (rawMarkdown.includes('\0')) {
      chunks = rawMarkdown.split('\0').filter(s => s.trim().length > 0);
    } else if (options.merge) {
      chunks = rawMarkdown.split('\n---\n').filter(s => s.trim().length > 0);
    } else {
      chunks = [rawMarkdown];
    }
    
    if (chunks.length === 1 || chunks.length === 0) {
      // Just write to one scratch file so core doesn't hang trying to read exhausted stdin
      const baseTemp = path.join(getMd2PdfHome(), 'temp');
      if (!fs.existsSync(baseTemp)) fs.mkdirSync(baseTemp, { recursive: true });
      const scratchDir = fs.mkdtempSync(path.join(baseTemp, 'md2pdf-stdin-'));
      scratchDirToCleanup = scratchDir;
      const tempPath = path.join(scratchDir, 'stdin.md');
      fs.writeFileSync(tempPath, chunks.length > 0 ? chunks[0] : '');
      inputs = [tempPath];
    } else if (chunks.length > 1) {
      const baseTemp = path.join(getMd2PdfHome(), 'temp');
      if (!fs.existsSync(baseTemp)) fs.mkdirSync(baseTemp, { recursive: true });
      const scratchDir = fs.mkdtempSync(path.join(baseTemp, 'md2pdf-stdin-'));
      scratchDirToCleanup = scratchDir;
      inputs = chunks.map((chunk, idx) => {
        const tempPath = path.join(scratchDir, `stdin-part${idx + 1}.md`);
        fs.writeFileSync(tempPath, chunk);
        return tempPath;
      });
    } else {
      inputs = ['-']; // empty stdin fallback
    }
  } else {
    const shellCwd = process.cwd();
    for (const raw of inputsRaw) {
      // Resolve relative to shell cwd before checking existence
      const resolved = path.resolve(shellCwd, raw);
      if (fs.existsSync(resolved)) {
        if (fs.statSync(resolved).isDirectory()) {
          const pattern = options.recursive ? '**/*.md' : '*.md';
          // ponytail: Use native fs.promises.glob (Node >= 22)
          for await (const entry of fs.promises.glob(pattern, { cwd: resolved })) {
            if (entry.includes('node_modules')) continue;
            inputs.push(path.resolve(resolved, entry));
          }
        } else {
          if (resolved.toLowerCase().endsWith('.pdf')) {
            throw new Error(`ERR_INVALID_INPUT: Cannot process PDF file '${raw}' as main input. md2pdf converts Markdown to PDF. Existing PDFs can only be attached as cover pages.`);
          }
          inputs.push(resolved);
        }
        continue;
      }
      const normalizedPattern = raw.replace(/\\/g, '/');
      const isDynamic = /[*?[{]/.test(normalizedPattern);
      if (isDynamic) {
        // Pass explicit cwd so native glob resolves against user shell dir
        for await (const entry of fs.promises.glob(normalizedPattern, { cwd: shellCwd })) {
          if (entry.toLowerCase().endsWith('.pdf') || entry.includes('node_modules')) continue;
          inputs.push(path.resolve(shellCwd, entry));
        }
      } else {
        if (resolved.toLowerCase().endsWith('.pdf')) {
          throw new Error(`ERR_INVALID_INPUT: Cannot process PDF file '${raw}' as main input. md2pdf converts Markdown to PDF. Existing PDFs can only be attached as cover pages.`);
        }
        // Not a glob, just push the resolved path (validation will give proper error)
        inputs.push(resolved);
      }
    }
    inputs = Array.from(new Set(inputs));
  }

  if (inputs.length === 0) {
    if (options.jsonErrors) {
      jsonOut({ success: false, error: { code: 'ERR_NO_INPUT', title: 'Missing Input', reason: 'No input files found matching the provided arguments.' } });
    } else {
      console.error(pc.red('✖ No input files found matching the provided arguments.'));
    }
    process.exit(EXIT.USAGE_ERROR);
  }

  let resolvedConfig: Md2PdfConfig = {};
  try {
    const result = await loadConfig(process.cwd(), options.config);
    resolvedConfig = result.config;
  } catch (err: unknown) {
    const cfgErr = err as { title?: string; reason?: string; message?: string };
    if (options.jsonErrors) {
      emitJsonErrorAndExit('ERR_CONFIG_ERROR', cfgErr.title || 'Config Error', cfgErr.reason || cfgErr.message || 'Invalid configuration');
    }
    console.error(pc.red(`\n✖ ${cfgErr.title || 'Config Error'}`));
    console.error(cfgErr.reason || cfgErr.message);
    process.exit(EXIT.USAGE_ERROR);
  }

  const effective = mergeConfig(resolvedConfig, options.profile, options);
  const profile = options.profile ? resolvedConfig.profiles?.[options.profile] : undefined;
  options = {
    ...options,
    watch: options.watch ?? effective.watch,
    splitByHeading: options.splitByHeading ?? effective.splitByHeading,
    merge: options.merge ?? effective.merge,
    password: options.password ?? effective.password,
    vaultRoot: options.vaultRoot ?? effective.obsidian?.vaultRoot,
    output: options.output ?? (resolvedConfig.output || profile?.output ? effective.output
      : typeof effective.merge === 'string' ? effective.merge : undefined),
  };
  const cliFlags: Record<string, unknown> = { ...options };
  if (cliFlags.title) {
    cliFlags.addTitle = true;
  }
  if (typeof cliFlags.browser === 'string') {
    process.env.MD2PDF_BROWSER = cliFlags.browser;
  }

  if (process.env.MD2PDF_BROWSER && !fs.existsSync(process.env.MD2PDF_BROWSER)) {
    if (options.jsonErrors) {
      emitJsonErrorAndExit('ERR_INVALID_BROWSER', 'Browser Not Found', `The specified browser executable does not exist at '${process.env.MD2PDF_BROWSER}'.`);
    } else {
      const { Md2PdfError, Md2PdfErrorCode } = await import('../errors/index.js');
      renderCliError(new Md2PdfError(Md2PdfErrorCode.ERR_INVALID_BROWSER, 'Browser Not Found', `The specified browser executable does not exist at '${process.env.MD2PDF_BROWSER}'.`), options);
      process.exit(EXIT.USAGE_ERROR);
    }
  }


  if (typeof cliFlags.vaultRoot === 'string' && !fs.existsSync(cliFlags.vaultRoot)) {
    if (options.jsonErrors) {
      emitJsonErrorAndExit('ERR_VAULT_ROOT_NOT_FOUND', 'Vault Root Not Found', `--vault-root '${cliFlags.vaultRoot}' does not exist.`);
    } else {
      console.error(pc.red(`✖ --vault-root '${cliFlags.vaultRoot}' does not exist.`));
      process.exit(EXIT.USAGE_ERROR);
    }
  }

  if (!options.jsonErrors) {
    if (cliFlags.noTitle) {
      console.warn(pc.yellow('⚠  --no-title is deprecated and has no effect; title injection is now opt-in via --add-title'));
    }
    if (cliFlags.addDate) {
      console.warn(pc.yellow('⚠  --add-date is deprecated and has no effect; use header/footer templates instead'));
    }
    if (cliFlags.addFilename) {
      console.warn(pc.yellow('⚠  --add-filename is deprecated and has no effect; use header/footer templates instead'));
    }
    if (cliFlags.documentMeta) {
      console.warn(pc.yellow('⚠  --document-meta is deprecated and has no effect; use header/footer templates instead'));
    }
    if ((cliFlags.tocDepth || cliFlags.tocTitle || cliFlags.tocPageBreak) && !cliFlags.toc) {
      console.warn(pc.yellow('Warning: --toc-depth / --toc-title / --toc-page-break have no effect without --toc'));
    }
    if (cliFlags.headerTemplate && !cliFlags.header) {
      console.warn(pc.yellow('⚠  --header-template has no effect without --header'));
    }
    if (cliFlags.footerTemplate && !cliFlags.footer) {
      console.warn(pc.yellow('⚠  --footer-template has no effect without --footer'));
    }
  }

  const inputSourceDirectory = inputsRaw.some(raw => {
    const resolved = path.resolve(raw);
    return fs.existsSync(resolved) && fs.statSync(resolved).isDirectory();
  });
  const isBatch = inputs.length > 1 || inputSourceDirectory || Boolean(cliFlags.merge);
  if (cliFlags.merge) {
    const target = options.output || 'merged.pdf';
    const directory = target.endsWith('/') || target.endsWith(path.sep) ||
      (fs.existsSync(target) && fs.statSync(target).isDirectory());
    options.output = directory ? path.join(target, 'merged.pdf') : target;
    cliFlags.output = options.output;
  }

  if (isBatch && options.output && !cliFlags.merge) {
    let outputStat: fs.Stats | null = null;
    try {
      outputStat = fs.statSync(options.output);
    } catch { /* ignore */ }
    if (outputStat && !outputStat.isDirectory()) {
      if (options.jsonErrors) {
        emitJsonErrorAndExit('ERR_INVALID_INPUT', 'Output must be a Directory', `The output path '${options.output}' already exists and is not a directory.`);
      } else {
        console.error(pc.red(`✖ The output path '${options.output}' already exists and is not a directory.`));
        console.error(pc.dim('  When converting multiple files, --output must be a directory.'));
        process.exit(EXIT.USAGE_ERROR);
      }
    }
    if (!outputStat && !options.dryRun) {
      fs.mkdirSync(options.output, { recursive: true });
    }
  } else if (!isBatch && options.output) {
    const outputStat = fs.existsSync(options.output) ? fs.statSync(options.output) : null;
    // In split mode the output is always a directory (we'll produce multiple files)
    if (cliFlags.splitByHeading) {
      // Ensure the directory exists; we'll route files into it later
      if (!options.dryRun) {
        fs.mkdirSync(options.output, { recursive: true });
      }
    } else if (outputStat?.isDirectory()) {
      if (options.jsonErrors) {
        emitJsonErrorAndExit('ERR_INVALID_INPUT', 'Output is a Directory', `The output path '${options.output}' is a directory. Provide a file path, e.g. --output report.pdf`);
      } else {
        console.error(pc.red(`✖ Output path '${options.output}' is a directory, not a file.`));
        console.error(pc.dim('  Provide a full file path, e.g. --output report.pdf'));
        process.exit(EXIT.USAGE_ERROR);
      }
    } else if (!path.extname(options.output)) {
      if (!options.jsonErrors) console.warn(pc.yellow(`⚠ Output path has no .pdf extension - appending`));
      options.output += '.pdf';
      cliFlags.output = options.output;
    }
  }

  if (options.dryRun) {
    if (!options.jsonErrors && !options.quiet) {
      console.log(pc.cyan(`\n[PREVIEW] Dry Run Mode: ${inputs.length} file(s) matched`));
    }
    for (const input of inputs) {
      let out = options.output;
      if (isBatch && options.output && !cliFlags.merge) {
        out = path.join(options.output, path.basename(input).replace(/\.md$/i, '.pdf'));
      } else if (!out) {
        out = input.replace(/\.md$/i, '.pdf');
      }
      if (options.jsonErrors) {
        console.log(JSON.stringify({ type: 'dry-run', input, output: path.resolve(out) }));
      } else if (!options.quiet) {
        console.log(`  ${pc.gray(input)} -> ${pc.green(out)}`);
      }
    }
    process.exitCode = 0;
    return;
  }

  const validationResult = validateInputFiles(inputs, isBatch, options);
  

  for (const err of validationResult.errors) {
    
    if (err.isFatal) {
      const fatalErr = (err.error || err) as Md2PdfError;
      if (options.jsonErrors) {
        jsonOut({ success: false, error: { code: fatalErr.code, title: fatalErr.title || 'Error', reason: fatalErr.reason || fatalErr.message } });
      } else {
        renderCliError(fatalErr, options);
      }
      process.exitCode = fatalErr.code === 'ERR_PATH_TRAVERSAL' ? EXIT.USAGE_ERROR : EXIT.ENVIRONMENT_ERROR;
      process.exit(process.exitCode);
    }
  }

  const runHandlers = async () => {
    let scratchDir: string | undefined;
    try {
      let finalInputs = inputs;
    let originalPaths: Record<string, string> | undefined;

    if (cliFlags.splitByHeading) {
      const scratchRoot = path.join(getMd2PdfHome(), 'splits');
      fs.mkdirSync(scratchRoot, { recursive: true });
      scratchDir = fs.mkdtempSync(path.join(scratchRoot, 'run-'));
      cliFlags.__splitOutputs = {};
      finalInputs = [];
      originalPaths = {};
      // Reserve unsplit destinations too, including names such as chapter-part1.md.
      const outputKey = (dir: string, name: string) => path.resolve(dir, name).normalize('NFC').toLowerCase();
      const reserved = new Set(inputs.map(input =>
        outputKey(options.output || path.dirname(input), path.parse(input).name + '.pdf')));
      
      for (const input of inputs) {
        if (input === '-') { finalInputs.push(input); continue; }
        if (validationResult.errors.some(e => e.input === input)) {
          finalInputs.push(input); // pass through to handler so it logs the error
          continue;
        }
        const content = fs.readFileSync(input, 'utf-8');
        const splits = splitMarkdownByHeading(content, cliFlags.splitByHeading as 1 | 2);
        if (splits.length === 1) {
          finalInputs.push(input);
        } else {
          const dir = options.output || path.dirname(input);
          const stem = path.parse(input).name;
          let base = stem;
          let suffix = 2;
          while (splits.some((_, i) => reserved.has(outputKey(dir, `${base}-part${i + 1}.pdf`)))) {
            base = `${stem}-${suffix++}`;
          }
          splits.forEach((partContent, idx) => {
            reserved.add(outputKey(dir, `${base}-part${idx + 1}.pdf`));
            const splitPath = path.join(scratchDir!, `${finalInputs.length}-${base}-part${idx + 1}.md`);
            (cliFlags.__splitOutputs as Record<string, string>)[splitPath] = path.join(dir, `${base}-part${idx + 1}.pdf`);
            fs.writeFileSync(splitPath, partContent);
            finalInputs.push(splitPath);
            originalPaths![splitPath] = input;
          });
        }
      }
    }

    // Force batch mode if splitting produced multiple files
    const effectiveBatch = isBatch || finalInputs.length > 1;

    if (effectiveBatch) {
      await handleBatch(finalInputs, options, cliFlags, resolvedConfig, validationResult);
    } else {
      await handleSingle(finalInputs[0], options, cliFlags, resolvedConfig, validationResult);
    }
    } catch (e) {
      if (options.jsonErrors) {
        emitJsonErrorAndExit('ERR_UNKNOWN', 'Internal Error', e instanceof Error ? e.message : String(e));
      } else {
        console.error(pc.red(e instanceof Error ? e.message : String(e)));
        process.exit(EXIT.INTERNAL_BUG);
      }
    } finally {
      if (scratchDir) {
        if (fs.existsSync(scratchDir)) {
          fs.rmSync(scratchDir, { recursive: true, force: true });
        }
      }
    }
  };

  if (cliFlags.watch) {
    options.force = true;
    cliFlags.force = true;
    const watchRoots = inputsRaw.map(raw => {
      const wildcard = raw.search(/[*?[{]/);
      if (wildcard >= 0) {
        const prefix = raw.slice(0, wildcard);
        return path.resolve(prefix.endsWith(path.sep) ? prefix : path.dirname(prefix));
      }
      const resolved = path.resolve(raw);
      return fs.existsSync(resolved) && fs.statSync(resolved).isDirectory() ? resolved : path.dirname(resolved);
    });
    if (typeof options.vaultRoot === 'string') watchRoots.push(path.resolve(options.vaultRoot));
    const rebuild = async () => {
      let hasInput = false;
      for (const raw of inputsRaw) {
        const resolved = path.resolve(raw);
        if (fs.existsSync(resolved)) {
          if (fs.statSync(resolved).isFile()) { hasInput = true; break; }
          if (fs.statSync(resolved).isDirectory()) {
            for await (const entry of fs.promises.glob(options.recursive ? '**/*.md' : '*.md', { cwd: resolved })) {
              hasInput = Boolean(entry);
              break;
            }
            if (hasInput) break;
          }
        } else if (/[*?[{]/.test(raw)) {
          for await (const entry of fs.promises.glob(raw, { cwd: process.cwd() })) {
            hasInput = Boolean(entry);
            break;
          }
          if (hasInput) break;
        }
      }
      if (hasInput) await runConvert(inputsRaw, { ...options, watch: false, force: true });
    };
    await watchFiles(inputs, rebuild, watchRoots);
  } else {
    await runHandlers();
  }
  } finally {
    if (scratchDirToCleanup) {
      try { fs.rmSync(scratchDirToCleanup, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }
}
