// Builds the page and the Android app around it: one signed file to install.
// Run: npm run app      The result: out/ship-globe-<version>.apk
//
// The key that signs the app is not in this repository. ~/.ship-globe/signing.properties names it:
//   file=/where/it/is.jks    password=...    alias=...
// Android installs an update only when it is signed with the same key as the app before it.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const stop = (why) => {
  console.error(why);
  process.exit(1);
};
const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, stdio: ['ignore', 'inherit', 'inherit'] });
const ask = (command, args) => execFileSync(command, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

const sdk = process.env.ANDROID_HOME;
if (!sdk || !existsSync(sdk)) stop('Set ANDROID_HOME to the folder with the Android build tools.');
if (!existsSync(join(root, 'android/app/src/main/assets/water.bin'))) stop('The map of land and water is missing. Make it first: npm run data:ports');
if (!existsSync(join(homedir(), '.ship-globe/signing.properties'))) stop('The key that signs the app is missing: see the top of tools/build-app.mjs.');

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const build = ask('git', ['rev-list', '--count', 'HEAD']);

run('npm', ['run', '--silent', 'build']);
run('npx', ['cap', 'sync', 'android']);
run('./gradlew', ['-q', '--console=plain', ':app:assembleRelease', `-PshipGlobeVersion=${version}`, `-PshipGlobeBuild=${build}`], join(root, 'android'));

const made = join(root, 'out', `ship-globe-${version}.apk`);
mkdirSync(join(root, 'out'), { recursive: true });
copyFileSync(join(root, 'android/app/build/outputs/apk/release/app-release.apk'), made);

const tools = join(sdk, 'build-tools', readdirSync(join(sdk, 'build-tools')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1));
const [, fingerprint] = /SHA-256 digest: (\w+)/.exec(ask(join(tools, 'apksigner'), ['verify', '--print-certs', made]));
console.log(`\n${made}\nversion ${version}, build ${build}, ${(statSync(made).size / 1e6).toFixed(1)} MB\nsigned with ${fingerprint}`);
