// Build Cloud Functions into a single CommonJS file: lib/index.js.
//
// - Code from workspace packages (@bookingapp/shared-types, later
//   @bookingapp/booking-core) is bundled INTO the file. They are resolved
//   through "paths" in functions/tsconfig.json, so they never have to be
//   installed by Cloud Build.
// - Every package listed in "dependencies" of functions/package.json stays
//   external (plain require) and is installed in the cloud by `npm ci` from
//   functions/package-lock.json.
// - Types are NOT checked here. Run `npm run typecheck` (tsc --noEmit).
import { build } from 'esbuild';
import { readFileSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'));
const external = Object.keys(pkg.dependencies ?? {});

// Remove stale output so that nothing old is uploaded with the deploy.
rmSync(resolve(dir, 'lib'), { recursive: true, force: true });

const result = await build({
  absWorkingDir: dir,
  entryPoints: ['src/index.ts'],
  outfile: 'lib/index.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  tsconfig: 'tsconfig.json',
  external,
  sourcemap: true,
  metafile: true,
  logLevel: 'info',
});

const inputs = Object.keys(result.metafile.inputs);

// Guard: an npm package that is not declared in "dependencies" would be
// silently inlined from a node_modules directory (also from the repo root).
// Such a copy is not pinned by functions/package-lock.json, so fail instead.
const inlined = inputs.filter((file) => file.includes('node_modules/'));
if (inlined.length > 0) {
  console.error(
    'Build failed: npm packages were inlined into the bundle. ' +
      'Add them to "dependencies" in functions/package.json:'
  );
  for (const file of inlined) console.error(`  ${file}`);
  rmSync(resolve(dir, 'lib'), { recursive: true, force: true });
  process.exit(1);
}

const fromWorkspace = inputs.filter((file) => file.startsWith('../packages/'));
console.log(
  `Bundled ${inputs.length} source files, ${fromWorkspace.length} from workspace packages; ` +
    `external: ${external.join(', ')}`
);
