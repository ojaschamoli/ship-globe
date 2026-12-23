// Lists every file the app needs, for the service worker: node tools/build-files.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; const root = fileURLToPath(new URL('..', import.meta.url));
export const appFiles = () => ['css', 'js', 'vendor', 'fonts', 'img'].flatMap(d => fs.readdirSync(path.join(root, d), { recursive: true, withFileTypes: true }).filter(e => e.isFile() && !/LICENSE|\.txt$/.test(e.name)).map(e => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'))).concat('index.html', 'manifest.webmanifest').sort();
if (process.argv[1] === fileURLToPath(import.meta.url)) fs.writeFileSync(path.join(root, 'files.json'), JSON.stringify(appFiles(), null, 0).replace(/,/g, ',\n') + '\n');
