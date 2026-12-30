import { S, get, put, sorted } from './db.js';
import { h, empty, icon, sheet, closeSheet, toast, go } from './ui.js';
import { newCombat, addCombatants, step, removeCombatant, damage, heal, sortCombat, isOut, CONDITIONS } from './combat.js';
import { mod } from './statblock.js';
import { initiative } from './character.js';
import { monsterSheet } from './fiches.js';

let c = newCombat();
let openId = null;
let redraw = () => {};

export async function loadCombat() { c = (await get('kv', 'combat')) ?? newCombat(); }
const store = () => put('kv', 'combat', c).catch((e) => toast(`Enregistrement impossible : ${e.message}`, 8000));
function commit() {
  store();
  redraw();
}
// Le tri attend la fin de la saisie : redessiner tout de suite ferait perdre l'appui
// en cours sur un bouton, ou le clavier quand on passe au joueur suivant.
let initChanged = false;
function settleInit() {
  if (!initChanged || document.activeElement?.classList.contains('init')) return;
  initChanged = false;
  sortCombat(c);
  commit();
}
const d20 = (bonus) => () => 1 + Math.floor(Math.random() * 20) + bonus;
const num = (v) => { const n = parseInt(v, 10); return Number.isNaN(n) ? null : n; };

function addMonster(m, n) {
  const dex = m.dex ? mod(m.dex) : 0;
  const hp = num(m.hp);
  addCombatants(c, { name: m.name || 'Sans nom', kind: 'ennemi', ref: m.id, dex, hp, max: hp, ac: num(m.ac) ?? '' }, n, d20(dex));
  commit();
}

function addPlayers() {
  const missing = sorted('players').filter((p) => !c.list.some((x) => x.ref === p.id));
  for (const p of missing) {
    const hp = num(p.hp);
    addCombatants(c, { name: p.name || 'Sans nom', kind: 'pj', ref: p.id, dex: initiative(p) ?? 0, hp: num(p.hpNow) ?? hp, max: hp, ac: p.ac ?? '' });
  }
  commit();
}

function counter(onAdd) {
  let n = 1;
  const out = h('output', null, '1');
  const change = (d) => { n = Math.min(20, Math.max(1, n + d)); out.textContent = n; };
  return h('span', { class: 'counter' },
    h('button', { 'aria-label': 'Moins', onclick: () => change(-1) }, '−'), out,
    h('button', { 'aria-label': 'Plus', onclick: () => change(1) }, '+'),
    h('button', { class: 'primary', onclick: () => onAdd(n) }, 'Ajouter'));
}

export function enlist(m) {
  sheet(`Ajouter : ${m.name}`, h('p', { class: 'hint' }, 'L’initiative est lancée automatiquement pour chacun.'),
    counter((n) => { addMonster(m, n); closeSheet(); go('#/combat'); }));
}

function addSheet() {
  const name = h('input', { type: 'text', placeholder: 'Nom', 'aria-label': 'Nom' });
  const hp = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'PV', 'aria-label': 'PV' });
  const ac = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'CA', 'aria-label': 'CA' });
  const players = S.players.size > 0 && h('button', { class: 'primary', onclick: () => { addPlayers(); closeSheet(); } }, 'Ajouter tout le groupe');
  sheet('Ajouter au combat', players,
    sorted('monsters').map((m) => h('div', { class: 'row' }, h('span', { class: 'row-main' }, h('b', null, m.name || 'Sans nom')),
      counter((n) => { addMonster(m, n); toast(`${n} × ${m.name} ajouté`); }))),
    h('h3', null, 'Sans fiche'), h('div', { class: 'inline' }, name, hp, ac),
    h('div', { class: 'actions' }, counter((n) => {
      if (!name.value.trim()) { name.focus(); return; }
      const pv = num(hp.value);
      addCombatants(c, { name: name.value.trim(), kind: 'ennemi', hp: pv, max: pv, ac: num(ac.value) ?? '' }, n, d20(0));
      commit();
      closeSheet();
    })));
}

function details(x) {
  const amount = h('input', { type: 'text', inputmode: 'numeric', placeholder: '0', 'aria-label': 'Montant', class: 'amount' });
  const apply = (fn) => () => {
    const n = num(amount.value);
    if (n === null || n < 0) { amount.focus(); return; }
    fn(n);
    commit();
  };
  const ref = x.kind === 'pj' ? S.players.get(x.ref) : S.monsters.get(x.ref);
  return h('div', { class: 'details' },
    x.hp !== null
      ? h('div', { class: 'inline' }, amount,
        h('button', { class: 'hurt', onclick: apply((n) => { const dc = damage(x, n); if (dc) toast(`${x.name} : concentration, Constitution DD ${dc}`, 6000); }) }, 'Dégâts'),
        h('button', { class: 'heal', onclick: apply((n) => heal(x, n)) }, 'Soins'),
        h('button', { onclick: apply((n) => { x.temp = Math.max(x.temp, n); }) }, 'PV temp.'))
      : h('div', { class: 'inline' }, amount, h('button', { onclick: apply((n) => { x.hp = n; x.max = n; }) }, 'Définir les PV')),
    h('div', { class: 'chips' }, CONDITIONS.map((s) => h('button', {
      class: 'chip', 'aria-pressed': String(x.conds.includes(s)),
      onclick: () => { x.conds = x.conds.includes(s) ? x.conds.filter((y) => y !== s) : [...x.conds, s]; commit(); },
    }, s))),
    h('div', { class: 'actions' },
      ref && (x.kind === 'pj' ? h('a', { class: 'button', href: `#/joueurs/${x.ref}` }, 'Fiche') : h('button', { onclick: () => monsterSheet(ref) }, 'Fiche')),
      h('button', { class: 'danger', onclick: () => { removeCombatant(c, x.id); commit(); } }, 'Retirer')));
}

function fighter(x) {
  const open = openId === x.id;
  const init = h('input', {
    class: 'init', type: 'text', inputmode: 'numeric', value: x.init ?? '', placeholder: '?', 'aria-label': `Initiative de ${x.name}`,
    onfocus: (e) => e.target.select(),
    oninput: (e) => { x.init = num(e.target.value); initChanged = true; store(); },
    onblur: () => setTimeout(settleInit, 250),
  });
  const pct = x.max ? Math.min(100, (100 * x.hp) / x.max) : 0;
  return h('li', { class: `fighter ${x.kind}${c.active === x.id ? ' active' : ''}${isOut(x) ? ' out' : ''}`, 'aria-current': c.active === x.id ? 'true' : null },
    h('div', { class: 'line' }, init,
      h('button', { class: 'who', 'aria-expanded': String(open), onclick: () => { openId = open ? null : x.id; redraw(); } },
        h('b', null, x.name),
        h('span', { class: 'nums' }, x.ac !== '' && `CA ${x.ac}`,
          x.hp !== null && h('strong', null, `${x.hp}${x.temp ? `+${x.temp}` : ''}/${x.max}`)),
        x.max > 0 && h('span', { class: 'bar' }, h('i', { class: pct <= 50 ? 'low' : null, style: `width:${pct}%` })),
        x.conds.length > 0 && h('small', null, x.conds.join(', ')))),
    open && details(x));
}

export function combatView(rerender) {
  redraw = () => { if (location.hash === '#/combat') rerender(); };
  const missing = c.list.filter((x) => x.init === null).length;
  return {
    title: c.round ? `Combat · Round ${c.round}` : 'Combat',
    body: [
      h('div', { class: 'actions' }, h('button', { class: c.list.length ? null : 'primary', onclick: addSheet }, icon('plus'), 'Ajouter'),
        c.list.length > 0 && h('button', { onclick: () => { if (confirm('Terminer ce combat et vider la liste ?')) { c = newCombat(); openId = null; commit(); } } }, 'Terminer')),
      missing > 0 && h('p', { class: 'hint' }, 'Touche le « ? » pour saisir l’initiative annoncée par chaque joueur.'),
      c.list.length ? h('ol', { class: 'fighters' }, c.list.map(fighter)) : empty(h('p', null, 'Ajoute le groupe et des ennemis : l’ordre d’initiative se fait tout seul.')),
    ],
    bar: c.list.length > 0 && h('div', { class: 'bar-bottom' },
      c.round > 0 && h('button', { onclick: () => { step(c, -1); commit(); } }, 'Précédent'),
      h('button', { class: 'primary grow', onclick: () => { sortCombat(c); step(c); commit(); } }, c.round ? 'Tour suivant' : 'Commencer le combat')),
  };
}
