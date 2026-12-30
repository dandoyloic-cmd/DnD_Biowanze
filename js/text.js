// Fonctions pures sur le texte : recherche sans accents, liens, texte des PDF.

// Minuscules sans accents, en gardant exactement la même longueur que l'original
// pour que les positions trouvées restent valables dans le texte affiché.
export function fold(text) {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c < '\x80') out += c.toLowerCase();
    else if (c === '’' || c === '‘') out += "'";
    else out += c.normalize('NFD')[0].toLowerCase()[0];
  }
  return out;
}

const isWord = (c) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const isUpper = (c) => c !== c.toLowerCase();

// terms : [{ text, href, anyCase }] pour un lien, [{ text, mark: true }] pour un surlignage.
// Renvoie une liste de morceaux { text, href?, mark? }.
export function segments(text, terms) {
  const byKey = new Map();
  for (const t of terms) {
    const key = fold(t.text.trim());
    if (key.length >= (t.mark ? 2 : 3) && !byKey.has(key)) byKey.set(key, t);
  }
  if (!byKey.size) return [{ text }];
  const keys = [...byKey.keys()].sort((a, b) => b.length - a.length);
  // Chaque mot du nom peut être au pluriel : « ombres du moulin » pour « Ombre du moulin ».
  const patterns = keys.map((k) => {
    const safe = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return byKey.get(k).mark ? safe : safe.replace(/ /g, '[sx]? ');
  });
  const re = new RegExp(patterns.map((p) => `(${p})`).join('|'), 'g');
  const folded = fold(text);
  const out = [];
  let pos = 0;
  let m;
  while ((m = re.exec(folded))) {
    const start = m.index;
    let end = start + m[0].length;
    const term = byKey.get(keys[m.findIndex((g, i) => i > 0 && g !== undefined) - 1]);
    if (!term.mark) {
      if (/[sx]/.test(folded[end] ?? '') && !isWord(folded[end + 1])) end++;
      if (isWord(folded[start - 1]) || isWord(folded[end]) || (!term.anyCase && !isUpper(text[start]))) {
        re.lastIndex = start + 1;
        continue;
      }
    }
    if (start > pos) out.push({ text: text.slice(pos, start) });
    out.push({ text: text.slice(start, end), href: term.href, mark: term.mark });
    pos = end;
    re.lastIndex = end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos) });
  return out;
}

export function snippet(text, query, radius = 50) {
  const i = fold(text).indexOf(fold(query));
  if (i < 0) return text.slice(0, radius * 2);
  const from = Math.max(0, i - radius);
  const to = Math.min(text.length, i + query.length + radius);
  return (from ? '…' : '') + text.slice(from, to).replace(/\s+/g, ' ') + (to < text.length ? '…' : '');
}

// Transforme les éléments de texte de pdf.js en lignes { s, size, gap }.
// gap = vrai si la ligne est nettement détachée de la précédente.
export function itemsToLines(items) {
  const lines = [];
  let cur = null;
  let endX = 0;
  const flush = () => {
    if (cur) {
      cur.s = cur.s.replace(/\s+/g, ' ').trim();
      if (cur.s) lines.push(cur);
    }
    cur = null;
  };
  for (const it of items) {
    if (it.str === undefined) continue;
    const [, , c, d, x, y] = it.transform;
    const size = Math.hypot(c, d) || it.height || 10;
    if (it.str.trim()) {
      if (cur && (Math.abs(y - cur.y) > size * 0.6 || x < endX - size * 2)) flush();
      if (!cur) cur = { s: '', size, y, chars: 0 };
      else if (x - endX > size * 0.15 && !cur.s.endsWith(' ')) cur.s += ' ';
      // La taille retenue est celle du plus long fragment (ignore lettrines et exposants).
      if (it.str.length > cur.chars) { cur.size = size; cur.chars = it.str.length; }
      cur.s += it.str;
      endX = x + it.width;
    } else if (cur && it.str) cur.s += ' ';
    if (it.hasEOL) flush();
  }
  flush();
  return lines.map((l, i) => {
    const drop = i ? lines[i - 1].y - l.y : 0;
    return { s: l.s, size: Math.round(l.size * 10) / 10, gap: drop > l.size * 1.75 };
  });
}

// Taille de police dominante du document, pour reconnaître les titres.
export function bodySize(pages) {
  const count = new Map();
  for (const lines of pages) for (const l of lines) count.set(l.size, (count.get(l.size) ?? 0) + l.s.length);
  let best = 10;
  let max = 0;
  for (const [size, n] of count) if (n > max) { best = size; max = n; }
  return best;
}

// Regroupe les lignes en paragraphes lisibles sur un petit écran.
export function linesToBlocks(lines, body) {
  const blocks = [];
  let prev = null;
  for (const l of lines) {
    const head = l.size > body * 1.15 && l.s.length < 120;
    const last = blocks.at(-1);
    const bullet = /^[•●▪■◆♦–—]\s/.test(l.s);
    const sameHead = last && head && last.head && prev.size === l.size && !l.gap;
    const sameText = last && !head && !last.head && !l.gap && !bullet &&
      !(/[.!?:»”]$/.test(last.text) && prev.s.length < 0.75 * last.width);
    if (sameHead || sameText) {
      last.text = /\p{L}-$/u.test(last.text) && /^\p{Ll}/u.test(l.s)
        ? last.text.slice(0, -1) + l.s
        : `${last.text} ${l.s}`;
      last.width = Math.max(last.width, l.s.length);
    } else blocks.push({ text: l.s, head, width: l.s.length });
    prev = l;
  }
  return blocks.map(({ text, head }) => ({ text, head }));
}
