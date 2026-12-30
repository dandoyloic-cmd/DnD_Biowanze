import { S, get, openDb, exportAll, importAll } from './db.js';
import { $, h, row, empty, icon, iconButton, closeSheet, toast, rich } from './ui.js';
import { fold, snippet } from './text.js';
import { KINDS, listView, detailView, editView } from './fiches.js';
import { libraryView, readerView, pagesOf, forgetPages } from './scenario.js';
import { claudeView } from './claude-view.js';
import { accountView } from './account.js';
import { spellsView } from './character.js';
import { session, startCloud, isPlayer } from './cloud.js';
import { combatView, loadCombat } from './combat-view.js';

const TABS = [['scenario', 'Scénario'], ['ennemis', 'Ennemis'], ['combat', 'Combat'], ['univers', 'Univers'], ['joueurs', 'Joueurs'], ['journal', 'Journal']];
const PLAYER_TABS = [['joueurs', 'Personnage'], ['sorts', 'Sorts'], ['univers', 'Univers'], ['journal', 'Résumés']];
const PLAYER_ROUTES = ['joueurs', 'sorts', 'univers', 'journal', 'recherche', 'reglages', 'compte'];
const home = () => (isPlayer() ? '#/joueurs' : '#/scenario');
const lastIn = {}; // dernier écran visité dans chaque onglet

let lastQuery = '';
function searchView() {
  const out = h('div', { class: 'list' });
  let run = 0;
  const search = async () => {
    const q = lastQuery = input.value.trim();
    const mine = ++run;
    if (q.length < 2) { out.replaceChildren(); return; }
    const key = fold(q);
    const mark = (t) => rich(t, [{ text: q, mark: true }]);
    const found = [];
    for (const [route, k] of Object.entries(KINDS)) {
      for (const r of S[k.store].values()) {
        const inName = fold(r.name ?? '').includes(key);
        const hit = k.fields.map(([f]) => String(r[f] ?? '')).find((v) => fold(v).includes(key));
        if (hit !== undefined) found.push([inName ? 0 : 1, row(`#/${route}/${r.id}`, r.name, [`${k.one} · `, inName ? k.sub(r) : mark(snippet(hit, q))])]);
      }
    }
    found.sort((a, b) => a[0] - b[0]);
    const inPages = [];
    let more = 0;
    for (const d of S.docs.values()) {
      const pages = await pagesOf(d.id);
      if (mine !== run) return;
      pages.forEach((lines, i) => {
        // Texte replié gardé en mémoire à côté des lignes, pour chercher vite à chaque frappe.
        lines.folded ??= fold(lines.map((l) => l.s).join(' '));
        if (!lines.folded.includes(key)) return;
        if (inPages.length >= 60) { more++; return; }
        inPages.push(row(`#/scenario/${d.id}/${i + 1}/${encodeURIComponent(q)}`, `${d.name}, p. ${i + 1}`, mark(snippet(lines.map((l) => l.s).join(' '), q))));
      });
    }
    out.replaceChildren(...found.map((f) => f[1]), ...(inPages.length ? [h('h3', null, 'Dans le scénario'), ...inPages] : []),
      ...(more ? [h('p', { class: 'hint' }, `Et ${more} autres pages. Précise ta recherche.`)] : []),
      ...(!found.length && !inPages.length ? [empty(h('p', null, `Rien pour « ${q} ».`))] : []));
  };
  let timer;
  const input = h('input', { type: 'search', value: lastQuery, placeholder: 'Un nom, un lieu, un mot du scénario', 'aria-label': 'Rechercher', oninput: () => { clearTimeout(timer); timer = setTimeout(search, 180); } });
  return { title: 'Recherche', back: 'history', body: [input, out], after: () => { input.focus(); search(); } };
}

function settingsView() {
  const input = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'hidden-file', id: 'backup-file',
    onchange: async () => {
      try {
        const data = JSON.parse(await input.files[0].text());
        if (!confirm('Restaurer cette sauvegarde ? Les fiches qu’elle contient remplaceront leur version actuelle, ainsi que le combat en cours.')) return;
        await importAll(data);
        forgetPages();
        await loadCombat();
        toast('Sauvegarde restaurée.');
      } catch (e) {
        toast(e instanceof SyntaxError ? 'Ce fichier n’est pas une sauvegarde lisible.' : e.message, 7000);
      } finally { input.value = ''; }
    },
  });
  const backup = async () => {
    const file = new File([JSON.stringify(await exportAll())], `ecran-mj-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  return {
    title: 'Réglages', back: 'history',
    body: [
      h('section', null, h('h2', null, 'Compte'),
        h('p', null, session.user ? `Connecté : ${session.user.email}` : 'Connecte-toi pour synchroniser tes appareils et donner un accès à tes joueurs.'),
        h('a', { class: 'button', href: '#/compte' }, session.owner ? 'Gérer les accès' : session.user ? 'Mon compte' : 'Se connecter')),
      !isPlayer() && h('section', null, h('h2', null, 'Sauvegarde'),
        h('p', null, session.user ? 'Tes fiches sont synchronisées en ligne. Une sauvegarde de temps en temps protège d’une suppression par erreur.' : 'Tes données sont uniquement sur cet appareil. Effacer les données du navigateur les supprime : télécharge une sauvegarde après chaque séance.'),
        h('p', { class: 'hint' }, 'Les fichiers PDF ne sont pas inclus. Après une restauration, réimporte-les : signets et position seront retrouvés.'),
        h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: backup }, 'Télécharger'),
          input, h('label', { class: 'button', for: 'backup-file' }, 'Restaurer'))),
      h('section', null, h('h2', null, 'Installer l’app'),
        h('p', null, 'iPhone (Safari) : Partager, puis « Sur l’écran d’accueil ».'),
        h('p', null, 'Android (Chrome) : menu ⋮, puis « Ajouter à l’écran d’accueil ».')),
    ],
  };
}

let started = false;
let waiting = false; // connecté, mais pas encore accepté par le MJ
let drawing = 0;
async function render(toTop = false) {
  const mine = ++drawing;
  const y = scrollY;
  const [route = '', a, b, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  let v;
  if (session.user && !session.role && route !== 'compte') { location.replace('#/compte'); return; }
  if (isPlayer() && !PLAYER_ROUTES.includes(route)) { location.replace('#/joueurs'); return; }
  if (isPlayer() && route === 'joueurs' && !a && S.players.size === 1) { location.replace(`#/joueurs/${[...S.players.keys()][0]}`); return; }
  waiting = Boolean(session.user && !session.role);
  if (route === 'compte') v = accountView(render);
  else if (route === 'sorts') v = a || isPlayer() ? spellsView(a, render) : null;
  else if (route === 'scenario') v = a ? await readerView(a, b, rest[0] && decodeURIComponent(rest[0]), render) : libraryView(render);
  else if (route === 'combat') v = combatView(render);
  else if (route === 'claude') v = claudeView();
  else if (route === 'recherche') v = searchView();
  else if (route === 'reglages') v = settingsView();
  else if (KINDS[route]) v = !a ? listView(route) : a === 'nouveau' || b === 'modifier' ? editView(route, a) : detailView(route, a, render);
  if (mine !== drawing) return;
  if (!v) { location.replace(KINDS[route] && a ? `#/${route}` : home()); return; }

  const editing = Boolean(KINDS[route]) && (b === 'modifier' || a === 'nouveau');
  const tabs = isPlayer() ? PLAYER_TABS : (session.user && !session.role) || (!session.user && route === 'compte') ? [] : TABS;
  if (tabs.some(([t]) => t === route)) lastIn[route] = editing ? `#/${route}` : location.hash;
  const back = v.back && iconButton('back', 'Retour', () => { if (v.back === 'history' && history.length > 1) history.back(); else location.hash = v.back === 'history' ? home() : v.back; });
  $('top').replaceChildren(...[back, h('div', { class: 'title' }, v.title), ...(v.tools || []),
    !editing && !['recherche', 'compte'].includes(route) && iconButton('search', 'Rechercher', () => { location.hash = '#/recherche'; }),
    !v.back && tabs.length > 0 && iconButton('gear', 'Réglages', () => { location.hash = '#/reglages'; })].filter(Boolean));
  $('main').replaceChildren(...[v.body, v.bar].flat(Infinity).filter(Boolean));
  $('main').classList.toggle('has-bar', Boolean(v.bar));
  $('tabs').replaceChildren(...tabs.map(([t, label]) =>
    h('a', { href: t === route ? `#/${t}` : lastIn[t] ?? `#/${t}`, 'aria-current': t === route ? 'page' : null }, icon(t), h('span', null, label))));
  scrollTo(0, toTop ? 0 : y);
  v.after?.();
}

addEventListener('hashchange', () => { closeSheet(); render(true); });
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) closeSheet(); });

try {
  await openDb();
  await loadCombat();
  await startCloud({
    error: (msg) => toast(msg, 7000),
    // Un changement venu d'ailleurs s'affiche tout de suite, sauf si on est en train de lire ou d'écrire.
    change() {
      if (waiting && session.role) { waiting = false; location.replace(home()); return; }
      const [route, , b] = location.hash.replace(/^#\/?/, '').split('/');
      const busy = $('sheet').open || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || b === 'modifier' || b === 'nouveau';
      if (started && !busy && !['claude', 'recherche'].includes(route) && !(route === 'scenario' && b === undefined && location.hash.split('/').length > 2)) render();
    },
  });
  started = true;
  const blank = !session.user && !(await get('kv', 'local')) && Object.values(S).every((m) => !m.size);
  const moved = !session.user && (await get('kv', 'transfere'));
  if (blank || moved) history.replaceState(null, '', '#/compte');
  else if (!location.hash) history.replaceState(null, '', home());
  await render(true);
} catch (e) {
  $('main').replaceChildren(empty(h('p', null, `Le stockage du navigateur n’est pas accessible (${e.message}). La navigation privée le bloque parfois.`)));
}
navigator.serviceWorker?.register('sw.js').catch(() => {});
