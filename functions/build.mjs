// Build Cloud Functions into CommonJS bundles and the entry point lib/main.js
// ("main" in package.json):
//
//   lib/index.js    <- src/index.ts          functions WITHOUT secrets (ping)
//   lib/booking.js  <- src/booking/index.ts  booking functions; they declare
//                                            the BOOKING_HMAC_KEY secret
//   lib/main.js     generated below: turns source maps on, loads index.js and,
//                   depending on BOOKING_FUNCTIONS_IN_CLOUD, booking.js
//
// Why two bundles: the Firebase CLI looks at EVERY function the code exports,
// also during `firebase deploy --only functions:ping`. If any of them has a
// secret, the CLI enables the Secret Manager API on the project by itself and
// asks for the secret value (firebase-tools 15.5.1:
// lib/deploy/functions/prepare.js, ensureAllRequiredAPIsEnabled runs on the
// whole backend, before the --only filter). A module that calls defineSecret
// must therefore not even be loaded when only `ping` is meant to deploy.
//
// - Code from workspace packages (@bookingapp/shared-types,
//   @bookingapp/booking-core) is bundled INTO the files. They are resolved
//   through "paths" in functions/tsconfig.json, so they never have to be
//   installed by Cloud Build.
// - Every package listed in "dependencies" of functions/package.json stays
//   external (plain require) and is installed in the cloud by `npm ci` from
//   functions/package-lock.json. Both bundles therefore share one
//   firebase-admin instance (initialized in src/index.ts).
// - functions/legacy/ is dormant code: nothing in src/ imports it, so it is
//   never part of a bundle.
// - Types are NOT checked here. Run `npm run typecheck` (tsc --noEmit).
import { build } from 'esbuild';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'));
const external = Object.keys(pkg.dependencies ?? {});

// Remove stale output so that nothing old is uploaded with the deploy.
rmSync(resolve(dir, 'lib'), { recursive: true, force: true });

/**
 * Are the booking functions (createBooking, getBooking, cancelBooking,
 * rescheduleBooking) exported in the CLOUD?
 *
 * Decided at BUILD time, by either of:
 *   - the environment variable BOOKING_FUNCTIONS_IN_CLOUD (exactly "true"
 *     switches it on; anything else, or no variable, is off);
 *   - the argument `--cloud` (`node build.mjs --cloud`, from the repo root:
 *     `npm run functions:build:cloud`) - needs no shell syntax, so it works
 *     the same in PowerShell, cmd and bash.
 * The value is baked into lib/main.js, so the deploy discovery and the cloud
 * runtime always agree.
 *
 * Off (default): the booking functions exist only in the Functions emulator
 * (which sets FUNCTIONS_EMULATOR=true). A deploy sees `ping` alone, needs no
 * secret and does not touch Secret Manager.
 *
 * On: ONLY after Michal agrees to enable the Secret Manager API (task 8 of
 * Sprint 2). Create the secret first:
 *   firebase functions:secrets:set BOOKING_HMAC_KEY --project bookingapp-dev
 *
 * HOW TO DEPLOY WITH THE BOOKING FUNCTIONS. `firebase deploy` (also
 * `npm run deploy:dev`) runs the predeploy hook from firebase.json, which
 * REBUILDS lib/ with `npm run build` = `node build.mjs` WITHOUT `--cloud`.
 * A lib/ built earlier with `npm run functions:build:cloud` is therefore
 * thrown away by the deploy; that script is for checking locally what a cloud
 * build exports. For the deploy itself the VARIABLE must be set in the
 * process that runs it - the predeploy build inherits it:
 *   PowerShell:  $env:BOOKING_FUNCTIONS_IN_CLOUD = 'true'; npm run deploy:dev
 *   bash:        BOOKING_FUNCTIONS_IN_CLOUD=true npm run deploy:dev
 *
 * FROM THE FIRST SUCH DEPLOY ON, EVERY DEPLOY NEEDS THE VARIABLE. A deploy
 * built without it exports `ping` alone, and the Firebase CLI then treats
 * createBooking, getBooking, cancelBooking and rescheduleBooking as removed
 * from the source: interactively it asks whether to DELETE them (answer N),
 * non-interactively it stops with an error - unless `--force` is given, which
 * deletes them without asking. Never use `--force` on this project. This
 * build prints which of the two variants it produced as its last line; read
 * it in the deploy output before confirming anything.
 */
const BOOKING_FUNCTIONS_IN_CLOUD =
  process.env.BOOKING_FUNCTIONS_IN_CLOUD === 'true' || process.argv.slice(2).includes('--cloud');

const result = await build({
  absWorkingDir: dir,
  entryPoints: { index: 'src/index.ts', booking: 'src/booking/index.ts' },
  outdir: 'lib',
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

// Entry point. Node reads a source map only for files it loads AFTER source
// maps are switched on, so the switch cannot live inside the bundle itself
// (checked: an esbuild banner in lib/index.js has no effect). This does the
// same as NODE_OPTIONS=--enable-source-maps, but needs no committed .env file
// and works the same way in the cloud and in the emulator: stack traces point
// at functions/src/*.ts and packages/*/src/*.ts.
writeFileSync(
  resolve(dir, 'lib/main.js'),
  [
    "'use strict';",
    '// Generated by functions/build.mjs - do not edit.',
    'process.setSourceMapsEnabled(true);',
    "const functions = { ...require('./index.js') };",
    '// Booking functions declare a secret - see BOOKING_FUNCTIONS_IN_CLOUD in build.mjs.',
    `const bookingInCloud = ${BOOKING_FUNCTIONS_IN_CLOUD};`,
    "if (bookingInCloud || process.env.FUNCTIONS_EMULATOR === 'true') {",
    "  Object.assign(functions, require('./booking.js'));",
    '} else {',
    '  // Once per process start: makes a deploy without the booking functions visible in the logs.',
    "  console.warn('Booking functions are NOT exported: built without BOOKING_FUNCTIONS_IN_CLOUD=true.');",
    '}',
    'module.exports = functions;',
    '',
  ].join('\n')
);

const fromWorkspace = inputs.filter((file) => file.startsWith('../packages/'));
console.log(
  `Bundled ${inputs.length} source files, ${fromWorkspace.length} from workspace packages; ` +
    `external: ${external.join(', ')}`
);
console.log(
  BOOKING_FUNCTIONS_IN_CLOUD
    ? 'Booking functions: exported everywhere (the cloud deploy needs the BOOKING_HMAC_KEY secret).'
    : 'Booking functions: emulator only. A cloud deploy of THIS build exports the functions of lib/index.js alone ' +
        'and would offer to delete deployed booking functions - see BOOKING_FUNCTIONS_IN_CLOUD in functions/build.mjs.'
);
