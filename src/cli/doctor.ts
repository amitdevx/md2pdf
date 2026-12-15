import { Command } from 'commander';
import ora from 'ora';
import pc from 'picocolors';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { EXIT } from './formatter.js';
import { Md2PdfError, Md2PdfErrorCode } from '../errors/index.js';
import { detectBrowserError } from '../errors/detect.js';
import { getRecommendation } from '../errors/recommendations.js';
import { getMd2PdfHome } from '../core/home.js';
import { createHash, randomBytes } from 'node:crypto';
import { getProjectRoot } from '../utils/path.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function getPkgData() {
  try {
    const pkgPath = path.resolve(__dirname, '../../package.json');
    if (fs.existsSync(pkgPath)) {
      return JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
    }
  } catch {
    // Ignore
  }
  return { version: 'unknown', dependencies: {} };
}

export default new Command('doctor')
  .description('Check system health and prerequisites')
  .option('--json', 'Output results in JSON format')
  .action(async (options: { json?: boolean }) => {
    const pkg = getPkgData();
    const results = {
      node: process.version,
      playwright: pkg.dependencies['playwright-core'] || 'unknown',
      md2pdf: pkg.version,
      platform: process.platform,
      checks: {
        browserInstalled: false,
        browserLaunch: false,
        htmlRender: false,
        pdfGenerate: false,
        mermaidRender: false,
        filesystem: false
      },
      checkSource: { browser: 'not tested' as 'checked now' | 'cached' | 'not tested', mermaid: 'not tested' as 'checked now' | 'cached' | 'not tested' },
      errorContext: null as Record<string, unknown> | null,
    };
    const healthCacheFile = path.join(getMd2PdfHome(), 'doctor-cache.json');
    const healthKey = (browserPath: string) => {
      const browserStat = fs.statSync(browserPath);
      const mermaidPath = path.join(getProjectRoot(), 'assets/mermaid.min.js');
      return createHash('sha256').update(JSON.stringify([
        pkg.version, pkg.dependencies?.['playwright-core'], process.versions.node,
        browserPath, browserStat.size, browserStat.mtimeMs,
      ])).update(fs.readFileSync(mermaidPath)).digest('hex');
    };

    const cpus = os.cpus().length;
    const cpuText = `${cpus} CPU${cpus === 1 ? '' : 's'}`;
    const ramGB = Math.round(os.totalmem() / 1024 / 1024 / 1024);

    const checks = [
      { name: `Node.js (${results.node})`, status: true },
      { name: `md2pdf (${results.md2pdf})`, status: true },
      { name: `Playwright (${results.playwright})`, status: true },
      { name: `Hardware (${cpuText}, ${ramGB}GB RAM)`, status: true },
    ];

    let browser: import('playwright-core').Browser | undefined;
    let page: import('playwright-core').Page | undefined;
    let mdError: Md2PdfError | null = null;
    
    
    const isRoot = process.getuid && process.getuid() === 0;
    if (isRoot) {
      checks.push({ name: 'Warning: Running as root (Chromium requires --no-sandbox)', status: false });
    }
    
    const cacheDir = path.resolve(getMd2PdfHome(), 'render-cache');
    try {
      if (!fs.existsSync(cacheDir)) {
        fs.mkdirSync(cacheDir, { recursive: true });
      }
      fs.accessSync(cacheDir, fs.constants.W_OK);
      checks.push({ name: 'Cache directory writable (~/.md2pdf/render-cache)', status: true });
    } catch {
      checks.push({ name: 'Warning: ~/.md2pdf/render-cache directory is not writable', status: false });
    }

    const oraOptions = { prefixText: ' ' };
    let spinner: ReturnType<typeof ora> | null = null;
    if (!options.json) {
      console.log(pc.bold('\nmd2pdf System Health Check\n'));
      checks.forEach(check => console.log(`  ${pc.green('OK')} ${check.name}`));
      spinner = ora({ text: 'Discovering browser...', ...oraOptions }).start();
    }


    try {
      const { getBrowser, discoverBrowser, readCache } = await import('../pdf/browser.js');
      
      const cached = readCache();
      if (process.env.MD2PDF_BROWSER) {
        checks.push({ name: `CLI override browser: ${process.env.MD2PDF_BROWSER}`, status: true });
      } else if (cached?.executablePath) {
        checks.push({ name: `Cached browser path: ${cached.executablePath}`, status: true });
      } else {
        const discovered = discoverBrowser();
        if (discovered) {
          checks.push({ name: `Discovered local browser: ${discovered.executablePath} (${discovered.name})`, status: true });
        } else {
          checks.push({ name: `Fallback to Playwright bundled Chromium`, status: true });
        }
      }

      
      if (spinner) {
        spinner.stop();
          if (!options.json) console.log('  ' + pc.green('OK') + ' ' + checks[checks.length - 1].name);
      }

      let skipBrowserLaunch = false;
      if (!process.env.MD2PDF_BROWSER && cached?.executablePath) {
        try {
         const health = JSON.parse(fs.readFileSync(healthCacheFile, 'utf8'));
         const age = Date.now() - health.checkedAt;
         const allPassed = Object.keys(results.checks).every(key => health.checks?.[key] === true);
         if (age >= 0 && age < 24 * 60 * 60 * 1000 && health.key === healthKey(cached.executablePath) && allPassed) {
            skipBrowserLaunch = true;
            results.checkSource.browser = 'cached';
            results.checkSource.mermaid = 'cached';
            const mins = Math.round(age / 60000);
            checks.push({ name: `Browser functional (cached from ${mins} minutes ago)`, status: true });
            results.checks.browserInstalled = true;
            results.checks.browserLaunch = true;
            results.checks.htmlRender = true;
            results.checks.mermaidRender = true;
            results.checks.pdfGenerate = true;
         }
        } catch { /* A browser path alone is not proof of a successful health check. */ }
      }

      if (skipBrowserLaunch) {
        if (spinner) spinner.stop();
          if (!options.json) console.log('  ' + pc.green('OK') + ' ' + checks[checks.length - 1].name);
      } else {
        if (spinner) spinner = ora({ text: 'Launching browser...', ...oraOptions }).start();
        
        browser = await getBrowser();
        results.checkSource.browser = 'checked now';
        results.checks.browserInstalled = true;
        checks.push({ name: `Compatible browser found and launched`, status: true });
        results.checks.browserLaunch = true;
        
        if (spinner) {
          spinner.stop();
          if (!options.json) console.log('  ' + pc.green('OK') + ' ' + 'Compatible browser found and launched');
          spinner = ora({ text: 'Rendering HTML...', ...oraOptions }).start();
        }

        page = await browser.newPage();
        await page.setContent('<h1>Test</h1>');
        results.checks.htmlRender = true;
        checks.push({ name: 'HTML render', status: true });

        if (spinner) {
          spinner.stop();
          if (!options.json) console.log('  ' + pc.green('OK') + ' ' + 'HTML rendered successfully');
          spinner = ora({ text: 'Testing Mermaid rendering...', ...oraOptions }).start();
        }

        results.checkSource.mermaid = 'checked now';
        try {
          const mermaidPath = path.join(getProjectRoot(), 'assets/mermaid.min.js');
          await page.setContent('<!DOCTYPE html><html><body><div class="mermaid">graph TD;\nA-->B;</div></body></html>');
          await page.addScriptTag({ path: mermaidPath });
          const validSvg = await page.evaluate(async () => {
            const mermaid = (window as unknown as { mermaid: {
              initialize: (opts: unknown) => void;
              render: (id: string, source: string) => Promise<{ svg: string }>;
            } }).mermaid;
            mermaid.initialize({ startOnLoad: false });
            const { svg } = await mermaid.render('md2pdf-doctor-mermaid', 'graph TD; A-->B;');
            const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
            const nodes = [...document.querySelectorAll('.node')];
            const labels = nodes.map(node => node.textContent?.trim());
            return nodes.length === 2 && labels.includes('A') && labels.includes('B')
              && document.querySelectorAll('.edgePaths path').length > 0;
          });
          if (!validSvg) throw new Error('Mermaid did not produce a valid SVG');
          results.checks.mermaidRender = true;
          results.checkSource.mermaid = 'checked now';
          checks.push({ name: 'Mermaid rendering', status: true });
        } catch (error) {
          checks.push({ name: 'Mermaid rendering (failed)', status: false });
          throw new Md2PdfError(Md2PdfErrorCode.ERR_UNKNOWN, 'Mermaid Self-Check Failed',
            error instanceof Error ? error.message : String(error));
        }

        if (spinner) {
          spinner.stop();
          if (results.checks.mermaidRender) {
            console.log('  ' + pc.green('OK') + ' ' + 'Mermaid diagrams rendering correctly');
          } else {
            console.log('  ' + pc.red('FAIL') + ' ' + 'Mermaid diagram rendering failed');
          }
          spinner = ora({ text: 'Generating PDF...', ...oraOptions }).start();
        }

        await page.pdf({ format: 'A4' });
        results.checks.pdfGenerate = true;
        checks.push({ name: 'PDF generate', status: true });
        
        if (spinner) {
          spinner.stop();
          console.log('  ' + pc.green('OK') + ' ' + 'PDF generated successfully');
        }
      }
      
      if (spinner) {
        spinner = ora({ text: 'Testing filesystem...', ...oraOptions }).start();
      }

      
      const baseTemp = path.join(getMd2PdfHome(), 'temp');
      if (!fs.existsSync(baseTemp)) fs.mkdirSync(baseTemp, { recursive: true });
      const tmpPath = path.join(baseTemp, '.md2pdf-doctor-test.pdf');
      try {
        fs.writeFileSync(tmpPath, 'test-content');
        fs.unlinkSync(tmpPath);
        results.checks.filesystem = true;
        checks.push({ name: 'Filesystem write (tested .md2pdf-doctor-test.pdf in ~/.md2pdf/temp)', status: true });
        
        if (spinner) {
          spinner.stop();
          console.log('  ' + pc.green('OK') + ' ' + 'Filesystem write (tested .md2pdf-doctor-test.pdf in ~/.md2pdf/temp)');
        }
      } catch (err: unknown) {
        const error = err as Error;
        throw new Md2PdfError(
          Md2PdfErrorCode.ERR_PERMISSION_DENIED,
          'Filesystem Write Failed',
          `Cannot write to current directory: ${error.message}`,
          { outputPath: process.cwd() },
          err
        );
      }


      if (!skipBrowserLaunch && !process.env.MD2PDF_BROWSER && Object.values(results.checks).every(value => value)) {
        const browserPath = readCache()?.executablePath;
        if (browserPath) {
          const temporary = `${healthCacheFile}.${randomBytes(8).toString('hex')}.tmp`;
          try {
            fs.writeFileSync(temporary, JSON.stringify({ key: healthKey(browserPath), checkedAt: Date.now(), checks: results.checks }), { flag: 'wx', mode: 0o600 });
            fs.renameSync(temporary, healthCacheFile);
          } catch {
            // A cache-write failure must not invalidate checks that actually ran.
            try { fs.unlinkSync(temporary); } catch { /* already absent */ }
          }
        }
      }
    } catch (e: unknown) {
      if (spinner) spinner.stop();
          if (!options.json) console.log('  ' + pc.red('FAIL') + ' ' + 'Test failed');
      
      mdError = detectBrowserError(e, { platform: process.platform });
      results.errorContext = {
        code: mdError.code,
        reason: mdError.reason,
        context: mdError.context
      };
      
      if (!results.checks.browserInstalled) checks.push({ name: 'Browser executable exists', status: false });
      else if (!results.checks.browserLaunch) checks.push({ name: 'Browser launch', status: false });
      else if (!results.checks.htmlRender) checks.push({ name: 'HTML render', status: false });
      else if (!results.checks.pdfGenerate) checks.push({ name: 'PDF generate', status: false });
      else if (!results.checks.filesystem) checks.push({ name: 'Filesystem write (tested .md2pdf-doctor-test.pdf in ~/.md2pdf/temp)', status: false });
    } finally {
      if (browser) await browser.close();
    }

    if (options.json) {
      console.log(JSON.stringify(results, null, 2));
      process.exit(mdError ? EXIT.ENVIRONMENT_ERROR : EXIT.OK);
    }

    if (mdError) {
      const rec = getRecommendation(mdError);
      console.log('');
      console.log(pc.red(`  FAIL Error: ${mdError.title}`));
      
      const reasonText = mdError.reason.split('\n').map((l: string) => `    ${l}`).join('\n');
      console.log(reasonText);
      
      if (rec) {
        console.log('');
        console.log(pc.yellow('    Recommendation:'));
        const summaryText = rec.summary.split('\n').map((l: string) => `      ${l}`).join('\n');
        console.log(summaryText);
        
        if (rec.commands.length > 0) {
          console.log('');
          rec.commands.forEach((cmd: string) => console.log(`      ${pc.cyan(cmd)}`));
        }
      }
      console.log(pc.dim('────────────────────────────────────────\n'));
      
      // Show a short diagnostic block (truncated stack trace - first 10 lines max)
      console.log(pc.bold('If you need to report this issue, copy and paste the block below into GitHub:\n'));
      console.log('```markdown');
      console.log(`**OS**: ${process.platform} ${os.release()} (${os.arch()})`);
      console.log(`**Node**: ${process.version}`);
      console.log(`**md2pdf**: v${pkg.version}`);
      console.log(`**Error Code**: ${mdError.code}`);
      console.log(`\n**Error**:`);
      const rawStack = mdError.originalError && (mdError.originalError as Error).stack
        ? (mdError.originalError as Error).stack!
        : (mdError.stack || mdError.message);
      // Truncate to first 10 lines to avoid overwhelming output
      const stackLines = rawStack.split('\n');
      const truncated = stackLines.slice(0, 10);
      if (stackLines.length > 10) truncated.push(`... (${stackLines.length - 10} more lines - run with --debug for full trace)`);
      console.log(truncated.join('\n'));
      console.log('```\n');

      process.exit(EXIT.ENVIRONMENT_ERROR);
    } else {
      console.log(`\n  OK ${pc.green('Everything is OK!')} Your system is ready to generate PDFs.\n`);
      process.exit(EXIT.OK);
    }
  });

