import { S } from './db.js';
import { segments } from './text.js';

export const $ = (id) => document.getElementById(id);

// Crée un élément. Le texte passe toujours par des nœuds texte, jamais par du HTML.
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}

const ICONS = {
  scenario: 'M4 5c3-1 5.5-1 8 1 2.5-2 5-2 8-1v14c-3-1-5.5-1-8 1-2.5-2-5-2-8-1zM12 6v14',
  ennemis: 'M12 3c-5 0-8 3-8 7.5 0 2.5 1 4 3 5.5v4h10v-4c2-1.5 3-3 3-5.5C20 6 17 3 12 3zM8.5 11h.1M15.5 11h.1M10 20v-3M14 20v-3',
  combat: 'M5 4l11 11M19 4L8 15M4 14l6 6M20 14l-6 6M7 17l-3 3M17 17l3 3',
  univers: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  joueurs: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 4.5a3.5 3.5 0 010 6M18 14.5c2 .8 3.5 2.5 3.5 5.5',
  journal: 'M6 3h13v18H6zM6 3v18M3.5 8H7M3.5 12H7M3.5 16H7M10 8h6M10 12h6',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',
  sorts: 'M12 3l2.2 6.3L21 12l-6.8 2.7L12 21l-2.2-6.3L3 12l6.800-2.7z',
  eye: 'M2.500 12c2.500-4.500 5.700-6.500 9.500-6.500s7 2 9.500 6.500c-2.500 4.500-5.700 6.500-9.500 6.500s-7-2-9.500-6.500zM12 9.200a2.8 2.8 0 100 5.600 2.8 2.8 0 000-5.600z',
  back: 'M15 5l-7 7 7 7',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  plus: 'M12 5v14M5 12h14',
  mark: 'M7 3h10v18l-5-4-5 4z',
  list: 'M4 6h16M4 12h16M4 18h10',
  edit: 'M4 20l1-5L16 4l4 4L9 19z',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
export const iconButton = (name, label, onclick, props) =>
  h('button', { class: 'icon', 'aria-label': label, title: label, onclick, ...props }, icon(name));

let toastTimer;
export function toast(msg, ms = 3500) {
  $('toast').textContent = msg;
  $('toast').className = 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').className = ''; }, ms);
}

// Panneau glissant du bas.
export function sheet(title, ...children) {
  const d = $('sheet');
  d.replaceChildren(
    h('div', { class: 'sheet-head' }, h('h2', null, title), h('button', { onclick: closeSheet }, 'Fermer')),
    h('div', { class: 'sheet-body' }, ...children));
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
export function closeSheet() { if ($('sheet').open) $('sheet').close(); }

export const go = (hash) => { location.hash = hash; };
export const row = (href, title, sub, extra) =>
  h('a', { class: 'row', href }, h('span', { class: 'row-main' }, h('b', null, title || 'Sans nom'), sub && h('small', null, sub)), extra);
export const empty = (...c) => h('div', { class: 'empty' }, ...c);

// Les noms connus deviennent des liens vers leur fiche.
export function linkTerms(exceptId) {
  const terms = [];
  const add = (store, route, anyCase) => {
    for (const r of S[store].values()) if (r.name && r.id !== exceptId) terms.push({ text: r.name, href: `#/${route}/${r.id}`, anyCase });
  };
  add('monsters', 'ennemis', true);
  add('lore', 'univers', false);
  add('players', 'joueurs', false);
  return terms;
}
export const rich = (text, terms) => segments(text, terms).map((s) =>
  s.mark ? h('mark', null, s.text) : s.href ? h('a', { href: s.href }, s.text) : s.text);

// « Attaque multiple. Le monstre… » : le nom de la capacité passe en gras.
export const paragraphs = (text, terms, withLead) => (text ?? '').split('\n').filter((l) => l.trim()).map((l) => {
  const m = withLead && l.match(/^([^.:]{2,70}\.)(\s+.*)$/);
  return h('p', null, m ? [h('b', null, m[1]), rich(m[2], terms)] : rich(l, terms));
});
