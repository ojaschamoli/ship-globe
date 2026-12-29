// Pictures for the parts page, taken from the models: node tools/thumbs.mjs [module ...]
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import { serve } from './serve.mjs'; import { modelNames } from './check-models.mjs';
const require = createRequire('/opt/'); let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = createRequire(import.meta.url)('playwright')); }
const cut = new Set(['turbocharger', 'combustion', 'injector', 'fuelpump', 'lubefilter', 'thermostat', 'cylinderhead', 'airstarter', 'waterpump', 'governor', 'fuelfilter']);
const s = await serve(0), port = s.address().port, b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pick = process.argv.slice(2); for (const m of pick.length ? pick : modelNames()) {
  const p = await b.newPage({ viewport: { width: 640, height: 480 } }); await p.goto(`http://localhost:${port}/tools/shot.html?clear=1&${m.startsWith('job-') ? `job=${m.slice(4)}&k=0.42` : 'm=' + m}${cut.has(m) ? '&sec=1' : ''}`); await p.waitForFunction('window.ready', null, { timeout: 30000 });
  const png = `/tmp/thumb-${m}.png`; await p.screenshot({ path: png, omitBackground: true }); await p.close(); execFileSync('python3', ['-c', `from PIL import Image; i=Image.open('${png}').convert('RGBA'); i=i.crop(i.getchannel('A').point(lambda a:255*(a>40)).getbbox()); i.thumbnail((400,300),Image.LANCZOS); o=Image.new('RGBA',(400,300)); o.paste(i,((400-i.width)//2,(300-i.height)//2)); o.save('img/${m}.webp', quality=80, method=6)`]); fs.unlinkSync(png); console.log(m, fs.statSync(`img/${m}.webp`).size);
}
await b.close(); s.close();
