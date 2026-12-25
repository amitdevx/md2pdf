import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// Retain actual output for review on each OS. Rendering is evidence, not visual approval.
const root = path.resolve(process.argv[2]);
let count = 0;
function inspect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      inspect(file);
    } else if (entry.name.endsWith('.pdf')) {
      if (fs.statSync(file).size === 0) throw new Error(`Empty PDF: ${file}`);
      const passwords = { 'encrypted-merge.pdf': 'secret123', 'config-password.pdf': 'config-secret' };
      const secret = path.basename(directory) === 'merge-existing' && entry.name === 'merged.pdf'
        ? 'merge-secret' : passwords[entry.name];
      const password = secret ? ['-upw', secret] : [];
      const prefix = file.slice(0, -4);
      fs.writeFileSync(`${prefix}.info.txt`, execFileSync('pdfinfo', [...password, file]));
      execFileSync('pdftotext', [...password, '-layout', file, `${prefix}.txt`]);
      execFileSync('pdftoppm', [...password, '-png', '-r', '150', file, prefix]);
      count++;
    }
  }
}
inspect(root);
if (count === 0) throw new Error('No PDF regression outputs were available to inspect');
console.log(`Parsed, extracted and rendered all pages of ${count} PDFs. Visual review remains separate.`);
