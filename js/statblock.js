// Lit une fiche de monstre 5e copiée depuis un livre (français ou anglais).

const AC = /^(?:classe d['’]armure|CA|armor class|AC)\s*:?\s*(?=\d)/i;
const HP = /^(?:points? de vie|PV|hit points|HP)\s*:?\s*(?=\d)/i;
const SIZE = /\bde taille\b|\btaille (?:TP|P|M|G|TG|Gig)\b|^(?:tiny|small|medium|large|huge|gargantuan)\b/i;

const PROPS = [
  ['speed', /^(?:vitesse|speed)\b\s*:?\s*/i],
  ['saves', /^(?:jets? de sauvegarde|sauvegardes?|saving throws)\b\s*:?\s*/i],
  ['skills', /^(?:compétences?|skills)(?![\p{L}])\s*:?\s*/iu],
  ['vuln', /^(?:vulnérabilités?(?: (?:aux|contre les) dégâts)?|damage vulnerabilities)(?![\p{L}])\s*:?\s*/iu],
  ['condImmune', /^(?:immunités? (?:aux états|contre les états|contre l['’]état)|condition immunities)(?![\p{L}])\s*:?\s*/iu],
  ['immune', /^(?:immunités?(?: (?:aux|contre les) dégâts)?|damage immunities)(?![\p{L}])\s*:?\s*/iu],
  ['resist', /^(?:résistances?(?: (?:aux|contre les) dégâts)?|damage resistances)(?![\p{L}])\s*:?\s*/iu],
  ['senses', /^(?:sens|senses)\b\s*:?\s*/i],
  ['languages', /^(?:langues?|languages)\b\s*:?\s*/i],
  ['cr', /^(?:facteur de puissance|puissance|dangerosité|indice de dangerosité|FP|ID|challenge(?: rating)?|CR)(?![\p{L}])\s*:?\s*(?=[\d½¼⅛])/iu],
];

const SECTIONS = [
  ['legendary', /^(?:actions légendaires|legendary actions)\s*:?$/i],
  ['bonus', /^(?:actions? bonus|bonus actions?)\s*:?$/i],
  ['reactions', /^(?:réactions?|reactions?)\s*:?$/i],
  ['actions', /^actions?\s*:?$/i],
];

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
export const mod = (score) => Math.floor((Number(score) - 10) / 2);
export const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);

const lead = /^\p{Lu}[^.:]{1,70}\.\s+\S/u;

function joinEntries(lines) {
  const out = [];
  for (const l of lines) {
    const last = out.at(-1);
    if (last === undefined || (lead.test(l) && /[.!?)»]$/.test(last))) out.push(l);
    else if (/\p{L}-$/u.test(last) && /^\p{Ll}/u.test(l)) out[out.length - 1] = last.slice(0, -1) + l;
    else out[out.length - 1] = `${last} ${l}`;
  }
  return out.join('\n');
}

// Les livres mettent souvent les noms en capitales : « GOBELIN » devient « Gobelin ».
const tidyName = (s) => (s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s);

function parseOne(name, type, lines) {
  const m = { name: tidyName(name), type };
  let i = 0;
  let key = null;
  const abil = [];
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (SECTIONS.some(([, re]) => re.test(l))) break;
    if (AC.test(l)) { m[key = 'ac'] = l.replace(AC, ''); continue; }
    if (HP.test(l)) { m[key = 'hp'] = l.replace(HP, ''); continue; }
    const prop = PROPS.find(([, re]) => re.test(l));
    if (prop) {
      key = prop[0];
      m[key] = l.replace(prop[1], '');
      if (key === 'cr') { i++; break; }
      continue;
    }
    const scores = [...l.matchAll(/(\d{1,2})\s*\(\s*[+\-−–]?\s*\d+\s*\)/g)];
    if (abil.length < 6 && (scores.length || /^(?:FOR|DEX|CON|INT|SAG|CHA|STR|WIS)\b/.test(l))) {
      abil.push(...scores.map((s) => Number(s[1])));
      key = null;
    } else if (key) m[key] += ` ${l}`;
  }
  if (abil.length >= 6) ABILITIES.forEach((a, n) => { m[a] = abil[n]; });
  if (/^bonus de maîtrise|^proficiency bonus/i.test(lines[i] ?? '')) i++;

  let section = 'traits';
  const parts = {};
  for (; i < lines.length; i++) {
    const s = SECTIONS.find(([, re]) => re.test(lines[i]));
    if (s) section = s[0];
    else (parts[section] ??= []).push(lines[i]);
  }
  for (const [k, v] of Object.entries(parts)) m[k] = joinEntries(v);
  return m;
}

// Renvoie toutes les fiches trouvées dans le texte (il peut y avoir autre chose autour).
export function parseStatblocks(text) {
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const starts = [];
  lines.forEach((l, i) => {
    if (!AC.test(l) || !lines.slice(i + 1, i + 4).some((n) => HP.test(n))) return;
    let t = -1;
    for (let j = i - 1; j >= Math.max(0, i - 3); j--) if (SIZE.test(lines[j])) { t = j; break; }
    const nameAt = t > 0 ? t - 1 : t === 0 ? -1 : i - 1;
    starts.push({
      from: Math.max(0, nameAt < 0 ? i : nameAt),
      at: i,
      name: lines[nameAt] ?? 'Sans nom',
      type: t >= 0 ? lines.slice(t, i).join(' ') : '',
    });
  });
  return starts.map((s, n) => parseOne(s.name, s.type, lines.slice(s.at, starts[n + 1]?.from)));
}
