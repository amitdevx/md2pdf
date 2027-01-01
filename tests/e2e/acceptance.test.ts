import { afterAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { runCli } from '../helpers/cli.js';
import { extractPdfText, inspectPdf, verifyEncryptedPdf } from '../helpers/pdf.js';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';

const root = process.env.MD2PDF_TEST_ARTIFACTS
  ? path.resolve(process.env.MD2PDF_TEST_ARTIFACTS, 'acceptance')
  : fs.mkdtempSync(path.join(os.tmpdir(), 'md2pdf-acceptance-'));
fs.mkdirSync(root, { recursive: true });
const raster = (pdf: string) => execFileSync('pdftoppm', ['-singlefile', '-r', '72', '-gray', pdf]);
function fixture(name: string) {
  const directory = path.join(root, name);
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}
async function waitFor(assertion: () => void, timeout = 45000) {
  const deadline = Date.now() + timeout;
  let failure: unknown;
  do {
    try { assertion(); return; } catch (error) { failure = error; }
    await new Promise(resolve => setTimeout(resolve, 150));
  } while (Date.now() < deadline);
  throw failure;
}
afterAll(() => { if (!process.env.MD2PDF_TEST_ARTIFACTS) fs.rmSync(root, { recursive: true, force: true }); });

describe('output acceptance controls', () => {
  it('merges current Markdown even when adjacent PDFs exist and preserves those files', async () => {
    const cwd = fixture('merge-existing');
    const inputs = ['first.md', 'second.md'];
    const original = await PDFDocument.create();
    original.addPage().drawText('Unrelated existing PDF');
    const bytes = Buffer.from(await original.save());
    for (const input of inputs) {
      fs.writeFileSync(path.join(cwd, input), '# Current ' + input);
      fs.writeFileSync(path.join(cwd, input.replace('.md', '.pdf')), bytes);
    }
    const flags = [...inputs, '--merge', '--json-errors', '--no-cache'];
    const result = await runCli(flags, { cwd });
    expect(result.status, result.stderr).toBe(0);
    const output = path.join(cwd, 'merged.pdf');
    expect((await inspectPdf(output)).pageCount).toBe(2);
    expect(extractPdfText(output)).toMatch(/Current first\.md[\s\S]*Current second\.md/);
    expect(JSON.parse(result.stdout).results.map((r: { output: string }) => r.output)).toEqual([output, output]);
    const saved = fs.readFileSync(output);
    fs.copyFileSync(output, path.join(cwd, 'before-force.pdf'));
    fs.writeFileSync(path.join(cwd, inputs[0]), '# Updated');
    const skipped = await runCli(flags, { cwd });
    expect(JSON.parse(skipped.stdout).skipped).toBe(1);
    expect(fs.readFileSync(output).equals(saved)).toBe(true);
    fs.writeFileSync(path.join(cwd, 'config.json'), JSON.stringify({ password: 'merge-secret' }));
    const forced = await runCli([...flags, '--force', '--config', 'config.json'], { cwd });
    expect(forced.status, forced.stdout + forced.stderr).toBe(0);
    expect(await verifyEncryptedPdf(output, 'merge-secret', 'wrong')).toEqual({
      unauthenticatedFailed: true, wrongPasswordFailed: true, pageCount: 2
    });
    const decrypted = execFileSync('pdftotext', ['-upw', 'merge-secret', output, '-'], { encoding: 'utf8' });
    expect(decrypted).toMatch(/Updated[\s\S]*Current second\.md/);
    expect(decrypted).not.toContain('Current first.md');
    for (const name of ['first.pdf', 'second.pdf']) expect(fs.readFileSync(path.join(cwd, name)).equals(bytes)).toBe(true);
    expect(fs.readdirSync(cwd).filter(name => name.startsWith('md2pdf-merge-'))).toEqual([]);
  }, 180000);

  it('keeps split groups distinct for identical basenames in a shared directory', async () => {
    const cwd = fixture('split-collisions');
    for (const name of ['A', 'B']) {
      fs.mkdirSync(path.join(cwd, name), { recursive: true });
      fs.writeFileSync(path.join(cwd, name, 'chapter.md'), `# First\n${name}FIRST\n\n# Last\n${name}LAST`);
    }
    const out = path.join(cwd, 'out');
    fs.mkdirSync(out, { recursive: true });
    const result = await runCli(['A/chapter.md', 'B/chapter.md', '--split-by-heading', '1', '-o', out, '--no-cache'], { cwd });
    expect(result.status, result.stderr).toBe(0);
    expect(fs.readdirSync(out).sort()).toEqual(['chapter-2-part1.pdf', 'chapter-2-part2.pdf', 'chapter-part1.pdf', 'chapter-part2.pdf']);
    for (const [stem, name] of [['chapter', 'A'], ['chapter-2', 'B']]) {
      for (const [index, part] of ['FIRST', 'LAST'].entries()) {
        const text = extractPdfText(path.join(out, `${stem}-part${index + 1}.pdf`));
        expect(text.match(/[AB](?:FIRST|LAST)/g)).toEqual([name + part]);
      }
    }
  }, 120000);

  it('honors an explicit theme over unknown frontmatter in single and batch preflight', async () => {
    const cwd = fixture('theme-preflight');
    for (const name of ['one', 'two']) {
      fs.writeFileSync(path.join(cwd, name + '.md'), `---\ntheme: unknown-review-theme\n---\n# Review ${name}`);
    }
    const invalid = await runCli(['one.md', '--json-errors', '--no-cache'], { cwd });
    expect(invalid.status).toBe(2);
    expect(invalid.stdout + invalid.stderr).toContain('ERR_INVALID_THEME');
    const flags = ['--theme', 'default', '--no-cache', '-o'];
    const single = await runCli(['one.md', ...flags, 'single.pdf'], { cwd });
    expect(single.status, single.stderr).toBe(0);
    const out = path.join(cwd, 'batch');
    fs.mkdirSync(out, { recursive: true });
    const batch = await runCli(['one.md', 'two.md', ...flags, out], { cwd });
    expect(batch.status, batch.stderr).toBe(0);
    expect(extractPdfText(path.join(cwd, 'single.pdf'))).toContain('Review one');
    for (const name of ['one', 'two']) expect(extractPdfText(path.join(out, name + '.pdf'))).toContain('Review ' + name);
    expect(raster(path.join(cwd, 'single.pdf')).equals(raster(path.join(out, 'one.pdf')))).toBe(true);
  }, 180000);

  it('invalidates cached PDFs when a nested note uses a fallback attachment folder', async () => {
    const cwd = fixture('nested-attachment');
    const env = { MD2PDF_HOME: path.join(cwd, 'runtime') };
    fs.mkdirSync(path.join(cwd, 'notes', 'chapters'), { recursive: true });
    fs.mkdirSync(path.join(cwd, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'main.md'), '# Review\n\n![[notes/chapters/sub]]');
    fs.writeFileSync(path.join(cwd, 'notes', 'chapters', 'sub.md'), 'EmbeddedMarker\n\n![[logo.svg]]');
    const render = async (output: string, ...flags: string[]) => {
      const result = await runCli(['main.md', '--vault-root', cwd, '-o', output, ...flags], { cwd, env });
      expect(result.status, result.stderr).toBe(0);
      expect(extractPdfText(path.join(cwd, output))).toContain('EmbeddedMarker');
      return raster(path.join(cwd, output));
    };
    const write = (color: string) => fs.writeFileSync(path.join(cwd, 'assets', 'logo.svg'),
      `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="${color}"/></svg>`);
    write('red');
    const before = await render('before.pdf');
    expect(before.equals(await render('unchanged.pdf'))).toBe(true);
    write('blue');
    const after = await render('after.pdf');
    expect(before.equals(after)).toBe(false);
    expect(after.equals(await render('fresh.pdf', '--no-cache'))).toBe(true);
  }, 180000);

  it('writes the configured document language into the actual PDF catalog', async () => {
    const cwd = fixture('metadata-language');
    fs.writeFileSync(path.join(cwd, 'input.md'), '# Language\nLANGUAGE_BODY_TOKEN');
    fs.writeFileSync(path.join(cwd, 'config.json'), JSON.stringify({ metadata: { lang: 'fr-FR' } }));
    const output = path.join(cwd, 'output.pdf');
    expect((await runCli(['input.md', '--config', 'config.json', '-o', output, '--no-cache'], { cwd })).status).toBe(0);
    const doc = await PDFDocument.load(fs.readFileSync(output));
    expect(doc.catalog.lookup(PDFName.of('Lang'), PDFString).decodeText()).toBe('fr-FR');
    expect(extractPdfText(output)).toContain('LANGUAGE_BODY_TOKEN');
  });
  it('updates actual cached PDFs after Obsidian, HTML and Markdown-cover image dependencies change', async () => {
    const cwd = fixture('image-cache');
    const env = { MD2PDF_HOME: path.join(cwd, 'runtime') };
    const asset = path.join(cwd, 'asset.svg');
    const writeAsset = (color: string) => fs.writeFileSync(asset, `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="${color}"/></svg>`);
    for (const [name, content, flags] of [
      ['obsidian', '![[asset.svg]]', []],
      ['html', '<img src="asset.svg" width="80">', []],
      ['cover', 'COVER_CACHE_BODY', ['--cover-page', 'image-cover.md']],
    ] as const) {
      writeAsset('red');
      fs.writeFileSync(path.join(cwd, 'image-cover.md'), '# Cover\n\n![Cover Asset](asset.svg)');
      fs.writeFileSync(path.join(cwd, `${name}.md`), `# Image Dependency\nCACHE_IMAGE_BODY_TOKEN\n\n${content}`);
      const args = [`${name}.md`, ...flags, '--force'];
      const before = path.join(cwd, `${name}-before.pdf`);
      const unchanged = path.join(cwd, `${name}-unchanged.pdf`);
      const modified = path.join(cwd, `${name}-modified.pdf`);
      const fresh = path.join(cwd, `${name}-fresh.pdf`);
      expect((await runCli([...args, '-o', before], { cwd, env })).status).toBe(0);
      expect((await runCli([...args, '-o', unchanged], { cwd, env })).status).toBe(0);
      expect(raster(before).equals(raster(unchanged))).toBe(true);
      writeAsset('blue');
      expect((await runCli([...args, '-o', modified], { cwd, env })).status).toBe(0);
      expect((await runCli([...args, '-o', fresh, '--no-cache'], { cwd, env })).status).toBe(0);
      expect(raster(before).equals(raster(modified)), `${name} image must change`).toBe(false);
      expect(raster(modified).equals(raster(fresh)), `${name} cached update must equal fresh`).toBe(true);
      expect(extractPdfText(modified)).toContain('CACHE_IMAGE_BODY_TOKEN');
    }
  }, 180000);
  it('honors configured output filenames and split routing, with explicit CLI output taking precedence', async () => {
    const cwd = fixture('configured-routing');
    fs.writeFileSync(path.join(cwd, 'input.md'), '# First\nCONFIG_SPLIT_FIRST_TOKEN\n\n# Second\nCONFIG_SPLIT_SECOND_TOKEN');
    fs.writeFileSync(path.join(cwd, 'single.json'), JSON.stringify({ output: { filename: 'configured.pdf' } }));
    expect((await runCli(['input.md', '--config', 'single.json', '--no-cache'], { cwd })).status).toBe(0);
    expect(extractPdfText(path.join(cwd, 'configured.pdf'))).toContain('CONFIG_SPLIT_FIRST_TOKEN');
    fs.writeFileSync(path.join(cwd, 'split.json'), JSON.stringify({ splitByHeading: 1, output: { dir: 'splits' } }));
    expect((await runCli(['input.md', '--config', 'split.json', '--no-cache'], { cwd })).status).toBe(0);
    const files = fs.readdirSync(path.join(cwd, 'splits')).filter(name => name.endsWith('.pdf'));
    expect(files).toHaveLength(2);
    const texts = files.map(name => extractPdfText(path.join(cwd, 'splits', name)));
    expect(texts.filter(text => text.includes('CONFIG_SPLIT_FIRST_TOKEN'))).toHaveLength(1);
    expect(texts.filter(text => text.includes('CONFIG_SPLIT_SECOND_TOKEN'))).toHaveLength(1);
    expect((await runCli(['input.md', '--config', 'single.json', '-o', 'explicit.pdf', '--no-cache'], { cwd })).status).toBe(0);
    expect(extractPdfText(path.join(cwd, 'explicit.pdf'))).toContain('CONFIG_SPLIT_SECOND_TOKEN');
    fs.writeFileSync(path.join(cwd, 'other.md'), '# Other\nMERGE_OTHER_TOKEN');
    expect((await runCli(['input.md', 'other.md', '--merge', '--no-cache'], { cwd })).status).toBe(0);
    expect(extractPdfText(path.join(cwd, 'merged.pdf'))).toContain('MERGE_OTHER_TOKEN');
  }, 120000);

  it('reports an invalid config as independently parseable JSON', async () => {
    const cwd = fixture('invalid-config-json');
    fs.writeFileSync(path.join(cwd, 'input.md'), '# Config');
    fs.writeFileSync(path.join(cwd, 'config.json'), '{invalid');
    const result = await runCli(['input.md', '--config', 'config.json', '--json-errors'], { cwd });
    expect(result.status).not.toBe(0);
    const record = JSON.parse(result.stdout);
    expect(record.success).toBe(false);
    expect(record.error.code).toBe('ERR_CONFIG_ERROR');
  });
  it('frames dry-run output as NDJSON without generating PDFs', async () => {
    const cwd = fixture('dry-run');
    for (const name of ['alpha', 'beta']) fs.writeFileSync(path.join(cwd, `${name}.md`), `# ${name}`);
    const result = await runCli(['alpha.md', 'beta.md', '--dry-run', '--json-errors'], { cwd });
    expect(result.status).toBe(0);
    const records = result.stdout.trim().split('\n').map(line => JSON.parse(line));
    expect(records).toHaveLength(2);
    expect(records.every(record => record.type === 'dry-run' && path.isAbsolute(record.output))).toBe(true);
    expect(fs.readdirSync(cwd).some(name => name.endsWith('.pdf'))).toBe(false);
  });

  it('serves an entirely cached batch without launching Chromium', async () => {
    const cwd = fixture('cached-batch');
    const env = { MD2PDF_HOME: path.join(cwd, 'runtime') };
    for (const name of ['alpha', 'beta']) fs.writeFileSync(path.join(cwd, `${name}.md`), `---\ntitle: ${name}\n---\n# ${name}\nCACHE_${name}_TOKEN`);
    const args = ['alpha.md', 'beta.md', '--force'];
    const first = await runCli(args, { cwd, env });
    expect(first.status, first.stderr).toBe(0);
    const before = ['alpha', 'beta'].map(name => raster(path.join(cwd, `${name}.pdf`)));
    const launchLog = path.join(cwd, 'launch.log');
    const preload = path.join(cwd, 'observe launch.cjs');
    // NODE_OPTIONS interprets backslashes inside quotes as escapes, including Windows separators.
    const observerPath = process.platform === 'win32' ? preload.replaceAll('\\', '/') : preload;
    const observerOptions = `--require ${JSON.stringify(observerPath)}`;
    fs.writeFileSync(preload, `const cp=require('node:child_process');const fs=require('node:fs');const original=cp.spawn;cp.spawn=function(file,args,...rest){if(args?.includes('--remote-debugging-pipe'))fs.appendFileSync(${JSON.stringify(launchLog)},String(file)+'\\n');return original.call(this,file,args,...rest)};`);
    const cached = await runCli(args, { cwd, env: { ...env, NODE_OPTIONS: observerOptions } });
    expect(cached.status, cached.stderr).toBe(0);
    expect(cached.stdout).toContain('2 succeeded');
    expect(fs.existsSync(launchLog)).toBe(false);
    for (const [index, name] of ['alpha', 'beta'].entries()) {
      const output = path.join(cwd, `${name}.pdf`);
      expect(extractPdfText(output)).toContain(`CACHE_${name}_TOKEN`);
      expect(raster(output).equals(before[index])).toBe(true);
    }
    // Prove the observer can see a real launch rather than trusting a silent logger.
    expect((await runCli(['alpha.md', '-o', 'fresh.pdf', '--no-cache', '--force'], {
      cwd, env: { ...env, NODE_OPTIONS: observerOptions },
    })).status).toBe(0);
    expect(fs.readFileSync(launchLog, 'utf8').trim().length).toBeGreaterThan(0);
  }, 120000);

  it('serves actual daemon conversions with caller-relative images, covers and note paths', async () => {
    const cwd = fixture('daemon');
    const home = path.join(cwd, 'runtime');
    const env = { MD2PDF_HOME: home };
    fs.mkdirSync(path.join(cwd, 'notes'), { recursive: true });
    fs.writeFileSync(path.join(cwd, 'notes', 'asset.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><rect width="60" height="30" fill="green"/></svg>');
    fs.writeFileSync(path.join(cwd, 'notes', 'embed.md'), 'DAEMON_EMBED_TOKEN');
    fs.writeFileSync(path.join(cwd, 'notes', 'main.md'), '# Daemon Main\nDAEMON_BODY_TOKEN\n\n![[embed]]\n\n![Asset](asset.svg)');
    fs.writeFileSync(path.join(cwd, 'cover.md'), '# Daemon Cover\nDAEMON_COVER_TOKEN');
    const log = fs.createWriteStream(path.join(cwd, 'daemon.log'));
    const daemon = spawn(process.execPath, [path.resolve('dist/cli/index.js'), 'daemon', 'start', '--foreground'], {
      cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    daemon.stdout.pipe(log); daemon.stderr.pipe(log);
    try {
      await waitFor(() => expect(fs.existsSync(path.join(home, 'daemon.token'))).toBe(true), 10000);
      const status = await fetch('http://127.0.0.1:47231/status');
      expect(status.status).toBe(200);
      const result = await runCli(['notes/main.md', '--cover-page', 'cover.md', '--vault-root', 'notes', '-o', 'daemon.pdf', '--no-cache'], { cwd, env });
      expect(result.status, result.stderr).toBe(0);
      const output = path.join(cwd, 'daemon.pdf');
      const text = extractPdfText(output);
      for (const marker of ['DAEMON_BODY_TOKEN', 'DAEMON_EMBED_TOKEN', 'DAEMON_COVER_TOKEN']) expect(text).toContain(marker);
      expect((await inspectPdf(output)).pageCount).toBe(2);
      fs.writeFileSync(path.join(cwd, 'plugin.mjs'), `
        export default { plugins: [{ name: 'marker', type: 'render', hooks: {
          beforeRender: html => html + '<p>' + process.env.TEST_MARKER + '</p>'
        } }] };
      `);
      fs.writeFileSync(path.join(cwd, 'plugin.md'), '# Original');
      for (const marker of ['FirstMarker', 'SecondMarker']) {
        const pdf = marker + '.pdf';
        const plugin = await runCli(['plugin.md', '--config', 'plugin.mjs', '-o', pdf], {
          cwd, env: { ...env, TEST_MARKER: marker }
        });
        expect(plugin.status, plugin.stderr).toBe(0);
        expect(extractPdfText(path.join(cwd, pdf)).trim().split(/\s+/)).toEqual(['Original', marker]);
      }
      const token = fs.readFileSync(path.join(home, 'daemon.token'), 'utf8').trim();
      const authenticatedStatus = await fetch('http://127.0.0.1:47231/status/authenticated', {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(authenticatedStatus.status).toBe(200);
      const unauthenticatedStatus = await fetch('http://127.0.0.1:47231/status/authenticated');
      expect(unauthenticatedStatus.status).toBe(401);
      const otherHome = path.join(cwd, 'other-runtime');
      const local = await runCli(['notes/main.md', '-o', 'local.pdf', '--no-cache'], {
        cwd, env: { MD2PDF_HOME: otherHome },
      });
      expect(local.status, local.stderr).toBe(0);
      expect(extractPdfText(path.join(cwd, 'local.pdf'))).toContain('DAEMON_BODY_TOKEN');
      const denied = await fetch('http://127.0.0.1:47231/convert', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      expect(denied.status).toBe(401);
      const forbidden = await fetch('http://127.0.0.1:47231/convert', { method: 'POST', headers: { Origin: 'https://example.com', Authorization: `Bearer ${token}` } });
      expect(forbidden.status).toBe(403);
    } finally {
      daemon.kill('SIGTERM');
      await Promise.race([once(daemon, 'exit'), new Promise(resolve => setTimeout(resolve, 5000))]);
      if (daemon.exitCode === null) daemon.kill('SIGKILL');
      log.end();
    }
  }, 120000);
  it('does not mistake a cached browser path for a completed doctor health check', async () => {
    const cwd = fixture('doctor');
    const env = { MD2PDF_HOME: path.join(cwd, 'runtime'), MD2PDF_BROWSER: undefined, CHROME_PATH: undefined, BROWSER_PATH: undefined };
    fs.writeFileSync(path.join(cwd, 'input.md'), '# Browser Discovery\nDOCTOR_SETUP_TOKEN');
    expect((await runCli(['input.md', '-o', 'setup.pdf', '--no-cache'], { cwd, env })).status).toBe(0);
    const first = await runCli(['doctor', '--json'], { cwd, env });
    expect(first.status).toBe(0);
    const checked = JSON.parse(first.stdout);
    expect(checked.checkSource).toEqual({ browser: 'checked now', mermaid: 'checked now' });
    expect(checked.checks.mermaidRender).toBe(true);
    const second = await runCli(['doctor', '--json'], { cwd, env });
    expect(second.status).toBe(0);
    expect(JSON.parse(second.stdout).checkSource).toEqual({ browser: 'cached', mermaid: 'cached' });
    const invalid = await runCli(['doctor', '--json'], { cwd, env: { ...env, MD2PDF_BROWSER: path.join(cwd, 'missing-browser') } });
    expect(invalid.status).not.toBe(0);
    expect(JSON.parse(invalid.stdout).checkSource).toEqual({ browser: 'not tested', mermaid: 'not tested' });
  }, 120000);
  it('applies default, config, profile, frontmatter and explicit CLI theme precedence to actual PDFs', async () => {
    const cwd = fixture('precedence');
    const content = '# Precedence\n\nPRECEDENCE_CONTENT_TOKEN\n';
    fs.writeFileSync(path.join(cwd, 'plain.md'), content);
    fs.writeFileSync(path.join(cwd, 'frontmatter.md'), '---\ntheme: github\n---\n' + content);
    fs.writeFileSync(path.join(cwd, 'config.json'), JSON.stringify({ theme: 'academic', profiles: { selected: { theme: 'nord' } } }));
    for (const [name, input, flags, expectedTheme] of [
      ['default', 'plain.md', [], 'default'],
      ['config', 'plain.md', ['--config', 'config.json'], 'academic'],
      ['profile', 'plain.md', ['--config', 'config.json', '--profile', 'selected'], 'nord'],
      ['frontmatter', 'frontmatter.md', ['--config', 'config.json', '--profile', 'selected'], 'github'],
      ['explicit', 'frontmatter.md', ['--config', 'config.json', '--profile', 'selected', '--theme', 'default'], 'default'],
    ] as const) {
      const output = path.join(cwd, `${name}.pdf`);
      const control = path.join(cwd, `${name}-control.pdf`);
      expect((await runCli([input, ...flags, '-o', output, '--no-cache', '--force'], { cwd })).status).toBe(0);
      expect((await runCli(['plain.md', '--theme', expectedTheme, '-o', control, '--no-cache', '--force'], { cwd })).status).toBe(0);
      expect(extractPdfText(output)).toContain('PRECEDENCE_CONTENT_TOKEN');
      expect(await inspectPdf(output)).toEqual(await inspectPdf(control));
      expect(raster(output).equals(raster(control)), `${name} must render like ${expectedTheme}`).toBe(true);
    }
  }, 180000);

  it('preserves explicit false when a profile supplies Mermaid object settings', async () => {
    const cwd = fixture('disabled-mermaid');
    fs.writeFileSync(path.join(cwd, 'input.md'), '# Disabled\n\nDISABLED_BODY_TOKEN\n\n```mermaid\ninvalid diagram syntax\n```');
    fs.writeFileSync(path.join(cwd, 'config.json'), JSON.stringify({ mermaid: false, profiles: { selected: { mermaid: { enabled: false } } } }));
    const output = path.join(cwd, 'disabled.pdf');
    expect((await runCli(['input.md', '--config', 'config.json', '--profile', 'selected', '-o', output, '--no-cache'], { cwd })).status).toBe(0);
    expect(extractPdfText(output)).toContain('DISABLED_BODY_TOKEN');
    const strict = await runCli(['input.md', '-o', 'enabled.pdf', '--no-cache'], { cwd });
    expect(strict.status).not.toBe(0);
    expect(fs.existsSync(path.join(cwd, 'enabled.pdf'))).toBe(false);
  });

  it('renders alternating Mermaid themes and preserves result order around a controlled failure', async () => {
    const cwd = fixture('mermaid-order');
    fs.writeFileSync(path.join(cwd, 'input.md'), [
      '# Diagram Order\nORDER_BODY_TOKEN',
      '```mermaid {theme=default}\ngraph TD\nA[FirstLabel] --> B[FirstEnd]\n```',
      '```mermaid {theme=dark}\ninvalid SecondLabel diagram\n```',
      '```mermaid {theme=default}\ngraph TD\nA[ThirdLabel] --> B[ThirdEnd]\n```',
    ].join('\n\n'));
    const output = path.join(cwd, 'ordered.pdf');
    expect((await runCli(['input.md', '--permissive-mermaid', '-o', output, '--no-cache'], { cwd })).status).toBe(0);
    const text = extractPdfText(output, { raw: true });
    for (const marker of ['ORDER_BODY_TOKEN', 'FirstLabel', 'SecondLabel', 'ThirdLabel', 'Mermaid Syntax Error']) expect(text).toContain(marker);
    expect(text.indexOf('FirstLabel')).toBeLessThan(text.indexOf('SecondLabel'));
    expect(text.indexOf('SecondLabel')).toBeLessThan(text.indexOf('ThirdLabel'));
    expect((await inspectPdf(output)).pageCount).toBeGreaterThan(0);
  });

  it('uses a real online image control and makes no requests offline or from literal code', async () => {
    const cwd = fixture('offline');
    const requests: string[] = [];
    const server = http.createServer((request, response) => {
      requests.push(request.url || '');
      response.writeHead(200, { 'Content-Type': 'image/svg+xml' });
      response.end('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="green"/></svg>');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address() as { port: number };
      const url = `http://127.0.0.1:${address.port}/asset.svg`;
      fs.writeFileSync(path.join(cwd, 'input.md'), `# Network Control\nNETWORK_BODY_TOKEN\n\n![Real Asset](${url})\n\n\`![inline](${url}?inline)\`\n\n\`\`\`md\n![fenced](${url}?fenced)\n\`\`\`\n`);
      fs.writeFileSync(path.join(cwd, 'offline.json'), JSON.stringify({ offline: true }));
      const env = { MD2PDF_ALLOW_PRIVATE_NETWORK: '1', MD2PDF_HOME: path.join(cwd, 'runtime') };
      expect((await runCli(['input.md', '-o', 'online.pdf', '--no-cache'], { cwd, env })).status).toBe(0);
      expect(requests.length).toBeGreaterThan(0);
      expect(requests.every(url => url === '/asset.svg')).toBe(true);
      requests.length = 0;
      expect((await runCli(['input.md', '--config', 'offline.json', '-o', 'offline.pdf', '--no-cache'], { cwd, env })).status).toBe(0);
      expect(requests).toEqual([]);
      for (const output of ['online.pdf', 'offline.pdf']) {
        const text = extractPdfText(path.join(cwd, output));
        expect(text).toContain('NETWORK_BODY_TOKEN');
        expect(text.includes('[Image unavailable: Real Asset]')).toBe(output === 'offline.pdf');
        expect(text).toContain('?inline');
        expect(text).toContain('?fenced');
      }
      expect(raster(path.join(cwd, 'online.pdf')).equals(raster(path.join(cwd, 'offline.pdf')))).toBe(false);
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  }, 120000);

  it('encrypts output from configuration and preserves its complete content', async () => {
    const cwd = fixture('password');
    fs.writeFileSync(path.join(cwd, 'input.md'), '# Password\nCONFIG_PASSWORD_TOKEN');
    fs.writeFileSync(path.join(cwd, 'config.json'), JSON.stringify({ password: 'config-secret' }));
    const output = path.join(cwd, 'config-password.pdf');
    expect((await runCli(['input.md', '--config', 'config.json', '-o', output, '--no-cache'], { cwd })).status).toBe(0);
    expect(await verifyEncryptedPdf(output, 'config-secret', 'wrong')).toEqual({ unauthenticatedFailed: true, wrongPasswordFailed: true, pageCount: 1 });
    const text = execFileSync('pdftotext', ['-upw', 'config-secret', output, '-'], { encoding: 'utf8' });
    expect(text).toContain('CONFIG_PASSWORD_TOKEN');
  });

  it('watermarks both body and inserted PDF/image cover pages', async () => {
    const cwd = fixture('cover-formats');
    fs.writeFileSync(path.join(cwd, 'input.md'), '# Body\nCOVER_BODY_TOKEN');
    const cover = await PDFDocument.create();
    const font = await cover.embedFont(StandardFonts.Helvetica);
    cover.addPage().drawText('PDF_COVER_TOKEN', { x: 40, y: 700, font });
    fs.writeFileSync(path.join(cwd, 'cover.pdf'), await cover.save());
    // A visible green cover is both structurally inspected and checked in the actual raster.
    fs.writeFileSync(path.join(cwd, 'cover.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAQCAIAAAD4YuoOAAAAH0lEQVR4nGNkaGCgKWCirfGjFoxaMGrBqAWjFlAHAABuPQCgC3S8gwAAAABJRU5ErkJggg==', 'base64'));
    for (const extension of ['pdf', 'png']) {
      const output = path.join(cwd, `cover-${extension}.pdf`);
      expect((await runCli(['input.md', '--cover-page', `cover.${extension}`, '--watermark', 'ALLPAGES', '-o', output, '--no-cache'], { cwd })).status).toBe(0);
      expect((await inspectPdf(output)).pageCount).toBe(2);
      const pages = extractPdfText(output, { raw: true }).split('\f');
      for (const page of pages.slice(0, 2)) expect(page.replace(/\s+/g, '')).toContain('ALLPAGES');
      expect(pages[1]).toContain('COVER_BODY_TOKEN');
      if (extension === 'pdf') expect(pages[0]).toContain('PDF_COVER_TOKEN');
      else {
        const images = execFileSync('pdfimages', ['-list', output], { encoding: 'utf8' });
        expect(images).toMatch(/\b1\s+\d+\s+image\s+32\s+16\b/);
        const pixels = execFileSync('pdftoppm', ['-singlefile', '-r', '72', output], { maxBuffer: 16 * 1024 * 1024 });
        const header = pixels.subarray(0, 100).toString('ascii').match(/^P6\s+\d+\s+\d+\s+255\s/);
        expect(header).not.toBeNull();
        let green = 0;
        for (let i = header![0].length; i + 2 < pixels.length; i += 3) {
          if (pixels[i] < 30 && pixels[i + 1] > 80 && pixels[i + 2] < 30) green++;
        }
        expect(green, 'Actual image-cover page must contain the green image').toBeGreaterThan(100);
      }
    }
  }, 120000);

  it('watches embedded notes and discovers a new recursive input', async () => {
    const cwd = fixture('watch-recursive');
    const input = path.join(cwd, 'inputs');
    const output = path.join(cwd, 'outputs');
    fs.mkdirSync(path.join(input, 'vault'), { recursive: true });
    fs.writeFileSync(path.join(input, 'main.md'), '# Watch Main\nWATCH_MAIN_TOKEN\n\n![[vault/note]]');
    const embedded = path.join(input, 'vault', 'note.md');
    fs.writeFileSync(embedded, 'EMBED_BEFORE_TOKEN');
    const log = fs.createWriteStream(path.join(cwd, 'watch.log'));
    const process = spawn(globalThis.process.execPath, [path.resolve('dist/cli/index.js'), input, '--recursive', '--watch', '-o', output, '--no-cache'], {
      cwd, env: { ...globalThis.process.env, MD2PDF_HOME: path.join(cwd, 'runtime') }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    process.stdout.pipe(log); process.stderr.pipe(log);
    const main = path.join(output, 'main.pdf');
    try {
      await waitFor(() => expect(extractPdfText(main)).toContain('EMBED_BEFORE_TOKEN'));
      // Initial output can precede registration of directory watchers by a few milliseconds.
      await new Promise(resolve => setTimeout(resolve, 400));
      fs.writeFileSync(embedded, 'EMBED_AFTER_TOKEN');
      await waitFor(() => { const text = extractPdfText(main); expect(text).toContain('EMBED_AFTER_TOKEN'); expect(text).not.toContain('EMBED_BEFORE_TOKEN'); });
      fs.copyFileSync(main, path.join(cwd, 'embedded-updated.pdf'));
      fs.mkdirSync(path.join(input, 'new-directory'));
      fs.writeFileSync(path.join(input, 'new-directory', 'added.md'), '# New Recursive Input\nRECURSIVE_ADDED_TOKEN');
      await waitFor(() => expect(extractPdfText(path.join(output, 'added.pdf'))).toContain('RECURSIVE_ADDED_TOKEN'));
    } finally {
      process.kill('SIGTERM');
      await Promise.race([once(process, 'exit'), new Promise(resolve => setTimeout(resolve, 5000))]);
      if (process.exitCode === null) process.kill('SIGKILL');
      log.end();
    }
  }, 150000);
});
