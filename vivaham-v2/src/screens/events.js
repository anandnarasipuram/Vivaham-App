import { sb, must } from '../lib/supabase.js';
import { S, canEdit, wid } from '../lib/store.js';
import { h, openForm, fail, toast, confirmBox } from '../lib/ui.js';
import { t } from '../lib/i18n.js';
import { page } from '../main.js';
import { fmtDate, fmtTime, hhmm, mapsUrl, telUrl } from '../lib/format.js';
import { ICON, ev, tint } from '../lib/art.js';
import { uploadFile, signed, removeFiles, pickImages, nul } from '../lib/api.js';

const SUGGEST = ['Mehandi', 'Haldi', 'Sangeet', 'Pelli', 'Reception', 'Vratham', 'Nalugu'];

export function eventForm(ev, done) {
  const v = ev ? { ...ev, start_time: hhmm(ev.start_time), _files: [] } : { type: '', guests: 0, dress_code: false, _files: [] };
  openForm({
    title: ev ? 'Edit event' : 'Add event', values: v,
    fields: [
      { k: 'type', label: 'Event', type: 'chips', opts: SUGGEST, custom: true, req: true },
      { k: 'event_date', label: 'Date', type: 'date' },
      { k: 'start_time', label: 'Start time', type: 'time' },
      { k: 'venue_name', label: 'Venue name', placeholder: 'Home, hall...' },
      { k: 'address', label: 'Address or Google Maps link', type: 'textarea' },
      { k: 'guests', label: 'How many guests?', type: 'number' },
      { k: 'dress_code', label: 'Dress code?', type: 'toggle' },
      { k: 'dress_note', label: 'Dress code note', show: (x) => x.dress_code, placeholder: 'Yellow, traditional...' },
      { k: '_ph', type: 'node', render: (x, redraw) => h('div', { class: 'f' }, h('div', { class: 'lbl' }, t('Photos')),
          h('button', { type: 'button', class: 'btn sm ghost', onclick: async () => { x._files.push(...(await pickImages())); redraw(); } }, '📷 ' + t('Add photos')),
          x._files.length ? h('span', { class: 'mute', style: 'margin-left:8px' }, x._files.length + ' ✓') : null) },
    ],
    onSave: async (x) => {
      const row = { wedding_id: wid(), type: x.type.trim(), event_date: nul(x.event_date), start_time: nul(x.start_time), venue_name: nul(x.venue_name), address: nul(x.address), guests: x.guests || 0, dress_code: !!x.dress_code, dress_note: x.dress_code ? nul(x.dress_note) : null };
      let id = ev?.id;
      if (id) await must(sb.from('events').update(row).eq('id', id)); else id = (await must(sb.from('events').insert(row).select('id').single())).id;
      for (const f of x._files) { const path = await uploadFile(f, 'events/' + id); await must(sb.from('event_photos').insert({ wedding_id: wid(), event_id: id, path })); }
      done(id);
    },
    onDelete: ev && (async () => {
      const ph = await must(sb.from('event_photos').select('path').eq('event_id', ev.id));
      await must(sb.from('events').delete().eq('id', ev.id)); await removeFiles(ph.map((p) => p.path)); location.hash = '#/events'; done();
    }),
  });
}

export async function render({ id, q }, refresh) {
  return id ? detail(id, refresh) : list(refresh, q);
}

const when = (e) => [e.event_date && new Date(e.event_date + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), e.start_time && fmtTime(e.start_time)].filter(Boolean).join(' · ').toUpperCase();

async function list(refresh, q = {}) {
  const [ve, ph] = await Promise.all([must(sb.from('vendor_events').select('event_id').eq('wedding_id', wid())), must(sb.from('event_photos').select('event_id').eq('wedding_id', wid()))]);
  const n = (rows, id) => rows.filter((x) => x.event_id === id).length;
  const guests = S.events.reduce((a, e) => a + (e.guests || 0), 0);
  const first = S.events.find((e) => e.event_date);
  page({ title: t('Events'), back: '#/home', sub: `${S.events.length} ${t('planned')} · ${guests} ${t('guests')}` },
    S.events.length ? h('div', { class: 'secrow', style: 'margin-top:4px' }, h('h2', { style: 'font-size:22px' }, t('Coming up')), first && h('span', { class: 'mute', style: 'font-weight:800' }, new Date(first.event_date + 'T00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }))) : null,
    ...S.events.map((e, i) => h('a', { class: 'evcard', href: '#/events/' + e.id },
      h('div', { class: 'pic ' + tint(e.type, i), html: ev(e.type) }),
      h('div', { class: 'grow' }, h('div', { class: 'when' }, when(e)), h('h3', null, e.type),
        h('div', { class: 'mute' }, e.guests ? `${e.guests} ${t('guests expected')}` : e.venue_name || ''),
        h('div', { class: 'pillrow' }, n(ve, e.id) ? h('span', { class: 'pill' }, `${n(ve, e.id)} ${n(ve, e.id) === 1 ? t('vendor') : t('vendors')}`) : null, e.dress_code ? h('span', { class: 'pill rose' }, t('Dress code')) : null, n(ph, e.id) ? h('span', { class: 'pill leaf' }, `${n(ph, e.id)} ${t('photos')}`) : null)),
      h('span', { class: 'mute', html: ICON.chev }))),
    canEdit() && h('button', { class: 'dashadd', onclick: () => eventForm(null, refresh) }, h('i', null, '+'), h('span', null, t('Add an event'), h('small', null, 'Sangeet, Pelli, Reception…'))),
    !S.events.length ? h('div', { class: 'empty' }, t('No events yet. Add Mehandi, Haldi, Pelli...')) : null);
  if (q.new && canEdit()) { history.replaceState(null, '', '#/events'); eventForm(null, refresh); }
}

async function detail(id, refresh) {
  const e = S.events.find((x) => x.id === id);
  if (!e) { location.hash = '#/events'; return; }
  const [photos, tasks, mats, shop, meals, ge, vend] = await Promise.all([
    must(sb.from('event_photos').select('*').eq('event_id', id).order('created_at')),
    must(sb.from('tasks').select('title,done').eq('event_id', id)),
    must(sb.from('materials').select('name,done').eq('event_id', id)),
    must(sb.from('shopping_items').select('name,bought').eq('event_id', id)),
    must(sb.from('meals').select('meal,meal_time,guests').eq('event_id', id).order('meal_time')),
    must(sb.from('guest_events').select('rsvp,guests(people)').eq('event_id', id)),
    must(sb.from('vendor_events').select('vendors(id,name,services,contact_name,phone)').eq('event_id', id)),
  ]);
  const urls = await signed(photos.map((p) => p.path));
  const sum = (r) => ge.filter((x) => x.rsvp === r).reduce((a, x) => a + (x.guests?.people || 1), 0);
  const kv = (k, val) => val ? h('div', { class: 'kv' }, h('span', { class: 'mute' }, t(k)), h('b', null, val)) : null;
  const map = e.address ? mapsUrl(e.address) : '';
  const vendors = vend.map((x) => x.vendors).filter(Boolean);
  const step = (n, title, sub) => h('div', { class: 'step' }, h('i', null, n), h('div', null, h('h3', null, t(title)), sub && h('div', { class: 'mute' }, sub)));
  page({ title: e.type, back: '#/events', medal: h('div', { class: 'medal ev', html: ev(e.type) }), right: canEdit() && h('button', { class: 'hbtn', 'aria-label': t('Edit'), onclick: () => eventForm(e, refresh), html: ICON.edit }) },
    h('div', { class: 'card big-card', style: 'margin-top:-34px;position:relative' }, step(1, 'When & where'),
      kv('Date', fmtDate(e.event_date)), kv('Start time', fmtTime(e.start_time)), kv('Venue', e.venue_name), kv('Address', e.address && !/^https?:/.test(e.address) ? e.address : ''),
      map && h('a', { class: 'btn sm gold', href: map, target: '_blank', rel: 'noopener', style: 'display:inline-block;margin-top:10px;text-decoration:none' }, '📍 ' + t('Open map'))),
    h('div', { class: 'card' }, step(2, 'Guests & dress code'), kv('Expected guests', e.guests || ''), kv('Dress code?', e.dress_code ? t('Yes') : t('No')), kv('Dress code details', e.dress_code ? e.dress_note : ''),
      h('div', { class: 'row', style: 'margin-top:10px' }, h('span', { class: 'pill leaf' }, t('Coming') + ' ' + sum('coming')), h('span', { class: 'pill' }, t('Pending') + ' ' + sum('pending')), h('span', { class: 'pill rose' }, t('Not coming') + ' ' + sum('not_coming')))),
    h('div', { class: 'card' }, step(3, 'Vendors', `${vendors.length} ${t('vendors')}`),
      ...(vendors.length ? vendors.map((v) => h('div', { class: 'row', style: 'padding:8px 0' }, h('span', { class: 'avatar', style: 'background:var(--soft);color:#6b4d00' }, (v.name || '?')[0].toUpperCase()),
        h('div', { class: 'grow' }, h('b', null, v.name), h('div', { class: 'mute' }, [(v.services || []).join(', '), v.contact_name].filter(Boolean).join(' · '))),
        v.phone && h('a', { class: 'hbtn', style: 'background:var(--leafd);border-color:var(--leafd);width:42px;height:42px', href: telUrl(v.phone), 'aria-label': t('Call'), html: ICON.phone }))) : [h('div', { class: 'mute' }, t('No vendors yet.'))])),
    meals.length ? h('div', { class: 'card' }, step(4, 'Food'), ...meals.map((m) => h('div', { class: 'kv' }, h('span', null, m.meal), h('b', null, [fmtTime(m.meal_time), m.guests ? m.guests + ' ' + t('guests') : ''].filter(Boolean).join(' · '))))) : null,
    list3('To-do', tasks.map((x) => [x.title, x.done])), list3('Materials', mats.map((x) => [x.name, x.done])), list3('Shopping', shop.map((x) => [x.name, x.bought])),
    h('div', { class: 'sec' }, t('Photos')),
    h('div', { class: 'photos' }, ...photos.map((p) => h('div', { class: 'ph' }, h('img', { src: urls[p.path], loading: 'lazy' }),
      canEdit() && h('button', { class: 'x', onclick: () => confirmBox('Delete this photo?', async () => { try { await must(sb.from('event_photos').delete().eq('id', p.id)); await removeFiles([p.path]); refresh(); } catch (er) { fail(er); } }) }, '✕')))),
    canEdit() && h('button', { class: 'btn ghost', style: 'margin-top:12px', onclick: async () => {
      try { for (const f of await pickImages()) { const path = await uploadFile(f, 'events/' + id); await must(sb.from('event_photos').insert({ wedding_id: wid(), event_id: id, path })); } refresh(); } catch (er) { fail(er); }
    } }, '📷 ' + t('Add photos')));
}
const list3 = (title, rows) => rows.length ? h('div', { class: 'card' }, h('div', { class: 'sec', style: 'margin:0 0 4px;font-size:20px' }, t(title)),
  ...rows.map(([n, d]) => h('div', { class: 'kv' }, h('span', { class: d ? 'done' : '' }, n), h('span', null, d ? '✓' : '')))) : null;
