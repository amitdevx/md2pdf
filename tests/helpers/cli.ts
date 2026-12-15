import { execFile } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

const cli = path.resolve('dist/cli/index.js');
let sequence = 0;

// Unlike the legacy contract helper, retain the caller's cache/overwrite policy.
export function runCli(args: string[], options: { cwd: string; env?: NodeJS.ProcessEnv; timeout?: number }) {
  const evidence = process.env.MD2PDF_TEST_ARTIFACTS
    ? path.join(options.cwd, `cli-${String(++sequence).padStart(4, '0')}.json`) : undefined;
  return new Promise<{ status: number; stdout: string; stderr: string }>((resolve, reject) => {
    execFile(process.execPath, [cli, ...args], {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      timeout: options.timeout ?? 90000,
      maxBuffer: 4 * 1024 * 1024,
      encoding: 'utf8',
    }, (error, stdout, stderr) => {
      if (evidence) fs.writeFileSync(evidence, JSON.stringify({ command: [process.execPath, cli, ...args], cwd: options.cwd,
        status: error?.code ?? 0, stdout, stderr }, null, 2));
      if (error && typeof error.code !== 'number') return reject(error);
      resolve({ status: error?.code as number ?? 0, stdout, stderr });
    });
  });
}
