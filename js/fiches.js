// Ennemis, univers, joueurs et journal : listes, fiches et formulaires.
import { S, save, remove, sorted } from './db.js';
import { h, row, empty, icon, iconButton, sheet, closeSheet, go, toast, linkTerms, rich, paragraphs } from './ui.js';
import { ABILITIES, mod, signed, parseStatblocks } from './statblock.js';
import { fold } from './text.js';
import { LORE_TYPES } from './claude.js';
import { ABIL_LABELS, characterView } from './character.js';
import { GM_KEYS } from './model.js';
import { session, isPlayer } from './cloud.js';
import { enlist } from './combat-view.js';

const today = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const frDate = (s) => (s ? new Date(`${s}T12:00`).toLocaleDateString('fr', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

// Champ : [clé, libellé, type]. Types : text (défaut), number, area, date ou une liste de choix.
export const KINDS = {
  ennemis: {
    store: 'monsters', title: 'Ennemis', one: 'Ennemi', add: 'Nouvel ennemi',
    hint: 'Colle une fiche depuis ton PDF, ou ouvre une page du scénario et touche « Extraire ».',
    sub: (m) => [m.cr && `FP ${m.cr.split(' (')[0]}`, m.ac && `CA ${parseInt(m.ac, 10) || m.ac}`, m.hp && `PV ${parseInt(m.hp, 10) || m.hp}`].filter(Boolean).join(' · '),
    fields: [
      ['name', 'Nom'], ['type', 'Type, taille, alignement'],
      ['ac', 'Classe d’armure'], ['hp', 'Points de vie'], ['speed', 'Vitesse'], ['cr', 'Facteur de puissance'],
      ...ABILITIES.map((a) => [a, ABIL_LABELS[a], 'number']),
      ['saves', 'Jets de sauvegarde'], ['skills', 'Compétences'], ['vuln', 'Vulnérabilités'],
      ['resist', 'Résistances'], ['immune', 'Immunités (dégâts)'], ['condImmune', 'Immunités (états)'],
      ['senses', 'Sens'], ['languages', 'Langues'],
      ['traits', 'Capacités', 'area'], ['actions', 'Actions', 'area'], ['bonus', 'Actions bonus', 'area'],
      ['reactions', 'Réactions', 'area'], ['legendary', 'Actions légendaires', 'area'],
      ['notes', 'Notes du MJ (tactique, butin…)', 'area'],
    ],
    view: monsterView,
  },
  univers: {
    store: 'lore', title: 'Univers', one: 'Univers', add: 'Nouvelle entrée',
    hint: 'Lieux, PNJ, factions, objets… Leurs noms deviennent des liens dans le scénario et les notes.',
    sub: (l) => [l.type, l.public && 'révélé'].filter(Boolean).join(' · '),
    share: 'Les joueurs voient le nom, la catégorie et la description, jamais les secrets.',
    fields: [['name', 'Nom'], ['type', 'Catégorie', LORE_TYPES], ['text', 'Description', 'area'], ['secret', 'Secrets (MJ)', 'area']],
    init: () => ({ type: 'Lieu' }),
    view: (l, t) => [h('p', { class: 'sub' }, l.type), paragraphs(l.text, t), section('Secrets', paragraphs(l.secret, t))],
  },
  joueurs: {
    store: 'players', title: 'Joueurs', one: 'Personnage', add: 'Nouveau personnage',
    hint: 'Un personnage par joueur : background, secrets, et les chiffres utiles en combat.',
    sub: (p) => [p.player, p.class].filter(Boolean).join(' · '),
    fields: [
      ['name', 'Nom du personnage'], ['player', 'Joueur ou joueuse'], ['class', 'Race et classe'], ['level', 'Niveau', 'number'],
      ['ac', 'Classe d’armure', 'number'], ['hp', 'PV maximum', 'number'], ['speed', 'Vitesse'],
      ...ABILITIES.map((a) => [a, ABIL_LABELS[a], 'number']),
      ['init', 'Initiative (si différente de DEX)', 'number'], ['passive', 'Perception passive (si différente)', 'number'],
      ['spellAbility', 'Caractéristique d’incantation', ['', 'INT', 'SAG', 'CHA']],
      ['features', 'Capacités de classe et de race', 'area'], ['equipment', 'Équipement', 'area'],
      ['background', 'Background', 'area'], ['goals', 'Objectifs et liens', 'area'],
      ['journal', 'Notes du joueur', 'area'], ['secret', 'Secrets (MJ)', 'area'], ['notes', 'Notes du MJ', 'area'],
    ],
    view: characterView,
  },
  journal: {
    store: 'sessions', title: 'Journal', one: 'Séance', add: 'Nouvelle séance',
    hint: 'Une page par séance : ce que tu prépares, tes notes en jeu et le résumé.',
    list: () => [...S.sessions.values()].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || (b.name ?? '').localeCompare(a.name ?? '', 'fr', { numeric: true })),
    sub: (s) => [frDate(s.date), s.public && 'résumé publié'].filter(Boolean).join(' · '),
    share: 'Les joueurs voient le titre, la date et le résumé, jamais la préparation ni les notes.',
    fields: [['name', 'Titre'], ['date', 'Date', 'date'], ['prep', 'À préparer', 'area'], ['notes', 'Notes en jeu', 'area'], ['summary', 'Résumé', 'area']],
    init: () => ({ name: `Séance ${S.sessions.size + 1}`, date: today() }),
    view: (s, t) => [
      h('p', { class: 'sub' }, frDate(s.date)),
      section('Résumé', paragraphs(s.summary, t)), section('À préparer', paragraphs(s.prep, t)), section('Notes en jeu', paragraphs(s.notes, t)),
    ],
    extra: quickNote,
  },
};

const section = (title, body, cls) => (body.length ? h('section', { class: cls }, h('h2', null, title), body) : null);
const stats = (pairs) => h('dl', { class: 'stats' }, pairs.filter(([, v]) => v !== undefined && v !== '' && v !== null)
  .map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, String(v)))));

function monsterView(m, t) {
  const line = (k, label) => m[k] && h('p', null, h('b', null, `${label} `), m[k]);
  return [
    m.type && h('p', { class: 'sub' }, m.type),
    stats([['CA', m.ac], ['PV', m.hp], ['Vitesse', m.speed], ['FP', m.cr]]),
    ABILITIES.some((a) => m[a]) && h('dl', { class: 'abilities' }, ABILITIES.map((a) =>
      h('div', null, h('dt', null, ABIL_LABELS[a]), h('dd', null, h('b', null, m[a] ? signed(mod(m[a])) : '–'), h('small', null, m[a] ?? ''))))),
    h('div', { class: 'props' }, line('saves', 'Sauvegardes'), line('skills', 'Compétences'), line('vuln', 'Vulnérabilités'),
      line('resist', 'Résistances'), line('immune', 'Immunités'), line('condImmune', 'États (immunité)'),
      line('senses', 'Sens'), line('languages', 'Langues')),
    section('Notes du MJ', paragraphs(m.notes, t)),
    section('Capacités', paragraphs(m.traits, t, true)), section('Actions', paragraphs(m.actions, t, true)),
    section('Actions bonus', paragraphs(m.bonus, t, true)), section('Réactions', paragraphs(m.reactions, t, true)),
    section('Actions légendaires', paragraphs(m.legendary, t, true)),
  ];
}

// Ajout d'une note horodatée sans quitter la lecture de la séance.
function quickNote(s, rerender) {
  const input = h('textarea', { rows: 2, 'aria-label': 'Note rapide', placeholder: 'Que vient-il de se passer ?' });
  return h('div', { class: 'quick' }, input, h('button', {
    class: 'primary',
    onclick: async () => {
      const text = input.value.trim().replace(/\n+/g, ' ');
      if (!text) return;
      const time = new Date().toLocaleTimeString('fr', { hour: '2-digit', minute: '2-digit' });
      s.notes = `${s.notes ? `${s.notes}\n` : ''}${time} – ${text}`;
      await save('sessions', s);
      rerender();
    },
  }, 'Noter'));
}

export const monsterSheet = (m) => sheet(m.name, h('div', { class: 'fiche' }, monsterView(m, [])));

// Ce que voit un joueur : ses propres personnages en écriture, le reste en lecture.
const canEdit = (route) => !isPlayer() || route === 'joueurs';

export function listView(route) {
  const k = KINDS[route];
  const all = k.list?.() ?? sorted(k.store);
  const box = h('div', { class: 'list' });
  let type = '';
  const input = h('input', { type: 'search', placeholder: 'Filtrer', 'aria-label': 'Filtrer', oninput: draw });
  function draw() {
    const q = fold(input.value.trim());
    box.replaceChildren(...all
      .filter((r) => (!type || r.type === type) && fold(`${r.name} ${k.sub(r) ?? ''}`).includes(q))
      .map((r) => row(`#/${route}/${r.id}`, r.name, k.sub(r))));
  }
  draw();
  const types = route === 'univers' ? LORE_TYPES.filter((t) => all.some((r) => r.type === t)) : [];
  const chips = types.length > 1 && h('div', { class: 'chips' }, types.map((t) => h('button', {
    class: 'chip', 'aria-pressed': 'false',
    onclick: (e) => {
      const on = type !== t;
      type = on ? t : '';
      for (const b of chips.children) b.setAttribute('aria-pressed', String(on && b === e.currentTarget));
      draw();
    },
  }, t)));
  return {
    title: k.title,
    body: [
      !isPlayer() && h('div', { class: 'actions' },
        h('a', { class: 'button primary', href: `#/${route}/nouveau` }, icon('plus'), k.add),
        route === 'ennemis' && h('button', { onclick: () => pasteSheet('') }, 'Coller une fiche')),
      all.length > 7 && input, chips, box, !all.length && empty(h('p', null, isPlayer() ? (route === 'joueurs' ? 'Ton MJ n’a pas encore lié de personnage à ton accès.' : 'Ton MJ n’a encore rien partagé ici.') : k.hint)),
    ],
  };
}

function shareBox(k, r, rerender) {
  return h('section', { class: 'share' }, h('p', { class: 'hint' }, r.public ? k.share : `Caché aux joueurs. Si tu l’affiches : ${k.share[0].toLowerCase()}${k.share.slice(1)}`),
    h('button', { onclick: async () => { r.public = !r.public; await save(k.store, r); rerender(); } }, icon('eye'), r.public ? 'Cacher aux joueurs' : 'Montrer aux joueurs'));
}

export function detailView(route, id, rerender) {
  const k = KINDS[route];
  const r = S[k.store].get(id);
  if (!r) return null;
  return {
    title: k.one, back: isPlayer() && route === 'joueurs' && S.players.size === 1 ? null : `#/${route}`,
    tools: canEdit(route) && [iconButton('edit', 'Modifier', () => go(`#/${route}/${id}/modifier`))],
    body: [
      h('article', { class: 'fiche' }, h('h1', null, r.name || 'Sans nom'), k.view(r, linkTerms(id), rerender)),
      k.share && session.role === 'mj' && shareBox(k, r, rerender),
      !isPlayer() && k.extra?.(r, rerender),
      route === 'ennemis' && h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => enlist(r) }, icon('combat'), 'Ajouter au combat')),
    ],
  };
}

let draft = {}; // valeurs de départ d'une fiche créée depuis le scénario
export function createWith(route, values) {
  draft = values;
  closeSheet();
  if (location.hash === `#/${route}/nouveau`) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else go(`#/${route}/nouveau`);
}

// Chaque frappe est enregistrée : quitter l'écran ne perd rien.
export function editView(route, id) {
  const k = KINDS[route];
  if (!canEdit(route) || (isPlayer() && id === 'nouveau')) return null;
  const isNew = id === 'nouveau';
  const prefilled = isNew && Object.keys(draft).length > 0;
  const r = isNew ? { id: crypto.randomUUID(), ...k.init?.(), ...draft } : S[k.store].get(id);
  if (!r) return null;
  draft = {};
  let queue = Promise.resolve();
  const persist = () => {
    queue = queue.then(() => save(k.store, r)).catch((e) => toast(`Enregistrement impossible : ${e.message}`, 8000));
    // La nouvelle fiche existe : recharger la page doit la rouvrir, pas en créer une autre.
    if (isNew) history.replaceState(null, '', `#/${route}/${r.id}/modifier`);
  };
  const field = ([key, label, type]) => {
    const props = { value: r[key] ?? '', oninput: (e) => { r[key] = e.target.value; persist(); } };
    const input = Array.isArray(type) ? h('select', { oninput: props.oninput }, type.map((o) => h('option', { selected: o === (r[key] ?? '') }, o)))
      : type === 'area' ? h('textarea', { rows: 4, ...props })
        : h('input', { type: type === 'date' ? 'date' : 'text', inputmode: type === 'number' && key !== 'init' ? 'numeric' : null, autocomplete: 'off', ...props });
    return h('label', { class: type === 'area' || key === 'name' || key === 'type' || key === 'class' ? 'wide' : ABILITIES.includes(key) ? 'third' : null }, h('span', null, label), input);
  };
  if (prefilled) persist();
  const finish = () => {
    if (S[k.store].has(r.id)) location.replace(`#/${route}/${r.id}`);
    else go(`#/${route}`);
  };
  return {
    title: isNew ? k.add : `Modifier`, back: isNew ? `#/${route}` : `#/${route}/${id}`,
    tools: [h('button', { class: 'primary', onclick: finish }, 'Terminé')],
    body: [
      h('div', { class: 'form' }, k.fields.filter(([key]) => !isPlayer() || !GM_KEYS.includes(key)).map(field)),
      h('p', { class: 'hint' }, 'Enregistré automatiquement.'),
      !isNew && !isPlayer() && h('button', {
        class: 'danger',
        onclick: async () => {
          if (!confirm(`Supprimer « ${r.name || 'Sans nom'} » ?`)) return;
          await queue;
          await remove(k.store, r.id);
          location.replace(`#/${route}`);
        },
      }, 'Supprimer'),
    ],
  };
}

export function pasteSheet(text) {
  const area = h('textarea', { rows: 10, value: text, placeholder: 'Gobelin\nHumanoïde de taille P, neutre mauvais\nClasse d’armure 15\nPoints de vie 7 (2d6)…', 'aria-label': 'Texte de la fiche' });
  const out = h('div', { class: 'list' });
  const analyse = (auto) => {
    const found = parseStatblocks(area.value);
    out.replaceChildren();
    if (!found.length) {
      if (!auto) out.append(h('p', { class: 'hint' }, 'Aucune fiche reconnue. Il faut au moins une ligne « Classe d’armure » suivie de « Points de vie ».'));
      return;
    }
    if (found.length === 1 && !auto) { createWith('ennemis', found[0]); return; }
    out.append(h('p', null, found.length > 1 ? `${found.length} fiches trouvées :` : 'Fiche trouvée :'), ...found.map((m) =>
      h('div', { class: 'row' }, h('span', { class: 'row-main' }, h('b', null, m.name), h('small', null, KINDS.ennemis.sub(m))),
        h('button', {
          onclick: async (e) => {
            const b = e.currentTarget;
            b.disabled = true;
            await save('monsters', { id: crypto.randomUUID(), ...m });
            b.textContent = 'Ajouté';
          },
        }, 'Ajouter'))));
  };
  sheet('Coller une fiche', h('p', { class: 'hint' }, 'Colle le bloc de statistiques, en français ou en anglais.'), area,
    h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => analyse(false) }, 'Analyser')), out);
  if (text) analyse(true);
}
