// Format d'échange avec Claude : des blocs « @@TYPE » contenant des champs « @clé: valeur ».
// Un format ligne à ligne reste lisible même si la réponse est coupée en route.

const ABIL = { for: 'str', dex: 'dex', con: 'con', int: 'int', sag: 'wis', cha: 'cha' };
export const BLOCKS = {
  scenario: { label: 'Scénario', keys: { nom: 'name', texte: 'text' } },
  ennemi: {
    route: 'ennemis', label: 'Ennemi',
    keys: {
      nom: 'name', type: 'type', ca: 'ac', pv: 'hp', vitesse: 'speed', fp: 'cr', ...ABIL,
      sauvegardes: 'saves', competences: 'skills', vulnerabilites: 'vuln', resistances: 'resist', immunites: 'immune',
      immunites_etats: 'condImmune', sens: 'senses', langues: 'languages', capacites: 'traits', actions: 'actions',
      actions_bonus: 'bonus', reactions: 'reactions', actions_legendaires: 'legendary', notes: 'notes',
    },
  },
  univers: { route: 'univers', label: 'Univers', keys: { nom: 'name', categorie: 'type', description: 'text', secrets: 'secret' } },
  joueur: {
    route: 'joueurs', label: 'Personnage',
    keys: { nom: 'name', joueur: 'player', classe: 'class', niveau: 'level', ...ABIL, ca: 'ac', pv: 'hp', perception_passive: 'passive', initiative: 'init', background: 'background', objectifs: 'goals', capacites: 'features', equipement: 'equipment', secrets: 'secret', notes: 'notes' },
  },
  seance: { route: 'journal', label: 'Séance', keys: { nom: 'name', date: 'date', a_preparer: 'prep', notes: 'notes', resume: 'summary' } },
};
export const LORE_TYPES = ['Lieu', 'PNJ', 'Faction', 'Objet', 'Divinité', 'Histoire', 'Autre'];

const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/[\s-]+/g, '_');
const noMarkup = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|[^\p{L}\p{N}*])\*([^*\s][^*]*)\*/gu, '$1$2').replace(/^>\s?/, '');

// Renvoie [{ kind, values }]. Les blocs sans nom et les champs inconnus sont ignorés.
export function parseClaude(text) {
  const out = [];
  let block = null;
  let key = null;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    if (/^\s*```/.test(raw)) { key = null; continue; }
    const start = raw.match(/^\s*@@\s*([\p{L}]+)/u);
    if (start) {
      const kind = plain(start[1]);
      block = Object.hasOwn(BLOCKS, kind) ? { kind, values: {} } : null;
      key = null;
      if (block) out.push(block);
      continue;
    }
    if (!block) continue;
    const field = raw.match(/^\s*@([\p{L}_ -]+?)\s*:\s*(.*)$/u);
    if (field) {
      const k = plain(field[1]);
      const { keys } = BLOCKS[block.kind];
      key = Object.hasOwn(keys, k) ? keys[k] : null;
      if (key) block.values[key] = field[2];
    } else if (key) block.values[key] += `\n${raw}`;
  }
  for (const { kind, values } of out) {
    for (const [k, v] of Object.entries(values)) {
      const clean = kind === 'scenario' && k === 'text' ? v.trim() : v.split('\n').map(noMarkup).join('\n').replace(/\n{2,}/g, '\n').trim();
      if (clean) values[k] = clean;
      else delete values[k]; // un champ laissé vide n'efface jamais une fiche existante
    }
    if (kind === 'univers' && values.type) values.type = LORE_TYPES.find((t) => plain(t) === plain(values.type)) ?? 'Autre';
    if (values.date && !/^\d{4}-\d\d-\d\d$/.test(values.date)) delete values.date;
  }
  return out.filter((b) => b.values.name && (b.kind !== 'scenario' || b.values.text));
}

// Découpe un texte Markdown en pages de lecteur : une page par titre # ou ##.
export function textToDoc(text) {
  const pages = [[]];
  const outline = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const l = raw.trim();
    if (!l || /^(?:-{3,}|\*{3,}|```.*)$/.test(l)) continue;
    const head = l.match(/^(#{1,6})\s+(.*)$/);
    if (head) {
      // Un titre suivi directement d'un sous-titre reste sur la même page.
      if (head[1].length <= 2 && pages.at(-1).some((x) => x.size === 10)) pages.push([]);
      const title = noMarkup(head[2]);
      outline.push({ title, page: pages.length, depth: Math.min(2, head[1].length - 1) });
      pages.at(-1).push({ s: title, size: 16, gap: true });
    } else pages.at(-1).push({ s: noMarkup(l.replace(/^[-*]\s+/, '• ')), size: 10, gap: true });
  }
  return { pages, outline };
}

const example = (kind) => `@@${kind.toUpperCase()}\n${Object.keys(BLOCKS[kind].keys).map((k) => `@${k}:`).join('\n')}`;
export const PROMPT = `Prépare ce que nous avons écrit dans cette conversation pour mon application de maître du jeu (D&D 5e, 2014).

Réponds avec un seul bloc de code, sans rien d'autre, en suivant exactement ce format. Crée autant de blocs @@ que nécessaire, dans n'importe quel ordre, et seulement pour les éléments présents dans notre discussion.

${Object.keys(BLOCKS).map(example).join('\n\n')}

Règles :
- @nom est obligatoire. Supprime les lignes dont tu n'as pas l'information, n'invente rien.
- Une valeur peut continuer sur plusieurs lignes, jusqu'au prochain champ.
- SCENARIO : le texte complet, sans le résumer. Commence chaque scène par un titre « ## ». N'utilise pas de bloc de code à l'intérieur.
- ENNEMI : ca « 15 (armure de cuir) », pv « 7 (2d6) », fp « 1/4 » ; for, dex, con, int, sag, cha : le score seul, par exemple 14. Une capacité ou action par ligne : « Cimeterre. Attaque au corps à corps… ».
- UNIVERS : categorie est l'une de ces valeurs : ${LORE_TYPES.join(', ')}.
- JOUEUR : niveau, for, dex, con, int, sag, cha, ca, pv, perception_passive et initiative sont des nombres seuls.
- SEANCE : date au format AAAA-MM-JJ.
- Garde toujours le même nom pour le même élément : mon application met alors sa fiche à jour.
- Si tout ne tient pas dans une réponse, arrête-toi à la fin d'un bloc @@ et continue quand je te le demande.`;
