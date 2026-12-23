// Lets Node resolve the browser import map, so models can be built and tested without a browser.
import { registerHooks } from 'node:module';
const v = new URL('../vendor/three/', import.meta.url);
registerHooks({ resolve(s, c, n) { if (s === 'three') return n(new URL('three.module.min.js', v).href, c); if (s.startsWith('three/addons/')) return n(new URL('addons/' + s.slice(13), v).href, c); return n(s, c); } });
