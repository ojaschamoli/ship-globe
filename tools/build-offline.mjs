// Packs the whole app into one HTML file that opens without internet or a server: npm run offline -> dist/generator-tutor.html
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { appFiles } from './build-files.mjs';
const root = fileURLToPath(new URL('..', import.meta.url)), read = f => fs.readFileSync(path.join(root, f), 'utf8'), b64 = f => fs.readFileSync(path.join(root, f)).toString('base64');
const js = appFiles().filter(f => f.endsWith('.js')), map = {}, name = f => 'app/' + f, V = 'vendor/three/';
for (const f of js) {
  const to = s => name(path.posix.normalize(path.posix.join(path.posix.dirname(f), s)));
  const code = read(f).replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"`])(\.\.?\/[^'"`]+)\2/g, (_, a, q, s) => a + q + to(s) + q); map[name(f)] = 'data:text/javascript;charset=utf-8;base64,' + Buffer.from(code).toString('base64');
}
map.three = map[name(V + 'three.module.min.js')]; for (const f of js.filter(f => f.startsWith(V + 'addons/'))) map['three/addons/' + path.basename(f)] = map[name(f)]; // the same address, so the same module
const css = read('css/app.css').replace(/url\(\.\.\/(fonts\/[^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${b64(f)})`), pics = Object.fromEntries(appFiles().filter(f => f.endsWith('.webp')).map(f => [path.basename(f, '.webp'), 'data:image/webp;base64,' + b64(f)]));
let html = read('index.html').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`).replace(/<script type="importmap">.*?<\/script>/s, () => `<script>PICS=${JSON.stringify(pics)}</script><script type="importmap">${JSON.stringify({ imports: map })}</script>`).replace(/<script type="module" src="js\/main.js"><\/script>/, `<script type="module">import 'app/js/main.js'</script>`).replace(/<link rel="manifest"[^>]*>\n/, '').replace(/href="img\/icon.svg"/, `href="data:image/svg+xml;base64,${b64('img/icon.svg')}"`);
fs.mkdirSync(path.join(root, 'dist'), { recursive: true }); fs.writeFileSync(path.join(root, 'dist/generator-tutor.html'), html); console.log('dist/generator-tutor.html', (html.length / 1048576).toFixed(1) + ' MB');
