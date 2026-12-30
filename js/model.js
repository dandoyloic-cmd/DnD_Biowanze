// Correspondance entre les fiches de l'app et les collections en ligne. Fonctions pures.

// Champs d'un personnage que le joueur ne doit jamais recevoir : ils vivent dans une autre collection.
export const GM_KEYS = ['secret', 'notes'];
const pick = (rec, keys) => Object.fromEntries(keys.filter((k) => rec[k] !== undefined).map((k) => [k, rec[k]]));
const omit = (rec, keys) => Object.fromEntries(Object.entries(rec).filter(([k]) => !keys.includes(k)));

// parts : documents qui composent une fiche (le premier est le principal).
// copy : copie publique, ou null si rien n'est montré aux joueurs.
export const MODEL = {
  monsters: { parts: [['monsters', (r) => r]] },
  lore: {
    parts: [['lore', (r) => r]],
    copy: ['public_lore', (r) => (r.public ? pick(r, ['id', 'name', 'type', 'text']) : null)],
  },
  sessions: {
    parts: [['sessions', (r) => r]],
    copy: ['public_sessions', (r) => (r.public ? pick(r, ['id', 'name', 'date', 'summary']) : null)],
  },
  players: { parts: [['characters', (r) => omit(r, GM_KEYS)], ['characters_gm', (r) => pick(r, ['id', ...GM_KEYS])]] },
  docs: { parts: [['scenario', (r) => pick(r, ['id', 'name', 'source'])]] },
};

export const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
export const clean = (rec) => JSON.parse(JSON.stringify(rec));

// Champs à envoyer pour passer de prev à next ; undefined = champ supprimé.
export function diff(prev, next) {
  const out = {};
  for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) if (!same(prev[k], next[k])) out[k] = next[k];
  return out;
}

// Reporte dans rec les changements venus d'ailleurs, sans écraser ce qui est en cours de saisie ici.
export function mergeInto(rec, before, remote) {
  let changed = false;
  for (const k of new Set([...Object.keys(before), ...Object.keys(remote)])) {
    if (same(rec[k], remote[k]) || !same(rec[k], before[k])) continue;
    if (remote[k] === undefined) delete rec[k];
    else rec[k] = remote[k];
    changed = true;
  }
  return changed;
}

// Anciens textes enregistrés page par page : on retrouve le Markdown d'origine.
export const pagesToSource = (pages) => pages.map((p) => p.map((l) => (l.size > 10 ? `## ${l.s}` : l.s)).join('\n\n')).join('\n\n');
