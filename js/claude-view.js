import { S, save } from './db.js';
import { h, toast, go } from './ui.js';
import { fold } from './text.js';
import { BLOCKS, PROMPT, parseClaude } from './claude.js';
import { KINDS } from './fiches.js';
import { saveTextDoc } from './scenario.js';

const same = (a, b) => fold((a ?? '').trim()) === fold(b.trim());
const existing = ({ kind, values }) => (kind === 'scenario'
  ? [...S.docs.values()].find((d) => d.text && same(d.name, values.name))
  : [...S[KINDS[BLOCKS[kind].route].store].values()].find((r) => same(r.name, values.name)));

async function store(b) {
  if (b.kind === 'scenario') return `#/scenario/${await saveTextDoc(b.values.name, b.values.text)}`;
  const { route } = BLOCKS[b.kind];
  const k = KINDS[route];
  const old = existing(b);
  // Seuls les champs fournis par Claude changent : le reste de la fiche est conservé.
  const rec = old ? Object.assign(old, b.values, { name: old.name }) : { id: crypto.randomUUID(), ...k.init?.(), ...b.values };
  await save(k.store, rec);
  return `#/${route}/${rec.id}`;
}

export function claudeView() {
  const area = h('textarea', { rows: 6, 'aria-label': 'Réponse de Claude', placeholder: 'Colle ici la réponse de Claude', oninput: () => preview() });
  const out = h('div', { 'aria-live': 'polite' });

  const run = async (blocks) => {
    try {
      let last;
      for (const b of blocks) last = await store(b);
      toast(blocks.length > 1 ? `${blocks.length} éléments enregistrés.` : 'Enregistré.');
      area.value = '';
      preview();
      if (blocks.length === 1) go(last);
    } catch (e) { toast(`Enregistrement impossible : ${e.message}`, 8000); }
  };

  function preview() {
    const text = area.value.trim();
    out.replaceChildren();
    if (!text) return;
    const blocks = parseClaude(text);
    if (!blocks.length) {
      const name = h('input', { type: 'text', 'aria-label': 'Titre du texte', placeholder: 'Titre, par exemple « Acte 2 »' });
      out.append(h('p', null, 'Ce texte n’est pas au format de l’app. Tu peux le garder tel quel dans l’onglet Scénario :'), name,
        h('div', { class: 'actions after' }, h('button', {
          class: 'primary',
          onclick: () => {
            const title = name.value.trim();
            if (!title) { name.focus(); return; }
            const b = { kind: 'scenario', values: { name: title, text } };
            if (existing(b) && !confirm(`Remplacer le texte « ${title} » ?`)) return;
            run([b]);
          },
        }, 'Garder comme scénario')));
      return;
    }
    const boxes = blocks.map((b) => h('input', { type: 'checkbox', checked: true }));
    out.append(
      h('div', { class: 'list' }, blocks.map((b, i) => h('label', { class: 'row' }, boxes[i],
        h('span', { class: 'row-main' }, h('b', null, b.values.name), h('small', null, BLOCKS[b.kind].label)),
        h('small', null, existing(b) ? (b.kind === 'scenario' ? 'Remplace' : 'Met à jour') : 'Nouveau')))),
      h('button', {
        class: 'primary',
        onclick: () => {
          const chosen = blocks.filter((_, i) => boxes[i].checked);
          if (chosen.length) run(chosen);
        },
      }, 'Enregistrer la sélection'));
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(PROMPT);
      toast('Consigne copiée. Colle-la dans ta conversation Claude.');
    } catch {
      details.open = true;
      toast('Copie bloquée par le navigateur : sélectionne le texte ci-dessous.', 6000);
    }
  };
  const details = h('details', null, h('summary', null, 'Voir la consigne'), h('pre', null, PROMPT));

  return {
    title: 'Depuis Claude', back: '#/scenario',
    body: [
      h('section', null, h('h2', null, '1. Demander à Claude'),
        h('p', null, 'Copie cette consigne et envoie-la dans la conversation où tu prépares ton scénario.'),
        h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: copy }, 'Copier la consigne')), details),
      h('section', null, h('h2', null, '2. Coller sa réponse'),
        h('p', null, 'Copie le bloc que Claude te renvoie et colle-le ici. Tu verras ce qui sera ajouté avant d’enregistrer.'), area, out),
    ],
  };
}
