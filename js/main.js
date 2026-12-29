import { store } from './ui.js'; import { byId } from './content/index.js'; import modulePage, { TABS } from './pages/module.js'; import numbersPage from './pages/numbers.js'; import { partsPage, operatePage, faultsPage, quizPage, aboutPage } from './pages/others.js'; import { connect } from './progress.js';
const main = document.getElementById('page'), NAV = { parts: partsPage, operate: operatePage, faults: faultsPage, numbers: numbersPage, quiz: quizPage, ask: lazy(() => import('./pages/chat.js')), about: aboutPage, home: lazy(() => import('./pages/home.js')), run: lazy(() => import('./pages/run.js')), overhaul: lazy(() => import('./pages/overhaul.js')), damage: lazy(() => import('./pages/damage.js')), cases: lazy(() => import('./pages/cases.js')), emergency: lazy(() => import('./pages/emergency.js')) }; let page = null, key = null, turn = 0;
function lazy(load) { let made; return (...a) => made ? made(...a) : load().then(m => (made = m.default)(...a)); }
async function route() {
  const mine = ++turn;
  const [a, b, ...c] = decodeURIComponent(location.hash.slice(1)).split('-'), id = byId.has(a) || NAV[a] ? a : 'home', first = page === null; let el;
  if (byId.has(id)) {
    const tab = TABS.some(t => t[0] === b) || b === 'part' ? b : ''; if (key === id) { page.show(tab || '', c[0]); return mark(id); }
    leave(); el = modulePage(id); main.replaceChildren(el); el.mount(); el.show(tab || '', c[0]);
  } else {
    if (key === id && page?.go?.(b, c[0], c[1])) return mark(id);
    el = NAV[id](b, c[0], c[1]); if (el instanceof Promise) { main.setAttribute('aria-busy', 'true'); el = await el.catch(e => { console.error(e); return failed(); }); if (mine !== turn) return; main.removeAttribute('aria-busy'); }
    leave(); main.replaceChildren(el); el.mount?.();
  }
  const same = key === id; page = el; key = id; mark(id); document.title = (el.querySelector('h1')?.textContent || 'Engine') + ' · Generator tutor'; if (first) return; if (!same) scrollTo(0, 0); if (!same) el.querySelector('h1')?.focus({ preventScroll: true }); if (id === 'ask') el.focusField?.();
}
const failed = () => { const d = document.createElement('article'); d.className = 'plain'; d.innerHTML = '<header class="title"><div class="wrap"><h1 tabindex="-1">This page did not load</h1></div></header><section class="pane wrap"><p>Check the connection, then open it again.</p></section>'; return d; };
const leave = () => { page?.quiz?.stop?.(); page?.leave?.(); };
function mark(id) { const sec = { damage: 'faults', cases: 'faults', emergency: 'faults', operate: 'run' }[id] || (NAV[id] ? id : 'parts'); for (const a of document.querySelectorAll('[data-nav]')) a.dataset.nav === sec ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); }
function start(d) { if (d?.store) store.merge(d.store); addEventListener('hashchange', route); route(); connect(); }
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ store: store.dump() })); hot?.ready ? hot.ready(start) : start(hot?.data);
if ('serviceWorker' in navigator && window.top === window && !window.claude && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
