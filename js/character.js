// Fiche de personnage 5e : calculs, compétences, points de vie et sorts.
import { S, save } from './db.js';
import { h, icon, sheet, closeSheet, toast, paragraphs, empty } from './ui.js';
import { ABILITIES, mod, signed } from './statblock.js';
import { loadSpells, pickSpell, spellLink } from './spells.js';

export const ABIL_LABELS = { str: 'FOR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'SAG', cha: 'CHA' };
export const SKILLS = [
  ['acrobaties', 'Acrobaties', 'dex'], ['arcanes', 'Arcanes', 'int'], ['athletisme', 'Athlétisme', 'str'], ['discretion', 'Discrétion', 'dex'],
  ['dressage', 'Dressage', 'wis'], ['escamotage', 'Escamotage', 'dex'], ['histoire', 'Histoire', 'int'], ['intimidation', 'Intimidation', 'cha'],
  ['intuition', 'Intuition', 'wis'], ['investigation', 'Investigation', 'int'], ['medecine', 'Médecine', 'wis'], ['nature', 'Nature', 'int'],
  ['perception', 'Perception', 'wis'], ['persuasion', 'Persuasion', 'cha'], ['religion', 'Religion', 'int'], ['representation', 'Représentation', 'cha'],
  ['survie', 'Survie', 'wis'], ['tromperie', 'Tromperie', 'cha'],
];

const int = (v) => { const n = parseInt(v, 10); return Number.isNaN(n) ? null : n; };
const abil = (p, a) => (int(p[a]) === null ? 0 : mod(int(p[a])));
export const levelOf = (p) => Math.min(20, Math.max(1, int(p.level) ?? int(String(p.class ?? '').match(/(\d+)\s*$/)?.[1]) ?? 1));
export const proficiency = (p) => 2 + Math.floor((levelOf(p) - 1) / 4);
export const skillBonus = (p, key) => abil(p, SKILLS.find(([k]) => k === key)[2]) + proficiency(p) * (p.skills?.[key] ?? 0);
export const saveBonus = (p, a) => abil(p, a) + (p.saves?.[a] ? proficiency(p) : 0);
export const passive = (p) => int(p.passive) ?? (int(p.wis) === null ? null : 10 + skillBonus(p, 'perception'));
export const initiative = (p) => int(p.init) ?? (int(p.dex) === null ? null : abil(p, 'dex'));

const stat = (k, v) => v !== null && v !== undefined && v !== '' && h('div', null, h('dt', null, k), h('dd', null, String(v)));

function hitPoints(p, update) {
  const max = int(p.hp);
  if (max === null) return null;
  const now = int(p.hpNow) ?? max;
  const temp = int(p.hpTemp) ?? 0;
  const amount = h('input', { type: 'text', inputmode: 'numeric', placeholder: '0', 'aria-label': 'Montant', class: 'amount' });
  const apply = (fn) => () => { const n = int(amount.value); if (n === null || n < 0) amount.focus(); else { fn(n); update(); } };
  const pct = max > 0 ? Math.min(100, (100 * now) / max) : 0;
  return h('section', { class: 'hp' },
    h('div', { class: 'hp-line' }, h('span', null, 'Points de vie'), h('strong', null, `${now}${temp ? ` +${temp}` : ''} / ${max}`)),
    h('span', { class: 'bar' }, h('i', { class: pct <= 50 ? 'low' : null, style: `width:${pct}%` })),
    h('div', { class: 'inline' }, amount,
      h('button', { class: 'hurt', onclick: apply((n) => { const a = Math.min(temp, n); p.hpTemp = temp - a; p.hpNow = Math.max(0, now - (n - a)); }) }, 'Dégâts'),
      h('button', { class: 'heal', onclick: apply((n) => { p.hpNow = Math.min(max, now + n); }) }, 'Soins'),
      h('button', { onclick: apply((n) => { p.hpTemp = Math.max(temp, n); }) }, 'PV temp.')));
}

// Toucher une ligne change la maîtrise, seulement quand « Modifier les maîtrises » est ouvert.
let editingProf = false;
function proficiencies(p, update) {
  const line = (label, bonus, level, onclick) => h(editingProf ? 'button' : 'div', { class: `skill p${level}`, onclick: editingProf && onclick },
    h('i', { 'aria-hidden': 'true' }), h('span', null, label, level > 0 && h('span', { class: 'sr' }, level === 2 ? ' (expertise)' : ' (maîtrise)')), h('b', null, signed(bonus)));
  return h('section', null,
    h('div', { class: 'head-line' }, h('h2', null, 'Compétences'), h('button', { onclick: () => { editingProf = !editingProf; update(false); } }, editingProf ? 'Terminé' : 'Maîtrises')),
    editingProf && h('p', { class: 'hint' }, 'Touche une ligne : sans maîtrise, maîtrise, expertise.'),
    h('div', { class: 'skills' }, SKILLS.map(([k, label]) => line(label, skillBonus(p, k), p.skills?.[k] ?? 0, () => {
      p.skills = { ...p.skills, [k]: ((p.skills?.[k] ?? 0) + 1) % 3 };
      update();
    }))),
    h('h3', null, 'Jets de sauvegarde'),
    h('div', { class: 'skills' }, ABILITIES.map((a) => line(ABIL_LABELS[a], saveBonus(p, a), p.saves?.[a] ? 1 : 0, () => {
      p.saves = { ...p.saves, [a]: !p.saves?.[a] };
      update();
    }))));
}

export function characterView(p, terms, rerender) {
  const update = (store = true) => { if (store) save('players', p); rerender(); };
  const section = (title, text) => text && h('section', null, h('h2', null, title), paragraphs(text, terms));
  return [
    h('p', { class: 'sub' }, [p.player, p.class, p.level && `niveau ${p.level}`].filter(Boolean).join(' · ')),
    h('dl', { class: 'stats' }, stat('CA', p.ac), stat('Initiative', initiative(p) === null ? null : signed(initiative(p))),
      stat('Vitesse', p.speed), stat('Perc. passive', passive(p)), stat('Maîtrise', signed(proficiency(p)))),
    hitPoints(p, update),
    ABILITIES.some((a) => p[a]) && h('dl', { class: 'abilities' }, ABILITIES.map((a) =>
      h('div', null, h('dt', null, ABIL_LABELS[a]), h('dd', null, h('b', null, p[a] ? signed(abil(p, a)) : '–'), h('small', null, p[a] ?? ''))))),
    h('div', { class: 'actions' }, h('a', { class: 'button', href: `#/sorts/${p.id}` }, icon('sorts'), p.spells?.length ? `Sorts (${p.spells.length})` : 'Sorts')),
    ABILITIES.some((a) => p[a]) && proficiencies(p, update),
    section('Capacités', p.features), section('Équipement', p.equipment),
    section('Background', p.background), section('Objectifs et liens', p.goals), section('Notes du joueur', p.journal),
    section('Secrets', p.secret), section('Notes du MJ', p.notes),
  ];
}

const LEVEL = (n) => (n === 0 ? 'Sorts mineurs' : `Niveau ${n}`);

function spellForm(p, spell, done) {
  const s = spell ?? { id: crypto.randomUUID(), name: '', level: 0, prepared: true, text: '' };
  const name = h('input', { type: 'text', value: s.name });
  const level = h('select', null, Array.from({ length: 10 }, (_, n) => h('option', { value: n, selected: n === s.level }, LEVEL(n))));
  const text = h('textarea', { rows: 6, value: s.text ?? '', placeholder: 'Incantation, portée, durée, effet…' });
  const store = (list) => { p.spells = list; closeSheet(); done(); };
  sheet(spell ? 'Modifier le sort' : 'Nouveau sort', h('div', { class: 'form single' },
    h('label', null, h('span', null, 'Nom'), name), h('label', null, h('span', null, 'Niveau'), level), h('label', null, h('span', null, 'Description'), text)),
  h('div', { class: 'actions after' },
    h('button', {
      class: 'primary',
      onclick: () => {
        if (!name.value.trim()) { name.focus(); return; }
        const next = { ...s, name: name.value.trim(), level: Number(level.value), text: text.value.trim() };
        store([...(p.spells ?? []).filter((x) => x.id !== s.id), next]);
      },
    }, 'Enregistrer'),
    spell && h('button', { class: 'danger', onclick: () => { if (confirm(`Supprimer « ${s.name} » ?`)) store(p.spells.filter((x) => x.id !== s.id)); } }, 'Supprimer')));
}

export function spellsView(id, rerender) {
  const p = id ? S.players.get(id) : [...S.players.values()][0];
  if (!p) return { title: 'Sorts', body: empty(h('p', null, 'Ton MJ n’a pas encore lié de personnage à ton accès.')) };
  const update = () => { save('players', p); rerender(); };
  const spells = [...(p.spells ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const slots = p.slots ?? {};
  const levels = Array.from({ length: 10 }, (_, n) => n).filter((n) => spells.some((s) => s.level === n) || slots[n]?.max);
  const setSlot = (n, values) => { p.slots = { ...slots, [n]: { max: 0, used: 0, ...slots[n], ...values } }; update(); };

  const slotRow = (n) => slots[n]?.max > 0 && h('div', { class: 'slots', role: 'group', 'aria-label': `Emplacements de niveau ${n}` },
    Array.from({ length: slots[n].max }, (_, i) => {
      const free = i < slots[n].max - slots[n].used;
      return h('button', { class: 'slot', 'aria-pressed': String(free), 'aria-label': free ? 'Utiliser un emplacement' : 'Récupérer un emplacement', onclick: () => setSlot(n, { used: slots[n].used + (free ? 1 : -1) }) }, h('i'));
    }), h('small', null, `${slots[n].max - slots[n].used} sur ${slots[n].max}`));

  const spellRow = (s) => h('details', { class: 'spell' },
    h('summary', null, h('b', null, s.name), s.level > 0 && !s.prepared && h('small', null, 'non préparé')),
    s.text ? paragraphs(s.text, []) : s.url ? spellLink(s.url) : h('p', { class: 'hint' }, 'Pas de description.'),
    h('div', { class: 'actions' },
      s.level > 0 && h('button', { onclick: () => { p.spells = p.spells.map((x) => (x.id === s.id ? { ...x, prepared: !x.prepared } : x)); update(); } }, s.prepared ? 'Ne plus préparer' : 'Préparer'),
      h('button', { onclick: () => spellForm(p, s, update) }, 'Modifier')));

  const slotSheet = () => {
    const rows = Array.from({ length: 9 }, (_, i) => i + 1).map((n) => {
      const el = h('input', { type: 'text', inputmode: 'numeric', value: slots[n]?.max || '', placeholder: '0' });
      return [n, el, h('label', { class: 'third' }, h('span', null, `Niveau ${n}`), el)];
    });
    sheet('Emplacements de sorts', h('div', { class: 'form' }, rows.map((r) => r[2])), h('div', { class: 'actions after' }, h('button', {
      class: 'primary',
      onclick: () => {
        p.slots = Object.fromEntries(rows.map(([n, el]) => [n, Math.min(9, Math.max(0, int(el.value) ?? 0))]).filter(([, max]) => max)
          .map(([n, max]) => [n, { max, used: Math.min(max, slots[n]?.used ?? 0) }]));
        closeSheet();
        update();
      },
    }, 'Enregistrer')));
  };
  const choose = async () => {
    let all;
    try { all = await loadSpells(); } catch { toast('La liste de sorts n’est pas encore sur cet appareil : réessaie avec du réseau.'); return; }
    pickSpell(all, {
      charClass: p.class,
      has: (name) => (p.spells ?? []).some((x) => x.name === name),
      add: (x) => {
        p.spells = [...(p.spells ?? []), { id: crypto.randomUUID(), name: x.n, level: x.l, prepared: true, text: x.t ?? '', ...(x.u && { url: x.u }) }];
        update();
      },
    });
  };
  const rest = () => {
    if (!confirm('Repos long : récupérer tous les PV et emplacements de sorts ?')) return;
    p.slots = Object.fromEntries(Object.entries(slots).map(([n, s]) => [n, { ...s, used: 0 }]));
    if (int(p.hp) !== null) { p.hpNow = int(p.hp); p.hpTemp = 0; }
    update();
    toast('Repos long terminé.');
  };
  const cast = p.spellAbility && Object.keys(ABIL_LABELS).find((a) => ABIL_LABELS[a] === p.spellAbility);
  return {
    title: `Sorts de ${p.name || 'Sans nom'}`, back: id ? `#/joueurs/${p.id}` : null,
    body: [
      cast && h('dl', { class: 'stats' }, stat('DD de sauvegarde', 8 + proficiency(p) + abil(p, cast)), stat('Attaque de sort', signed(proficiency(p) + abil(p, cast)))),
      h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: choose }, icon('plus'), 'Sort'),
        h('button', { onclick: () => spellForm(p, null, update) }, 'Sort perso'),
        h('button', { onclick: slotSheet }, 'Emplacements'), h('button', { onclick: rest }, 'Repos long')),
      levels.map((n) => h('section', null, h('div', { class: 'head-line' }, h('h2', null, LEVEL(n)), n > 0 && slotRow(n)), spells.filter((s) => s.level === n).map(spellRow))),
      !levels.length && empty(h('p', null, 'Ajoute les sorts connus et le nombre d’emplacements par niveau.')),
    ],
  };
}
