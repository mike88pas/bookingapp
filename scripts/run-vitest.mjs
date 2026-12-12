// Launcher for vitest. On Windows a terminal that starts in `c:\...` (lowercase
// drive letter) makes vitest load its own modules under two different paths
// (main process vs workers), and every test file fails on `describe`. We reset
// the working directory with an uppercase drive letter and resolve the vitest
// CLI from that normalized path (not from import.meta.url, which keeps the
// lowercase letter).
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const cwd = process.cwd();
if (process.platform === 'win32' && /^[a-zA-Z]:/.test(cwd)) {
  process.chdir(cwd[0].toUpperCase() + cwd.slice(1));
}

const vitestCli = path.join(process.cwd(), 'node_modules', 'vitest', 'vitest.mjs');
const result = spawnSync(process.execPath, [vitestCli, ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(result.status ?? 1);
