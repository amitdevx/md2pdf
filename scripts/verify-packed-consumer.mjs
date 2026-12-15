import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const consumer = path.resolve(process.argv[2]);
const output = path.join(process.env.GITHUB_WORKSPACE || process.cwd(), 'pdf-test-artifacts', 'consumer-api');
fs.mkdirSync(output, { recursive: true });
const script = path.join(consumer, '.md2pdf-api-check.mjs');
// The script lives in the consumer, so package exports and dependencies resolve there.
fs.writeFileSync(script, `
import fs from 'node:fs';
import { convert, createMarkdownPlugin, createRenderPlugin } from '@amitdevx/md2pdf';
const root = process.argv[2];
fs.writeFileSync(root + '/asset.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><rect width="80" height="40" fill="green"/></svg>');
fs.writeFileSync(root + '/note.md', '# Embedded Math\\nEMBEDDED_MATH_TOKEN\\n\\n$$x^2+y^2=z^2$$');
fs.writeFileSync(root + '/input.md', '# Packed Consumer API\\nAPI_BODY_TOKEN\\n\\n![[note]]\\n\\n![Relative Asset](asset.svg)');
const events = [];
const start = Date.now();
const result = await convert({
  input: root + '/input.md', output: root + '/output.pdf', cache: false,
  obsidian: { embedNotes: true }, plugins: [
    createMarkdownPlugin({ name: 'consumer-markdown', setup() { events.push('setup'); }, teardown() { events.push('teardown'); },
      plugin: () => tree => { tree.children.push({ type: 'paragraph', children: [{ type: 'text', value: 'MARKDOWN_PLUGIN_TOKEN' }] });
        tree.children.push({ type: 'inlineMath', value: '\\\\frac{1}{2}', data: {
          hName: 'code', hProperties: { className: ['language-math', 'math-inline'] },
          hChildren: [{ type: 'text', value: '\\\\frac{1}{2}' }]
        } }); } }),
    createRenderPlugin({ name: 'consumer-render', hooks: {
      beforeRender(html) { events.push('beforeRender'); return html.replace('</body>', '<p>RENDER_PLUGIN_TOKEN</p></body>'); },
      async afterPageLoad(page) { events.push('afterPageLoad'); await page.evaluate(() => {
        const equations = [...document.querySelectorAll('.katex')];
        if (equations.length !== 2 || document.querySelector('.katex-error') ||
          !equations.some(node => node.querySelector('.mfrac') && node.textContent.includes('frac'))) {
          throw new Error('Both embedded and plugin equations must render, including the plugin fraction');
        }
        const p = document.createElement('p'); p.textContent = 'PAGE_PLUGIN_TOKEN'; document.body.appendChild(p);
      }); },
      afterPdf(bytes) { events.push('afterPdf'); return bytes; }
    } })
  ]
});
fs.writeFileSync(root + '/result.json', JSON.stringify({ pageCounts: result.pageCounts, promiseMs: Date.now() - start, events }, null, 2));
`);
const start = Date.now();
execFileSync(process.execPath, [script, output], {
  cwd: consumer, timeout: 90000, stdio: 'inherit',
  env: { ...process.env, MD2PDF_HOME: path.join(consumer, '.md2pdf-api-runtime') },
});
const processMs = Date.now() - start;
const result = JSON.parse(fs.readFileSync(path.join(output, 'result.json'), 'utf8'));
assert.deepEqual(result.events, ['setup', 'beforeRender', 'afterPageLoad', 'afterPdf', 'teardown']);
const pdf = path.join(output, 'output.pdf');
const info = execFileSync('pdfinfo', [pdf], { encoding: 'utf8' });
assert.equal(Number(info.match(/^Pages:\s+(\d+)/m)?.[1]), result.pageCounts);
const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
for (const marker of ['API_BODY_TOKEN', 'EMBEDDED_MATH_TOKEN', 'MARKDOWN_PLUGIN_TOKEN', 'RENDER_PLUGIN_TOKEN', 'PAGE_PLUGIN_TOKEN']) {
  assert(text.includes(marker), `Consumer API PDF missing ${marker}`);
}
const fonts = execFileSync('pdffonts', [pdf], { encoding: 'utf8' });
assert.match(fonts, /KaTeX/, 'Embedded/plugin math must use the actual KaTeX fonts');
assert(!text.includes('\\frac'), 'Plugin equation must not appear as literal TeX');
const ppm = execFileSync('pdftoppm', ['-singlefile', '-r', '72', pdf], { maxBuffer: 16 * 1024 * 1024 });
const header = ppm.subarray(0, 100).toString('ascii').match(/^P6\s+\d+\s+\d+\s+255\s/);
assert(header, 'Expected RGB page raster');
let greenPixels = 0;
for (let i = header[0].length; i + 2 < ppm.length; i += 3) {
  if (ppm[i] < 30 && ppm[i + 1] > 80 && ppm[i + 2] < 30) greenPixels++;
}
assert(greenPixels > 100, 'Relative green SVG asset must appear in the actual PDF');
execFileSync('pdftoppm', ['-png', '-r', '150', pdf, path.join(output, 'output')]);
fs.writeFileSync(path.join(output, 'output.txt'), text);
fs.writeFileSync(path.join(output, 'output.info.txt'), info);
fs.writeFileSync(path.join(output, 'output.fonts.txt'), fonts);
fs.writeFileSync(path.join(output, 'verification.json'), JSON.stringify({ ...result, processMs, greenPixels }, null, 2));
console.log(`Packed API verified: ${result.pageCounts} pages; promise ${result.promiseMs}ms; natural process exit ${processMs}ms.`);
