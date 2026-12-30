// Bibliothèque de PDF et lecteur (texte adapté au téléphone, ou page d'origine).
import { S, get, put, del, save, remove, sorted } from './db.js';
import { h, row, empty, icon, iconButton, sheet, closeSheet, toast, go, linkTerms, rich } from './ui.js';
import { fold, itemsToLines, bodySize, linesToBlocks } from './text.js';
import { textToDoc } from './claude.js';
import { createWith, pasteSheet } from './fiches.js';

let lib;
async function pdfjs() {
  if (!lib) {
    lib = await import('../vendor/pdfjs/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  }
  return lib;
}
const openPdf = async (data) => (await pdfjs()).getDocument({
  data, isEvalSupported: false, standardFontDataUrl: new URL('../vendor/pdfjs/standard_fonts/', import.meta.url).href,
}).promise;

const pagesCache = new Map();
export async function pagesOf(id) {
  const d = S.docs.get(id);
  if (d?.source !== undefined) {
    if (pagesCache.get(id)?.source !== d.source) pagesCache.set(id, Object.assign(textToDoc(d.source).pages, { source: d.source }));
    return pagesCache.get(id);
  }
  if (!pagesCache.has(id)) pagesCache.set(id, (await get('pages', id)) ?? []);
  return pagesCache.get(id);
}
export const forgetPages = () => pagesCache.clear();

async function outlineOf(pdf) {
  const out = [];
  const walk = async (items, depth) => {
    for (const it of items ?? []) {
      try {
        const dest = typeof it.dest === 'string' ? await pdf.getDestination(it.dest) : it.dest;
        if (dest) {
          const page = typeof dest[0] === 'number' ? dest[0] : await pdf.getPageIndex(dest[0]);
          out.push({ title: it.title, page: page + 1, depth });
        }
      } catch { /* entrée de sommaire cassée : on l'ignore */ }
      if (depth < 2) await walk(it.items, depth + 1);
    }
  };
  await walk(await pdf.getOutline(), 0);
  return out;
}

async function importPdf(file, progress) {
  const buf = await file.arrayBuffer();
  const pdf = await openPdf(new Uint8Array(buf.slice(0)));
  try {
    const pages = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      progress(`Lecture de la page ${p} sur ${pdf.numPages}…`);
      const page = await pdf.getPage(p);
      pages.push(itemsToLines((await page.getTextContent()).items));
      page.cleanup();
    }
    const chars = pages.flat().reduce((n, l) => n + l.s.length, 0);
    const scanned = chars < 40 * pdf.numPages;
    // Réimporter le même fichier complète le document existant (utile après une restauration).
    const known = [...S.docs.values()].find((d) => d.file === file.name && d.count === pdf.numPages);
    const doc = {
      id: crypto.randomUUID(), name: file.name.replace(/\.pdf$/i, '').replace(/_/g, ' '), page: 1, marks: [], mode: scanned ? 'page' : 'texte',
      ...known, file: file.name, count: pdf.numPages, scanned, body: bodySize(pages), outline: await outlineOf(pdf),
    };
    await put('files', doc.id, buf);
    await put('pages', doc.id, pages);
    pagesCache.set(doc.id, pages);
    await save('docs', doc);
    navigator.storage?.persist?.();
    return doc;
  } finally {
    pdf.destroy();
  }
}

// Texte venu de Claude : lu comme un PDF, mais sans fichier d'origine.
export async function saveTextDoc(name, text) {
  if (new Blob([text]).size > 900000) throw new Error('ce texte est trop long, découpe-le en plusieurs parties.');
  const known = [...S.docs.values()].find((d) => d.text && fold(d.name) === fold(name));
  const { pages, outline } = textToDoc(text);
  const old = known ?? { id: crypto.randomUUID(), page: 1, marks: [] };
  const doc = {
    ...old, name, source: text, text: true, mode: 'texte', scanned: false, body: 10, outline, count: pages.length,
    page: Math.min(old.page, pages.length), marks: old.marks.filter((p) => p <= pages.length),
  };
  await save('docs', doc);
  navigator.storage?.persist?.();
  return doc.id;
}

export function libraryView(rerender) {
  const status = h('p', { class: 'hint', role: 'status' });
  const input = h('input', {
    type: 'file', accept: 'application/pdf,.pdf', class: 'hidden-file', id: 'pdf-file',
    onchange: async () => {
      const file = input.files[0];
      if (!file) return;
      input.disabled = true;
      try {
        const doc = await importPdf(file, (t) => { status.textContent = t; });
        if (doc.scanned) toast('Ce PDF est une image scannée : lecture par page seulement, sans recherche.', 7000);
        go(`#/scenario/${doc.id}`);
      } catch (e) {
        status.textContent = e.name === 'PasswordException' ? 'Ce PDF est protégé par un mot de passe.'
          : e.name === 'QuotaExceededError' ? 'Plus assez de place sur le téléphone pour ce PDF.'
            : `Import impossible : ${e.message}`;
        input.disabled = false;
        input.value = '';
      }
    },
  });
  const docs = sorted('docs');
  return {
    title: 'Scénario',
    body: [
      h('div', { class: 'actions' }, input, h('label', { class: 'button primary', for: 'pdf-file' }, icon('plus'), 'Importer un PDF'),
        h('a', { class: 'button', href: '#/claude' }, 'Depuis Claude')),
      status,
      h('div', { class: 'list' }, docs.map((d) => h('div', { class: 'with-button' },
        row(`#/scenario/${d.id}`, d.name, `Page ${d.page} sur ${d.count}`),
        iconButton('edit', `Gérer ${d.name}`, () => manage(d, rerender))))),
      !docs.length && empty(h('p', null, 'Importe le PDF de ton scénario, ou récupère ce que tu as écrit avec Claude. Tout reste sur ton téléphone et s’ouvre sans réseau.')),
    ],
  };
}

function manage(d, rerender) {
  const name = h('input', { type: 'text', value: d.name, 'aria-label': 'Nom du document' });
  sheet('Document', name, h('div', { class: 'actions' },
    h('button', { class: 'primary', onclick: async () => { d.name = name.value.trim() || d.name; await save('docs', d); closeSheet(); rerender(); } }, 'Renommer'),
    h('button', {
      class: 'danger',
      onclick: async () => {
        if (!confirm(`Supprimer « ${d.name} » et ses signets ?`)) return;
        await Promise.all([remove('docs', d.id), del('files', d.id), del('pages', d.id)]);
        pagesCache.delete(d.id);
        closeSheet();
        rerender();
      },
    }, 'Supprimer')));
}

let current = { id: null, pdf: null };
async function pdfOf(id) {
  if (current.id !== id) {
    current.pdf?.then((p) => p?.destroy(), () => {});
    current = { id, pdf: get('files', id).then((buf) => (buf ? openPdf(new Uint8Array(buf)) : null)) };
  }
  return current.pdf;
}
let zoom = 1;
let renderTask = null;

async function drawPage(d, box, isCurrent) {
  const pdf = await pdfOf(d.id);
  if (!isCurrent()) return;
  if (!pdf) {
    box.replaceChildren(empty(h('p', null, `Le fichier n’est pas sur cet appareil. Réimporte « ${d.file} » pour revoir les pages.`)));
    return;
  }
  const page = await pdf.getPage(d.page);
  if (!isCurrent()) return;
  const base = page.getViewport({ scale: 1 });
  const css = (box.clientWidth / base.width) * zoom;
  // Les téléphones limitent la taille d'un canvas : on plafonne à 12 millions de pixels.
  const scale = Math.min(css * (window.devicePixelRatio || 1), Math.sqrt(12e6 / (base.width * base.height)));
  const vp = page.getViewport({ scale });
  const canvas = h('canvas', { width: Math.floor(vp.width), height: Math.floor(vp.height), style: `width:${Math.floor(base.width * css)}px` });
  renderTask?.cancel();
  renderTask = page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
  try { await renderTask.promise; } catch (e) {
    if (e.name === 'RenderingCancelledException') return;
    throw e;
  }
  if (isCurrent()) box.replaceChildren(canvas);
}

let token = 0;
export async function readerView(id, page, query, rerender) {
  const d = S.docs.get(id);
  if (!d) return null;
  const pages = await pagesOf(id);
  const n = Math.min(d.count, Math.max(1, parseInt(page, 10) || d.page));
  if (n !== d.page) { d.page = n; save('docs', d); }
  const lines = pages[n - 1] ?? [];
  const turn = (p) => {
    if (p < 1 || p > d.count) return;
    history.replaceState(null, '', `#/scenario/${id}/${p}`);
    rerender(true);
  };
  const jump = (p) => { closeSheet(); turn(p); };

  const mine = ++token;
  let body;
  let after;
  if (d.mode === 'page') {
    const box = h('div', { class: 'canvas-box' }, h('p', { class: 'empty' }, 'Chargement de la page…'));
    const draw = () => drawPage(d, box, () => mine === token && box.isConnected).catch((e) => box.replaceChildren(empty(h('p', null, `Affichage impossible : ${e.message}`))));
    const setZoom = (z) => { zoom = Math.min(4, Math.max(1, z)); draw(); };
    body = [h('div', { class: 'zoom' }, h('button', { 'aria-label': 'Réduire', onclick: () => setZoom(zoom - 0.5) }, '−'),
      h('button', { 'aria-label': 'Agrandir', onclick: () => setZoom(zoom + 0.5) }, '+')), box];
    after = draw;
  } else {
    const terms = query ? [{ text: query, mark: true }] : linkTerms();
    const blocks = linesToBlocks(lines, d.body);
    body = [h('article', { class: 'read' }, blocks.map((b) => h(b.head ? 'h2' : 'p', null, rich(b.text, terms)))),
      !blocks.length && empty(h('p', null, 'Pas de texte sur cette page.'), !d.text && h('button', { onclick: () => setMode('page') }, 'Voir la page'))];
    if (query) after = () => document.querySelector('.read mark')?.scrollIntoView({ block: 'center' });
  }
  const setMode = async (m) => { d.mode = m; await save('docs', d); rerender(true); };

  const marked = d.marks.includes(n);
  const contents = () => sheet('Aller à',
    h('form', { class: 'inline', onsubmit: (e) => { e.preventDefault(); jump(parseInt(e.target.elements.p.value, 10)); } },
      h('input', { name: 'p', type: 'text', inputmode: 'numeric', placeholder: `Page (1 à ${d.count})`, 'aria-label': 'Numéro de page' }), h('button', { class: 'primary' }, 'Aller')),
    d.marks.length > 0 && [h('h3', null, 'Signets'), h('div', { class: 'list' }, d.marks.map((p) =>
      h('button', { class: 'row', onclick: () => jump(p) }, h('span', { class: 'row-main' }, h('b', null, `Page ${p}`), h('small', null, pages[p - 1]?.[0]?.s ?? '')))))],
    d.outline.length > 0 && [h('h3', null, 'Sommaire'), h('div', { class: 'list' }, d.outline.map((o) =>
      h('button', { class: `row d${o.depth}`, onclick: () => jump(o.page) }, h('span', { class: 'row-main' }, o.title), h('small', null, String(o.page)))))]);

  // La sélection est perdue quand on touche un bouton : on garde la dernière.
  let selected = '';
  const remember = () => { const t = String(getSelection()).trim(); if (t) selected = t; };
  const extract = () => {
    remember();
    const raw = lines.map((l) => l.s).join('\n');
    const text = selected || linesToBlocks(lines, d.body).map((b) => b.text).join('\n');
    const source = `(${d.name}, p. ${n})`;
    sheet('Extraire', h('p', { class: 'hint' }, selected ? 'À partir du passage sélectionné.' : 'À partir de toute la page. Sélectionne un passage d’abord pour n’en prendre qu’une partie.'),
      h('div', { class: 'stack' },
        h('button', { onclick: () => pasteSheet(raw) }, 'Fiches d’ennemis de cette page'),
        h('button', { onclick: () => createWith('univers', { text: `${text}\n${source}` }) }, 'Entrée d’univers'),
        h('button', { onclick: () => createWith('journal', { prep: `${text}\n${source}` }) }, 'Nouvelle séance à préparer')));
  };

  return {
    title: d.name, back: '#/scenario',
    tools: [iconButton('mark', marked ? 'Retirer le signet' : 'Ajouter un signet', async () => {
      d.marks = marked ? d.marks.filter((p) => p !== n) : [...d.marks, n].sort((a, b) => a - b);
      await save('docs', d);
      rerender();
    }, { 'aria-pressed': String(marked) }), iconButton('list', 'Sommaire et signets', contents)],
    body: [
      h('div', { class: 'reader-tools' },
        d.text ? h('span') : h('div', { class: 'segmented' }, [['texte', 'Texte'], ['page', 'Page']].map(([m, label]) =>
          h('button', { 'aria-pressed': String(d.mode === m), onclick: () => setMode(m) }, label))),
        lines.length > 0 && h('button', { onpointerdown: remember, onclick: extract }, 'Extraire')),
      body,
    ],
    bar: h('div', { class: 'bar-bottom' },
      h('button', { class: 'grow', disabled: n === 1, onclick: () => turn(n - 1) }, 'Précédente'),
      h('span', { class: 'pos' }, `${n} / ${d.count}`),
      h('button', { class: 'grow', disabled: n === d.count, onclick: () => turn(n + 1) }, 'Suivante')),
    after,
  };
}
