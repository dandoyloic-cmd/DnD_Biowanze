// Liste de sorts de D&D 5e (2014) : recherche et ajout à un personnage.
import { h, sheet, paragraphs } from './ui.js';
import { fold } from './text.js';

// Fiche de la liste : { n: nom, l: niveau, e: école, c: classes, t: texte } ou { …, u: adresse } sans texte libre de droits.
let loading;
export const loadSpells = () => (loading ??= fetch('data/sorts.json').then((r) => {
  if (!r.ok) throw new Error(`liste de sorts : ${r.status}`);
  return r.json();
}).catch((e) => { loading = null; throw e; }));

export const spellSub = (s) => [s.l ? `niveau ${s.l}` : 'sort mineur', s.e].filter(Boolean).join(' · ');

// Classe du personnage reconnue dans « Aasimar, clerc (domaine de la Vie) ».
const FEMININE = { magicien: 'magicienne', ensorceleur: 'ensorceleuse', druide: 'druidesse', rodeur: 'rodeuse', paladin: 'paladine' };
export const classOf = (text, classes) => classes.find((c) => new RegExp(`(?<!\\p{L})(?:${fold(c)}|${FEMININE[fold(c)] ?? fold(c)})(?!\\p{L})`, 'u').test(fold(text ?? ''))) ?? '';

export function filterSpells(all, { query = '', cls = '', level = '' }) {
  const q = fold(query.trim());
  return all.filter((s) => (!cls || s.c.includes(cls)) && (level === '' || s.l === Number(level)) && fold(s.n).includes(q));
}

export const spellLink = (u) => h('p', null, h('a', { href: u, target: '_blank', rel: 'noopener' }, 'Lire la description sur AideDD'));

// add(sort) ajoute au personnage ; has(nom) dit s'il y est déjà.
export function pickSpell(all, { charClass, has, add }) {
  const classes = [...new Set(all.flatMap((s) => s.c))].sort((a, b) => a.localeCompare(b, 'fr'));
  const mine = classOf(charClass, classes);
  const list = h('div', { class: 'spell-list' });
  const count = h('p', { class: 'hint', role: 'status' });
  const query = h('input', { type: 'search', placeholder: 'Nom du sort', 'aria-label': 'Nom du sort', oninput: draw });
  const cls = h('select', { 'aria-label': 'Classe', onchange: draw }, h('option', { value: '' }, 'Toutes les classes'), classes.map((c) => h('option', { value: c, selected: c === mine }, c)));
  const level = h('select', { 'aria-label': 'Niveau', onchange: draw }, h('option', { value: '' }, 'Tous les niveaux'),
    Array.from({ length: 10 }, (_, n) => h('option', { value: n }, n ? `Niveau ${n}` : 'Sorts mineurs')));
  function item(s) {
    const button = h('button', { class: 'primary', disabled: has(s.n), onclick: () => { add(s); button.disabled = true; button.textContent = 'Ajouté'; } }, has(s.n) ? 'Ajouté' : 'Ajouter');
    const d = h('details', { class: 'spell' }, h('summary', null, h('b', null, s.n), h('small', null, spellSub(s))));
    // Le texte n'est construit qu'à l'ouverture : la liste complète reste rapide.
    d.addEventListener('toggle', () => { if (d.open && d.children.length === 1) d.append(...(s.t ? paragraphs(s.t, []) : [spellLink(s.u)]), h('div', { class: 'actions' }, button)); });
    return d;
  }
  function draw() {
    const found = filterSpells(all, { query: query.value, cls: cls.value, level: level.value });
    count.textContent = found.length ? `${found.length} sort${found.length > 1 ? 's' : ''}` : 'Aucun sort ne correspond.';
    list.replaceChildren(...found.map(item));
  }
  draw();
  sheet('Choisir un sort', h('div', { class: 'form single' }, query, cls, level), count, list,
    h('p', { class: 'hint' }, 'Ces sorts proviennent du SRD 5.1 de Wizards of the Coast LLC, distribué sous licence ',
      h('a', { href: 'https://creativecommons.org/licenses/by/4.0/legalcode.fr', target: '_blank', rel: 'noopener' }, 'Creative Commons Attribution 4.0'), '. Mise en forme modifiée.'));
}
