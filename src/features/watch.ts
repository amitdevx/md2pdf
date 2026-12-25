import fs from 'node:fs';
import path from 'node:path';
import pc from 'picocolors';
import { registerShutdownHandler } from '../core/shutdown.js';

export async function watchFiles(files: string[], buildFn: () => Promise<void>, extraRoots: string[] = []) {
  console.log(pc.cyan(`\nWatch mode enabled. Watching ${files.length} file(s) for changes...`));
  let isRebuilding = false;
  let pendingBuild = false;
  const watchers: fs.FSWatcher[] = [];
  let debounce: NodeJS.Timeout | undefined;

  const cleanupWatchers = () => {
    if (debounce) clearTimeout(debounce);
    for (const watcher of watchers) {
      try {
        watcher.close();
      } catch {
        // ignore
      }
    }
    watchers.length = 0;
  };

  registerShutdownHandler(() => {
    cleanupWatchers();
  });

  const triggerBuild = async () => {
    if (isRebuilding) {
      pendingBuild = true;
      return;
    }
    isRebuilding = true;
    try {
      console.log(pc.gray('\n[Watch] Rebuilding...'));
      await buildFn();
    } catch (err) {
      console.error(pc.red('[Watch] Build failed:'), err);
    } finally {
      isRebuilding = false;
      if (pendingBuild) {
        pendingBuild = false;
        void triggerBuild();
      }
    }
  };

  // Perform initial build
  await triggerBuild();

  const roots = new Set([...files.map(file => path.dirname(path.resolve(file))), ...extraRoots.map(root => path.resolve(root))]);
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    try {
      const watcher = fs.watch(root, { recursive: true }, (_eventType, filename) => {
        const changed = filename?.toString().toLowerCase() || '';
        if (changed) {
          const extension = path.extname(changed);
          const sourceExtensions = new Set(['.md', '.markdown', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif', '.css']);
          let isDirectory = false;
          try { isDirectory = fs.statSync(path.join(root, changed)).isDirectory(); } catch { /* deleted source */ }
          if (!sourceExtensions.has(extension) && !isDirectory) return;
        }
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => { void triggerBuild(); }, 125);
      });
      watchers.push(watcher);
    } catch (e: unknown) {
      const err = e as NodeJS.ErrnoException;
      if (err.code === 'ENOSPC') {
        console.warn(pc.yellow(`Warning: OS watch limit reached. Could not watch ${root}`));
      } else {
        console.warn(pc.yellow(`Warning: Failed to watch ${root} - ${err.message}`));
      }
    }
  }
  return new Promise(() => {});
}
