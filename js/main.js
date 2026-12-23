import { store } from './ui.js'; import { byId } from './content/index.js'; import modulePage, { TABS } from './pages/module.js'; import numbersPage from './pages/numbers.js'; import { partsPage, operatePage, faultsPage, quizPage, askPage, aboutPage } from './pages/others.js'; import { connect } from './progress.js';
const main = document.getElementById('page'), NAV = { parts: partsPage, operate: operatePage, faults: faultsPage, numbers: numbersPage, quiz: quizPage, ask: askPage, about: aboutPage }; let page = null, key = null;
function route() {
  const [a, b, ...c] = decodeURIComponent(location.hash.slice(1)).split('-'), id = byId.has(a) || NAV[a] ? a : 'engine', first = page === null; let el;
  if (byId.has(id)) {
    const tab = TABS.some(t => t[0] === b) || b === 'part' ? b : ''; if (key === id) { page.show(tab || '', c[0]); return mark(id); }
    leave(); el = modulePage(id); main.replaceChildren(el); el.mount(); el.show(tab || '', c[0]);
  } else { leave(); el = NAV[id](b); main.replaceChildren(el); }
  const same = key === id; page = el; key = id; mark(id); document.title = (el.querySelector('h1')?.textContent || 'Engine') + ' · Generator tutor'; if (first) return; if (!same) scrollTo(0, 0); if (id === 'ask') el.focusField(); else if (!same) el.querySelector('h1')?.focus({ preventScroll: true });
}
const leave = () => { page?.quiz?.stop?.(); page?.leave?.(); };
function mark(id) { const sec = NAV[id] ? id : id === 'engine' ? 'engine' : 'parts'; for (const a of document.querySelectorAll('[data-nav]')) a.dataset.nav === sec ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); }
function start(d) { if (d?.store) store.merge(d.store); addEventListener('hashchange', route); route(); connect(); }
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ store: store.dump() })); hot?.ready ? hot.ready(start) : start(hot?.data);
if ('serviceWorker' in navigator && window.top === window && !window.claude && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
