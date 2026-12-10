import { S, canEdit } from '../lib/store.js';
import { h } from '../lib/ui.js';
import { t } from '../lib/i18n.js';
import { page, startRealtime } from '../main.js';
import { daysUntil, fmtDate, todayStr } from '../lib/format.js';
import { MODULE_ART, NAV_ICON, ev, tint } from '../lib/art.js';

const TILES = ['tasks', 'shopping', 'budget', 'stays', 'guests', 'food', 'transport', 'vendors'];
const LABEL = { tasks: 'To-do', shopping: 'Shopping', budget: 'Budget', stays: 'Stays', guests: 'Guests', food: 'Food', transport: 'Transport', vendors: 'Vendor list' };

export async function render() {
  startRealtime();
  const w = S.wedding, d = daysUntil(w.wedding_date);
  const tiles = TILES.filter((k) => k !== 'budget' || canEdit()); // helpers never see budget
  const upcoming = S.events.filter((e) => !e.event_date || e.event_date >= todayStr()).slice(0, 5);
  const pill = h('div', { class: 'countpill' },
    h('span', { class: 'n' }, d == null ? '—' : d > 0 ? d : d === 0 ? '🎉' : '✓'),
    h('span', null,
      h('b', null, d == null ? t('Set the wedding date in Profile') : d > 0 ? t('days to go') + ' ' + t('to the big day') : d === 0 ? t('Today is the day! 🎉') : t('Congratulations! 🎉')),
      h('span', { class: 'd' }, w.wedding_date ? fmtDate(w.wedding_date) : '')));
  page({ title: w.name, hero: true, extra: pill,
    right: h('a', { class: 'hbtn profbtn', href: '#/profile', 'aria-label': t('Profile'), html: NAV_ICON.profile }) },
    h('section', { class: 'plan' }, h('h2', null, t('Plan the wedding')),
      h('div', { class: 'tiles', role: 'list' }, ...tiles.map((k) => h('a', { class: 'tile', href: '#/' + k, role: 'listitem' }, h('span', { html: MODULE_ART[k] }), t(LABEL[k]))))),
    h('div', { class: 'secrow' }, h('h2', null, t('Your events')), h('a', { href: '#/events' }, t('See all'))),
    h('div', { class: 'evgrid' },
      ...upcoming.map((e, i) => h('a', { class: 'evtile', href: '#/events/' + e.id },
        h('div', { class: 'pic ' + tint(e.type, i) }, h('span', { html: ev(e.type) }), e.event_date && h('span', { class: 'date' }, fmtDay(e.event_date))), e.type)),
      canEdit() && h('a', { class: 'evtile addtile', href: '#/events?new=1' }, h('div', { class: 'pic' }, h('i', null, '+')), t('Add event'))));
}
const fmtDay = (iso) => new Date(iso + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
