// Connexion, demande d'accès et gestion des accès par le MJ.
import { S, put, sorted } from './db.js';
import { h, toast, go } from './ui.js';
import { session, signIn, signUp, signOut, askAccess, resetPassword, pendingSent, grant, refuse, revoke, explain } from './cloud.js';

const input = (label, props) => { const el = h('input', props); return [h('label', null, h('span', null, label), el), el]; };
// Désactive le bouton pendant l'action et affiche l'erreur éventuelle.
const act = (button, fn) => async (e) => {
  e?.preventDefault();
  button.disabled = true;
  try { await fn(); } catch (err) { toast(explain(err), 7000); } finally { button.disabled = false; }
};

function loginView(rerender) {
  const [emailL, email] = input('Adresse e-mail', { type: 'email', autocomplete: 'email', required: true });
  const [passL, pass] = input('Mot de passe', { type: 'password', autocomplete: 'current-password', required: true, minlength: 6 });
  const [nameL, name] = input('Ton prénom', { type: 'text', maxlength: 60 });
  nameL.hidden = true;
  const submit = h('button', { class: 'primary' }, 'Se connecter');
  let creating = false;
  const hint = h('p', { class: 'hint', hidden: true }, 'Ton MJ recevra ta demande et devra l’accepter.');
  const toggle = h('button', {
    type: 'button',
    onclick: () => {
      creating = !creating;
      nameL.hidden = hint.hidden = !creating;
      name.required = creating;
      pass.autocomplete = creating ? 'new-password' : 'current-password';
      submit.textContent = creating ? 'Créer mon accès' : 'Se connecter';
      toggle.textContent = creating ? 'J’ai déjà un accès' : 'Créer un accès joueur';
    },
  }, 'Créer un accès joueur');
  const forgot = h('button', { type: 'button', class: 'plain' }, 'Mot de passe oublié');
  forgot.addEventListener('click', act(forgot, async () => {
    if (!email.value.trim()) { toast('Écris d’abord ton adresse e-mail.'); email.focus(); return; }
    await resetPassword(email.value.trim());
    toast('Si un accès existe pour cette adresse, un e-mail vient d’être envoyé.', 6000);
  }));
  const form = h('form', { class: 'form single' }, nameL, emailL, passL, hint, h('div', { class: 'actions' }, submit, toggle), forgot);
  form.addEventListener('submit', act(submit, async () => {
    if (creating) await signUp(name.value, email.value.trim(), pass.value);
    else await signIn(email.value.trim(), pass.value);
    if (session.role) go(session.role === 'joueur' ? '#/joueurs' : '#/scenario');
    else rerender();
  }));
  return [
    h('p', null, 'Connecte-toi pour retrouver ta partie sur tous tes appareils.'), form,
    h('section', null, h('h2', null, 'Sans compte'),
      h('p', null, 'Pour un MJ qui veut garder ses fiches uniquement sur cet appareil.'),
      h('button', { onclick: async () => { await put('kv', 'local', true); go('#/scenario'); } }, 'Continuer sans compte')),
  ];
}

function waitingView() {
  const [nameL, name] = input('Ton prénom', { type: 'text', maxlength: 60, required: true });
  const send = h('button', { class: 'primary' }, 'Demander l’accès');
  return session.requested
    ? [h('h2', null, 'Demande envoyée'), h('p', null, 'Ton MJ doit maintenant l’accepter. Cet écran se mettra à jour tout seul.')]
    : [h('h2', null, 'Pas encore d’accès'), h('form', { class: 'form single', onsubmit: act(send, () => askAccess(name.value)) }, nameL, send)];
}

function accessView() {
  const free = sorted('players').filter((p) => !p.owner);
  const request = (r) => {
    const choice = h('select', { 'aria-label': `Accès pour ${r.name}` }, h('option', { value: '' }, 'Choisir l’accès…'),
      free.map((p) => h('option', { value: p.id }, `Joue ${p.name || 'Sans nom'}`)), h('option', { value: 'mj' }, 'Assistant MJ (voit tout)'));
    const ok = h('button', { class: 'primary' }, 'Accepter');
    ok.addEventListener('click', act(ok, async () => {
      if (!choice.value) { choice.focus(); return; }
      const gm = choice.value === 'mj';
      if (gm && !confirm(`${r.name} pourra lire et modifier tout le scénario, secrets compris. Continuer ?`)) return;
      await grant(r, gm ? 'mj' : 'joueur', gm ? null : choice.value);
    }));
    const no = h('button', { class: 'danger' }, 'Refuser');
    no.addEventListener('click', act(no, () => refuse(r)));
    return h('div', { class: 'request' }, h('b', null, r.name), choice, h('div', { class: 'actions' }, ok, no));
  };
  const member = (m) => {
    const plays = [...S.players.values()].filter((p) => p.owner === m.uid).map((p) => p.name).join(', ');
    const out = h('button', { class: 'danger' }, 'Retirer');
    out.addEventListener('click', act(out, async () => { if (confirm(`Retirer l’accès de ${m.name} ?`)) await revoke(m); }));
    return h('div', { class: 'row' }, h('span', { class: 'row-main' }, h('b', null, m.name), h('small', null, m.role === 'mj' ? 'Assistant MJ' : `Joue ${plays || 'aucun personnage'}`)), out);
  };
  const link = `${location.origin}${location.pathname}#/compte`;
  return [
    h('section', null, h('h2', null, 'Demandes'),
      session.requests.length ? session.requests.map(request) : h('p', { class: 'hint' }, 'Aucune demande en attente.'),
      session.requests.length > 0 && h('p', { class: 'hint' }, 'Un joueur voit toute la fiche de son personnage, sauf « Secrets » et « Notes du MJ ».')),
    h('section', null, h('h2', null, 'Accès accordés'), session.roles.length ? h('div', { class: 'list' }, session.roles.map(member)) : h('p', { class: 'hint' }, 'Personne pour l’instant.')),
    h('section', null, h('h2', null, 'Inviter un joueur'),
      h('p', null, 'Crée d’abord son personnage, puis envoie-lui ce lien. Il touchera « Créer un accès joueur » et sa demande apparaîtra ici.'),
      h('button', { onclick: async () => { try { await navigator.clipboard.writeText(link); toast('Lien copié.'); } catch { toast(link, 9000); } } }, 'Copier le lien')),
  ];
}

export function accountView(rerender) {
  if (!session.user) return { title: 'Compte', back: 'history', body: loginView(rerender) };
  const out = h('button', null, 'Se déconnecter');
  out.addEventListener('click', act(out, async () => {
    if (!(await pendingSent()) && !confirm('Des modifications n’ont pas encore été envoyées et seront perdues. Se déconnecter quand même ?')) return;
    await signOut();
  }));
  return {
    title: 'Compte', back: session.role ? 'history' : null,
    body: [!session.role && waitingView(), session.owner && accessView(), h('section', null, h('h2', null, 'Session'), h('p', { class: 'hint' }, session.user.email), out)],
  };
}
