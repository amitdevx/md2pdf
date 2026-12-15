import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// Verify the actual CLI/consumer artifact, including encrypted content and merge order.
const [input, expectedPages, ...args] = process.argv.slice(2);
const passwordIndex = args.indexOf('--password');
const password = passwordIndex < 0 ? undefined : args.splice(passwordIndex, 2)[1];
assert(args.length > 0, 'Expected text markers are required');
assert(fs.statSync(input).size > 0, 'PDF must be nonempty');
const credentials = password ? ['-upw', password] : [];
if (password) {
  for (const flags of [[], ['-upw', 'deliberately-wrong-password']]) {
    assert.throws(() => execFileSync('pdfinfo', [...flags, input], { stdio: 'pipe' }),
      'Encrypted output must reject missing and incorrect passwords');
  }
}
const info = execFileSync('pdfinfo', [...credentials, input], { encoding: 'utf8' });
assert.equal(Number(info.match(/^Pages:\s+(\d+)/m)?.[1]), Number(expectedPages));
if (password) assert.match(info, /^Encrypted:\s+yes/m);
const text = execFileSync('pdftotext', [...credentials, '-layout', input, '-'], { encoding: 'utf8' });
for (const marker of args) assert(text.includes(marker), `Missing PDF text: ${marker}`);
if (Number(expectedPages) > 1 && args.length === Number(expectedPages)) {
  const pages = text.split('\f');
  args.forEach((marker, index) => assert(pages[index].includes(marker), `Wrong page order: ${marker}`));
}
const evidence = path.join(process.env.GITHUB_WORKSPACE || process.cwd(), 'pdf-test-artifacts');
fs.mkdirSync(evidence, { recursive: true });
const target = path.join(evidence, path.basename(input));
fs.copyFileSync(input, target);
const prefix = target.slice(0, -4);
fs.writeFileSync(`${prefix}.info.txt`, info);
fs.writeFileSync(`${prefix}.txt`, text);
execFileSync('pdftoppm', [...credentials, '-png', '-r', '150', target, prefix]);
console.log(`Verified ${input}: ${expectedPages} pages, expected text, authentication and page order where applicable. Rendered all pages.`);
