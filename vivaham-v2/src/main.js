import './style.css';
import { sb, configured } from './lib/supabase.js';
import { S } from './lib/store.js';
import { h, clear, fail, toast } from './lib/ui.js';
import { t, setLang, getLang } from './lib/i18n.js';
import { loadWeddings, loadContext } from './lib/api.js';
import * as auth from './screens/auth.js';
import { initNative, isNative } from './lib/platform.js';
import { ICON, NAV_ICON, MISC_ART } from './lib/art.js';

const app = document.getElementById('app');
const routes = {};
export const register = (name, mod) => (routes[name] = mod);

const NAV = [['home', 'home', 'Home'], ['events', 'events', 'Events'], ['guests', 'guests', 'Guests'], ['materials', 'materials', 'Materials']];

// page shell: curved header + content + floating bottom nav.
// float: a node that overlaps the header (summary card); medal: round picture above the title; hero: taller header (home)
export function page({ title, sub, back, right, nav = true, fab, float, medal, hero, extra }, ...content) {
  clear(app);
  const hdr = h('div', { class: 'hdr' + (float || hero ? ' float' : '') + (hero ? ' hero' : '') },
    h('div', { class: 'in' },
      back && h('button', { class: 'back l', 'aria-label': 'Back', onclick: () => (location.hash = back), html: ICON.back }),
      h('div', { class: 'mid' }, medal, h('h1', null, title), sub && h('div', { class: 'sub' }, sub)),
      right && h('div', { class: 'r' }, right)),
    extra);
  const main = h('main', { class: float ? 'float' : '' }, float && h('div', { class: 'floatcard' }, float), ...content);
  app.append(hdr, main);
  if (fab) app.append(h('button', { class: 'fab', onclick: fab.onclick }, h('span', { html: ICON.plus }), fab.label));
  if (nav) {
    const cur = parseHash().name;
    app.append(h('nav', { class: 'nav' }, ...NAV.map(([k, i, l]) => h('a', { href: '#/' + k, class: cur === k ? 'on' : '' }, h('span', { html: NAV_ICON[i] }), t(l)))));
  }
  window.scrollTo(0, 0);
}
// auth-style page: dotted header with a round logo, then a white card
export function plain(...content) { clear(app); app.append(h('div', { class: 'auth' }, ...content)); }
export function authPage({ title, sub, icon, back, card, body }) {
  clear(app);
  app.append(h('div', { class: 'auth' },
    h('div', { class: 'hdr float' },
      h('div', { class: 'in', style: 'align-items:flex-start' },
        back && h('button', { class: 'back l', onclick: () => (location.hash = back), html: ICON.back }),
        h('div', { class: 'mid' }, h('div', { class: 'medal', html: icon || MISC_ART.couple }), h('h1', null, title), sub && h('div', { class: 'sub' }, sub)))),
    card && h('div', { class: 'authcard' }, ...[].concat(card)),
    body && h('div', { class: 'authbody' }, ...[].concat(body))));
  window.scrollTo(0, 0);
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] || '', id: parts[1], q: Object.fromEntries(new URLSearchParams(qs || '')) };
}

const PUBLIC = ['login', 'signup', 'forgot', 'reset', 'join'];
let token = 0, recovery = false;

export async function go() {
  const my = ++token;
  const r = parseHash();
  if (!configured) return plain(h('h1', { class: 'serif' }, 'Almost there'), h('p', null, 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to a .env file (see .env.example), then restart.'));
  try {
    if (recovery && r.name !== 'reset') { location.hash = '#/reset'; return; }
    if (!S.user) {
      const { data } = await sb.auth.getSession();
      S.user = data.session?.user || null;
    }
    if (!S.user) {
      if (!PUBLIC.includes(r.name)) { location.hash = '#/login'; return; }
      return auth.screens[r.name]({ q: r.q });
    }
    if (!S.profile) {
      const { data } = await sb.from('profiles').select('*').eq('user_id', S.user.id).maybeSingle();
      S.profile = data || { name: '', language: 'en' };
      if (data?.language) setLang(data.language);
    }
    if (r.name === 'reset') return auth.screens.reset({ q: r.q });
    if (r.name === 'join') return auth.screens.join({ q: r.q });
    if (!S.wedding) await loadWeddings();
    if (!S.wedding) { if (r.name !== 'onboard') { location.hash = '#/onboard'; return; } return auth.screens.onboard({}); }
    if (PUBLIC.includes(r.name) || r.name === 'onboard' || !r.name) { location.hash = '#/home'; return; }
    await loadContext();
    if (my !== token) return;
    const mod = routes[r.name];
    if (!mod) { location.hash = '#/home'; return; }
    await mod.render({ id: r.id, q: r.q }, () => go());
  } catch (e) { fail(e); }
}

export async function reloadAll() { S.wedding = null; S.members = []; S.events = []; await loadWeddings(); }
export function afterAuthRedirect() {
  const code = sessionStorage.getItem('joinCode');
  location.hash = code ? '#/join?code=' + encodeURIComponent(code) : '#/home';
  go();
}

if (configured) {
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') { recovery = true; S.user = session?.user || null; go(); }
    if (ev === 'SIGNED_OUT') { Object.assign(S, { user: null, profile: null, wedding: null, weddings: [], members: [], events: [] }); recovery = false; }
  });
}
export const endRecovery = () => (recovery = false);

// live updates: any change in the wedding redraws the current screen (not while a form is open)
let rt, deb;
export function startRealtime() {
  if (rt || !configured) return;
  rt = sb.channel('vivaham-live').on('postgres_changes', { event: '*', schema: 'vivaham' }, () => {
    clearTimeout(deb);
    deb = setTimeout(() => { if (!document.querySelector('.ov')) go(); }, 600);
  }).subscribe();
}

// a recovery link lands on /#access_token=...&type=recovery : turn it into a session
async function bootRecovery() {
  const hash = location.hash;
  if (hash.includes('type=recovery') && hash.includes('access_token')) {
    const p = new URLSearchParams(hash.replace(/^#\/?/, ''));
    await sb.auth.setSession({ access_token: p.get('access_token'), refresh_token: p.get('refresh_token') });
    recovery = true; history.replaceState(null, '', location.pathname + '#/reset');
  }
}

// old V1 invite links (/join/CODE) open the Join screen
const oldJoin = location.pathname.match(/^\/join\/([A-Za-z0-9-]+)\/?$/);
if (oldJoin) history.replaceState(null, '', '/#/join?code=' + encodeURIComponent(oldJoin[1]));

// a link opened the store app (invite, password reset): turn it into a route
async function openLink(url) {
  try {
    const u = new URL(url);
    const hash = u.protocol.startsWith('http') ? u.hash : '#/' + (u.host + u.pathname).replace(/\/+$/, '') + u.search;
    if (!hash || hash === '#') return;
    history.replaceState(null, '', location.pathname + hash);
    if (configured) await bootRecovery();
    go();
  } catch (e) { console.error(e); }
}
// phone back button (Android): close a sheet first, then go back, then leave the app
function onBack(canGoBack, exit) {
  const ov = document.querySelector('.ov');
  if (ov) { ov.remove(); return; }
  if (canGoBack && !['', '#/home', '#/login', '#/onboard'].includes(location.hash)) history.back(); else exit();
}

import('./screens/index.js').then(async () => {
  document.documentElement.lang = getLang();
  await initNative({ onUrl: openLink, onBack });
  if (configured) await bootRecovery();
  window.addEventListener('hashchange', go);
  go();
  if ('serviceWorker' in navigator && import.meta.env.PROD && !isNative()) navigator.serviceWorker.register('/sw.js').catch(() => {});
});
