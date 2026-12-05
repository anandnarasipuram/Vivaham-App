import { sb, must } from '../lib/supabase.js';
import { S, wid, canEdit } from '../lib/store.js';
import { h, openForm, fail, toast, confirmBox, clear } from '../lib/ui.js';
import { t } from '../lib/i18n.js';
import { page } from '../main.js';
import { money, fmtDate, fmtShort, todayStr } from '../lib/format.js';
import { ICON } from '../lib/art.js';
import { eventOpts, memberOpts, nul, uploadFile, signed, removeFiles, pickImages } from '../lib/api.js';

const CATS = ['Shopping', 'Stays', 'Food', 'Transport', 'Vendors', 'Other'];
const METHODS = [{ v: 'cash', l: 'Cash' }, { v: 'upi', l: 'UPI' }, { v: 'card', l: 'Card' }, { v: 'bank', l: 'Bank transfer' }];
let tab = 'pay', evF = '', whoF = '';
const iconFor = (c) => ({ Shopping: ICON.bag, Vendors: ICON.store }[c] || ICON.store);

export async function render({ id }, refresh) {
  if (!canEdit()) { location.hash = '#/home'; return; }
  const [sum, pays, books] = await Promise.all([
    must(sb.rpc('budget_summary', { p_wedding: wid() })),
    must(sb.from('payments').select('*').eq('wedding_id', wid()).order('paid_on', { ascending: false }).order('created_at', { ascending: false })),
    must(sb.from('v_bookings').select('*').eq('wedding_id', wid())),
  ]);
  const due = books.filter((b) => Number(b.total) - Number(b.paid) > 0).sort((a, b) => (b.total - b.paid) - (a.total - a.paid));

  const editTotal = () => openForm({ title: 'Total budget', values: { v: sum.total_budget || null },
    fields: [{ k: 'v', label: 'Total budget (₹)', type: 'number', req: true }],
    onSave: async (x) => { await must(sb.from('budget_settings').upsert({ wedding_id: wid(), total_budget: x.v })); refresh(); } });

  const payForm = (pay, preset = {}) => {
    const v = pay ? { ...pay, part: pay.total_price != null } : { title: '', category: 'Other', amount: null, paid_on: todayStr(), method: 'upi', paid_by: S.wedding.member_id, event_id: '', part: false, ...preset };
    const booking = pay?.origin === 'booking';
    openForm({
      title: pay ? 'Payment' : 'Add payment', values: v, saveLabel: booking ? 'Close' : 'Save',
      fields: booking ? [{ k: '_i', type: 'node', render: () => h('p', { class: 'mute' }, t('This came from a price block. Change it where you added the price (Shopping, Stays, Food, Transport or Vendors).')) }] : [
        { k: 'title', label: 'What was it for?', req: true },
        { k: 'category', label: 'Category', type: 'chips', opts: CATS },
        { k: 'amount', label: 'Amount paid (₹)', type: 'number', req: true },
        { k: 'part', label: 'Is this only a part / advance?', type: 'toggle', show: (x) => !x.source_type },
        { k: 'total_price', label: 'Full price (₹)', type: 'number', show: (x) => x.part && !x.source_type },
        { k: 'paid_on', label: 'Paid on', type: 'date' },
        { k: 'paid_by', label: 'Paid by', type: 'chips', opts: memberOpts() },
        { k: 'method', label: 'How', type: 'chips', opts: METHODS },
        { k: 'event_id', label: 'For which event?', type: 'chips', opts: eventOpts(t('Whole wedding')) },
        { k: 'note', label: 'Note', type: 'textarea' },
        { k: '_r', type: 'node', render: (x, redraw) => h('div', { class: 'f' }, h('div', { class: 'lbl' }, t('Receipt photo')),
            h('button', { type: 'button', class: 'btn sm ghost', onclick: async () => { const f = (await pickImages(false))[0]; if (f) { x._file = f; redraw(); } } }, '📷 ' + (x._file ? '✓ ' + x._file.name.slice(0, 18) : x.receipt_path ? t('Change photo') : t('Add photo'))),
            x.receipt_path && !x._file ? h('button', { type: 'button', class: 'link', onclick: async () => { const u = (await signed([x.receipt_path]))[x.receipt_path]; if (u) window.open(u, '_blank'); } }, t('View receipt')) : null) },
      ],
      onSave: async (x) => {
        if (booking) return;
        const row = { wedding_id: wid(), title: x.title.trim(), category: x.category, amount: x.amount, paid_on: x.paid_on || todayStr(), paid_by: nul(x.paid_by), method: x.method || 'upi', event_id: nul(x.event_id), note: nul(x.note),
          total_price: x.part && !x.source_type ? nul(x.total_price) : null, source_type: x.source_type || null, source_id: x.source_id || null, origin: 'budget' };
        if (x._file) { const old = pay?.receipt_path; row.receipt_path = await uploadFile(x._file, 'receipts'); if (old) await removeFiles([old]); }
        if (pay) await must(sb.from('payments').update(row).eq('id', pay.id)); else await must(sb.from('payments').insert(row));
        refresh();
      },
      onDelete: pay && !booking && (async () => { await must(sb.from('payments').delete().eq('id', pay.id)); await removeFiles([pay.receipt_path]); refresh(); }),
    });
  };

  if (id) return detail(id, pays, books, payForm);

  const name = (mid) => S.members.find((m) => m.id === mid)?.name || '';
  const used = sum.total_budget ? Math.min(100, ((sum.paid + sum.still_to_pay) / sum.total_budget) * 100) : 0;
  const paidPct = sum.total_budget ? Math.min(100, (sum.paid / sum.total_budget) * 100) : 0;
  const floatCard = h('div', { class: 'card big-card', style: 'margin:0' },
    h('div', { class: 'eyebrow', style: 'margin:0 0 4px' }, t('Paid so far')),
    h('div', { class: 'hero-amt' }, money(sum.paid)),
    h('div', { class: 'row', style: 'margin-top:6px' }, h('span', { class: 'grow' }, `${t('of')} ${money(sum.total_budget)} ${t('budget')}`),
      h('button', { class: 'hbtn', style: 'background:var(--sand);border-color:var(--sand);color:var(--maroon);width:38px;height:38px', 'aria-label': t('Total budget'), onclick: editTotal, html: ICON.edit })),
    h('div', { class: 'stackbar' }, h('i', { style: `width:${paidPct}%;background:var(--maroon)` }), h('i', { style: `width:${Math.max(0, used - paidPct)}%;background:var(--gold)` })),
    h('div', { class: 'trio' }, h('div', { class: 't-paid' }, h('small', null, '● ' + t('Paid')), h('b', null, money(sum.paid))), h('div', { class: 't-due' }, h('small', null, '● ' + t('Still to pay')), h('b', null, money(sum.still_to_pay))),
      h('div', { class: 't-free' }, h('small', null, t('Free to spend')), h('b', { class: sum.free_to_spend < 0 ? 'red' : '' }, money(sum.free_to_spend)))));

  const body = h('div');
  const draw = () => {
    clear(body);
    if (tab === 'pay') {
      const shown = pays.filter((p) => (!evF || (evF === '_none' ? !p.event_id : p.event_id === evF)) && (!whoF || p.paid_by === whoF));
      const total = shown.reduce((a, p) => a + Number(p.amount), 0);
      body.append(
        h('div', { class: 'eyebrow' }, t('Showing payments for')),
        h('select', { class: 'inp', onchange: (e) => { evF = e.target.value; draw(); } }, h('option', { value: '' }, t('All events')), h('option', { value: '_none', selected: evF === '_none' }, t('Whole wedding')), ...S.events.map((e) => h('option', { value: e.id, selected: evF === e.id }, e.type))),
        h('div', { class: 'eyebrow' }, t('Paid by')),
        h('div', { class: 'chips' }, h('button', { class: 'chip' + (!whoF ? ' on' : ''), onclick: () => { whoF = ''; draw(); } }, t('Everyone')), ...S.members.map((m) => h('button', { class: 'chip' + (whoF === m.id ? ' on' : ''), onclick: () => { whoF = m.id; draw(); } }, m.name))),
        h('div', { style: 'font-weight:800;margin:16px 2px 10px' }, `${shown.length} ${shown.length === 1 ? t('payment') : t('payments')} · ${money(total)}`));
      if (!shown.length) { body.append(h('div', { class: 'empty' }, t('No payments yet.'))); return; }
      const months = [...new Set(shown.map((p) => p.paid_on.slice(0, 7)))];
      months.forEach((mo) => {
        const rows = shown.filter((p) => p.paid_on.startsWith(mo));
        body.append(h('div', { class: 'card' },
          h('div', { class: 'month' }, h('h3', null, new Date(mo + '-01T00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })), h('b', null, money(rows.reduce((a, p) => a + Number(p.amount), 0)))),
          ...rows.map((p) => h('div', { class: 'payrow', onclick: () => (location.hash = '#/budget/' + p.id) },
            h('span', { class: 'dot', html: iconFor(p.category) }),
            h('div', { class: 'grow' }, h('b', { class: 't' }, p.title), h('div', { class: 'mute' }, [fmtShort(p.paid_on), S.events.find((e) => e.id === p.event_id)?.type, name(p.paid_by), t({ cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank transfer' }[p.method])].filter(Boolean).join(' · ')),
              p.origin === 'booking' ? h('span', { class: 'pill rose', style: 'margin-top:4px;display:inline-block' }, t('From') + ' ' + t(p.category)) : null),
            h('span', { class: 'amt' }, money(p.amount)), h('span', { class: 'mute', html: ICON.chev })))));
      });
    }
    if (tab === 'due') body.append(...(due.length ? due.map((b) => h('div', { class: 'card row between' },
      h('div', { class: 'grow' }, h('b', null, b.title), h('div', { class: 'mute' }, `${t(b.category)} · ${t('Paid')} ${money(b.paid)} / ${money(b.total)}`)),
      h('div', { style: 'text-align:right' }, h('b', { class: 'red' }, money(b.total - b.paid)), h('div', null, h('button', { class: 'btn sm gold', style: 'margin-top:6px', onclick: () => payForm(null, { title: b.title, category: b.category, amount: b.total - b.paid, event_id: b.event_id || '', source_type: b.key_type, source_id: b.key_id }) }, t('Pay')))))) : [h('div', { class: 'empty' }, t('Nothing left to pay 🎉'))]));
    if (tab === 'cat') body.append(...sum.by_category.map((c) => { const tot = c.paid + c.due; return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('b', null, t(c.category)), h('span', { class: 'mute' }, `${c.count} ${t('payments')}`)),
      h('div', { class: 'stackbar', style: 'margin:10px 0' }, h('i', { style: `width:${tot ? (c.paid / tot) * 100 : 0}%;background:var(--maroon)` }), h('i', { style: `width:${tot ? (c.due / tot) * 100 : 0}%;background:var(--gold)` })),
      h('div', { class: 'row between small' }, h('span', null, t('Paid') + ' ' + money(c.paid)), h('span', { class: 'red' }, t('Still to pay') + ' ' + money(c.due)))); }));
  };
  page({ title: t('Budget'), back: '#/home', sub: t('Every rupee paid, from every list'), float: floatCard, fab: { label: t('Add payment'), onclick: () => payForm(null) } },
    h('div', { class: 'tabs' }, ...[['pay', 'Payments'], ['due', 'Still to pay'], ['cat', 'By category']].map(([k, l]) => h('button', { class: tab === k ? 'on' : '', onclick: (e) => { tab = k; document.querySelectorAll('.tabs button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); draw(); } }, t(l)))),
    body);
  draw();
}

// one payment, as in the design: what, how much, who paid, and where it came from
async function detail(id, pays, books, payForm) {
  const p = pays.find((x) => x.id === id);
  if (!p) { location.hash = '#/budget'; return; }
  const bk = p.source_id && books.find((b) => b.key_id === p.source_id);
  const full = bk ? Number(bk.paid) >= Number(bk.total) : p.total_price == null || Number(p.amount) >= Number(p.total_price);
  const who = S.members.find((m) => m.id === p.paid_by);
  let people = [];
  if (p.source_type === 'shopping' && p.source_id) {
    const ip = await must(sb.from('item_people').select('member_id').eq('item_id', p.source_id));
    people = ip.map((x) => S.members.find((m) => m.id === x.member_id)).filter(Boolean);
  }
  const receipt = p.receipt_path ? (await signed([p.receipt_path]))[p.receipt_path] : '';
  const row = (k, v) => h('div', { class: 'kvl' }, h('span', { class: 'k' }, t(k)), v);
  const ev = S.events.find((e) => e.id === p.event_id);
  page({ title: t('Payment'), sub: `${t('Budget')} · ${t(p.category)}`, back: '#/budget', float: h('div', { class: 'card big-card', style: 'margin:0;text-align:center' },
      h('div', { class: 'payrow', style: 'justify-content:center;padding:0 0 8px;cursor:default' }, h('span', { class: 'dot', style: 'width:56px;height:56px', html: iconFor(p.category) })),
      h('h2', { style: 'font-size:22px' }, p.title), h('div', { class: 'hero-amt', style: 'margin:6px 0' }, money(p.amount)),
      h('span', { class: 'pill ' + (full ? 'leaf' : '') }, full ? '✓ ' + t('Paid in full') : t('Advance paid'))) },
    h('div', { class: 'card' }, row('Date paid', h('b', null, fmtDate(p.paid_on))),
      row('Who paid', who ? h('b', { class: 'row', style: 'gap:8px' }, h('span', { class: 'avatar', style: 'width:26px;height:26px;font-size:12px;background:var(--gold)' }, who.name[0]), who.name) : h('b', null, '—')),
      row('Paid with', h('b', null, t({ cash: 'Cash', upi: 'UPI', card: 'Card', bank: 'Bank transfer' }[p.method]))),
      row('For which event', h('b', null, ev ? ev.type : t('Whole wedding'))), row('Category', h('span', { class: 'pill rose' }, t(p.category))),
      p.note ? row('Note', h('b', null, p.note)) : null),
    p.origin === 'booking' ? h('div', { class: 'card' }, h('div', { class: 'eyebrow', style: 'margin:0 0 4px' }, `${t('Comes from')} ${t(p.category)}`),
      h('div', { class: 'row between' }, h('b', null, bk?.title || p.title), bk ? h('span', { class: 'pill ' + (full ? 'leaf' : '') }, full ? t('Paid') : t('Part paid')) : null),
      people.length ? h('div', null, h('div', { class: 'mute', style: 'margin:10px 0 6px' }, t('For')), h('div', { class: 'chips' }, ...people.map((m) => h('span', { class: 'chip' }, m.name)))) : null,
      h('div', { class: 'mute', style: 'background:var(--sand);border-radius:14px;padding:12px;margin-top:12px' }, t('This price was added in ' + p.category + '. To change or delete it, edit the item there — Budget updates by itself.'))) : null,
    receipt ? h('a', { class: 'btn ghost', style: 'display:block;text-align:center;text-decoration:none;margin-bottom:12px', href: receipt, target: '_blank', rel: 'noopener' }, t('View receipt')) : null,
    p.origin !== 'booking' ? h('button', { class: 'btn', onclick: () => payForm(p) }, t('Edit payment')) : null);
}
