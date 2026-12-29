// Règles du suivi de combat, sans affichage.

export const CONDITIONS = ['À terre', 'Agrippé', 'Assourdi', 'Aveuglé', 'Charmé', 'Concentration', 'Effrayé',
  'Empoisonné', 'Entravé', 'Étourdi', 'Inconscient', 'Invisible', 'Neutralisé', 'Paralysé', 'Pétrifié'];

export const newCombat = () => ({ round: 0, active: null, list: [] });

export function sortCombat(c) {
  c.list.sort((a, b) => (b.init ?? -99) - (a.init ?? -99) || (b.dex ?? 0) - (a.dex ?? 0));
}

// Ajoute n exemplaires, numérotés à la suite de ceux déjà présents.
export function addCombatants(c, base, n = 1, rollInit = null) {
  const taken = c.list.filter((x) => x.base === base.name);
  let num = taken.reduce((m, x) => Math.max(m, x.num ?? 1), 0);
  if (taken.length === 1 && !taken[0].num) {
    taken[0].num = 1;
    taken[0].name = `${base.name} 1`;
  }
  const numbered = n > 1 || taken.length > 0;
  for (let i = 0; i < n; i++) {
    num++;
    c.list.push({
      id: crypto.randomUUID(), temp: 0, conds: [], dex: 0, init: null, hp: null, max: null, ac: '',
      ...base,
      ...(rollInit ? { init: rollInit() } : {}),
      base: base.name,
      num: numbered ? num : null,
      name: numbered ? `${base.name} ${num}` : base.name,
    });
  }
  sortCombat(c);
}

export const isOut = (x) => x.kind !== 'pj' && x.max !== null && x.hp <= 0;

export function step(c, dir = 1) {
  if (!c.list.length) return;
  if (!c.round) {
    c.round = 1;
    c.active = (c.list.find((x) => !isOut(x)) ?? c.list[0]).id;
    return;
  }
  let i = c.list.findIndex((x) => x.id === c.active);
  for (let tries = 0; tries < c.list.length; tries++) {
    i += dir;
    if (i >= c.list.length) { i = 0; c.round++; }
    if (i < 0) {
      if (c.round === 1) return;
      i = c.list.length - 1;
      c.round--;
    }
    if (!isOut(c.list[i])) break;
  }
  c.active = c.list[i].id;
}

export function removeCombatant(c, id) {
  if (c.active === id && c.round) {
    step(c);
    if (c.active === id) c.active = null;
  }
  c.list = c.list.filter((x) => x.id !== id);
  if (!c.list.length) Object.assign(c, newCombat());
}

// Les PV temporaires absorbent d'abord. Renvoie le DD de concentration éventuel.
export function damage(x, n) {
  const absorbed = Math.min(x.temp, n);
  x.temp -= absorbed;
  x.hp = Math.max(0, x.hp - (n - absorbed));
  return n > 0 && x.conds.includes('Concentration') ? Math.max(10, Math.floor(n / 2)) : null;
}

export function heal(x, n) {
  x.hp = Math.min(x.max ?? Infinity, x.hp + n);
}
