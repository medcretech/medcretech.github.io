/* Suivi des prospects AFC. Les données et les droits sont dans Supabase (tables afc_*) :
   la clé ci-dessous est publique, c'est la base qui décide qui lit et qui écrit. */
'use strict';
(() => {
const API = 'https://ocsewpzuyrtwvhtnokgo.supabase.co';
const CLE = 'sb_publishable_fAQQ0b3GNLjUVZNbgLvb9A_DxPixxjF';
const lienPerime = /[#&]error(_code)?=/.test(location.hash);  // lien d'e-mail expiré ou déjà utilisé
const sb = window.supabase ? window.supabase.createClient(API, CLE) : null;
const $ = (id) => document.getElementById(id);
const DELAI_H = 48;                       // délai de rappel prévu dans le plan d'exécution

const ETAPES = {
  'À lancer':      { camp: 'med', c: '#B9B7CC', rang: 9 },
  'En campagne':   { camp: 'med', c: '#7FB1DC', rang: 8 },
  'A répondu':     { camp: 'med', c: '#3E8FCB', rang: 2 },
  'Intéressé':     { camp: 'med', c: '#0B5F9E', rang: 1 },
  'Plus tard':     { camp: 'med', c: '#8E8BA6', rang: 6 },
  'Pas intéressé': { camp: 'med', c: '#CFCDDD', rang: 10 },
  'À rappeler':    { camp: 'afc', c: '#E08A9C', rang: 0 },
  'Rappelé':       { camp: 'afc', c: '#C4405E', rang: 4 },
  'RDV fixé':      { camp: 'afc', c: '#9E052B', rang: 3 },
  'Souscrit':      { camp: 'afc', c: '#1E7A52', rang: 7 },
  'Injoignable':   { camp: 'afc', c: '#A59FB5', rang: 5 },
  'Hors cible':    { camp: 'afc', c: '#CFCDDD', rang: 11 }
};
const NOMS = Object.keys(ETAPES);
const DEMANDE = ['À rappeler', 'Rappelé', 'RDV fixé', 'Plus tard', 'Injoignable', 'Souscrit', 'Pas intéressé', 'Hors cible']; // étapes qui ouvrent une petite fenêtre

const S = { moi: null, ecrit: false, med: false, admin: false, listes: [], p: new Map(), interne: new Map(), evs: [], histo: new Map(), deplie: new Set(), direct: false,
  vue: 'jour', f: { liste: '', etape: '', zone: '', contact: '', tri: 'ok', ordre: 'priorite', q: '' }, nb: 60, sel: new Set(), fiche: null, ordreFiche: [], charge: 0, pipeListe: '' };

/* ---------- petits outils ---------- */
const typo = (s) => String(s).replace(/ ([:;!?»%])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/(\p{L})'(?=\p{L})/gu, '$1’');
function h(tag, props, ...enfants) {
  const [t, ...cls] = tag.split('.');
  const e = document.createElement(t);
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = typo(v);
    else if (k === 'c') e.style.setProperty('--c', v);
    else if (k === 'w') e.style.width = v;
    else if (k === 'flex') e.style.flex = v;
    else if (k === 'cls') { if (v) e.className += ' ' + v; }
    else if (['value', 'checked', 'disabled', 'selected', 'indeterminate'].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const x of enfants.flat(Infinity)) if (x !== null && x !== undefined && x !== false) e.append(typeof x === 'string' ? typo(x) : x);
  return e;
}
const I = {
  haut: 'M5 12l5-5 5 5', bas: 'M5 8l5 5 5-5', croix: 'M5 5l10 10M15 5L5 15'
};
function ico(nom) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of [['viewBox', '0 0 20 20'], ['width', '20'], ['height', '20'], ['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['aria-hidden', 'true']]) s.setAttribute(k, v);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', I[nom]); s.append(p); return s;
}
const sans = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const cleNom = (a, b) => sans(a + ' ' + b).replace(/[^a-z\u0600-\u06ff]+/g, ' ').trim().split(' ').filter(Boolean).sort().join(' ');
const cleUrl = (u) => { let x = String(u || '').trim().split('?')[0].replace(/\/+$/, '').toLowerCase(); try { x = decodeURIComponent(x); } catch (e) { /* adresse gardée telle quelle */ } return x.replace(/^https?:\/\/([a-z]+\.)?linkedin\.com/, ''); };
const nomDe = (p) => (p.prenom + ' ' + p.nom).trim() || 'Nom à compléter';
const nf = (n) => Number(n).toLocaleString('fr-FR').replace(/\s/g, '\u00a0');
const pluriel = (n, un, des) => nf(n) + ' ' + (n > 1 ? des : un);
const tranches = (L, n) => { const r = []; for (let i = 0; i < L.length; i += n) r.push(L.slice(i, i + n)); return r; };
const deux = (n) => String(n).padStart(2, '0');
const jourIso = (d = new Date()) => d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate());
const dansJours = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return jourIso(d); };
function dateFr(iso) { if (!iso) return ''; const [a, m, j] = String(iso).slice(0, 10).split('-'); return j + '/' + m + (a === String(new Date().getFullYear()) ? '' : '/' + a); }
function moment(ts) {
  const d = new Date(ts), s = (Date.now() - d) / 1000, hm = deux(d.getHours()) + 'h' + deux(d.getMinutes());
  if (hm === '00h00') return 'le ' + dateFr(jourIso(d));                // échange repris sans son heure
  if (s >= 0 && s < 60) return "à l'instant";
  if (s >= 0 && s < 3600) return 'il y a ' + Math.floor(s / 60) + ' min';
  if (jourIso(d) === jourIso()) return "aujourd'hui, " + hm;
  if (jourIso(d) === dansJours(-1)) return 'hier, ' + hm;
  if (jourIso(d) === dansJours(1)) return 'demain, ' + hm;
  return 'le ' + dateFr(jourIso(d)) + ', ' + hm;
}
function normTel(s) {
  const b = String(s || '').trim(); let d = b.replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 8) return '+216' + d;
  if (d.length === 11 && d.startsWith('216')) return '+' + d;
  return b.startsWith('+') || b.startsWith('00') ? '+' + d : b;
}
function telFr(t) { const m = /^\+216(\d{2})(\d{3})(\d{3})$/.exec(t); return m ? m[1] + ' ' + m[2] + ' ' + m[3] : t; }
const telValide = (t) => /^\+\d{8,15}$/.test(normTel(t));
const mailValide = (m) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m);
const lienSur = (u) => (/^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(u || '') ? u : null);
function delai(p) {
  if (p.etape !== 'À rappeler' || p.rappele_le || !p.transmis_le) return null;
  const hr = (Date.now() - new Date(p.transmis_le)) / 36e5, r = DELAI_H - hr;
  if (r > 0) return { pct: Math.max(3, hr / DELAI_H * 100), tard: false, txt: r >= 1 ? 'reste ' + Math.floor(r) + ' h pour rappeler' : "reste moins d'une heure" };
  return { pct: 100, tard: true, txt: 'en retard de ' + (-r < 24 ? Math.max(1, Math.floor(-r)) + ' h' : pluriel(Math.floor(-r / 24), 'jour', 'jours')) };
}
function jauge(p, court) { const d = delai(p); return d && h('div.delai', { cls: d.tard ? 'tard' : '' }, h('i', { 'aria-hidden': 'true' }, h('u', { w: d.pct + '%' })), h('span', { text: court ? d.txt.replace(' pour rappeler', '').replace('en retard de', 'retard') : d.txt })); }

/* ---------- messages ---------- */
function dire(texte, { action, erreur, duree } = {}) {
  const t = h('div.toast', { cls: erreur ? 'err' : '' }, h('span', { text: texte }), action && h('button', { type: 'button', text: action[0], onclick: () => { t.remove(); action[1](); } }));
  const z = $('toasts'); [...z.children].filter((x) => x.firstChild.textContent === t.firstChild.textContent).forEach((x) => x.remove()); while (z.children.length > 1) z.firstChild.remove();
  z.append(t); setTimeout(() => t.remove(), duree || (action || erreur ? 8000 : 3800));
}

/* ---------- données ---------- */
const listeDe = (id) => S.listes.find((l) => l.id === id) || { id, nom: 'Liste retirée', etat: '', segment: '' };
const enJeu = () => { const res = new Set(S.listes.filter((l) => l.etat === 'En réserve').map((l) => l.id)); return [...S.p.values()].filter((p) => p.tri === 'ok' && (p.etape !== 'À lancer' || !res.has(p.liste_id))); };
const compter = (L) => { const n = Object.fromEntries(NOMS.map((e) => [e, 0])); L.forEach((p) => n[p.etape]++); return n; };
const ranger = (r) => { if (r && r.id) S.p.set(r.id, r); };
async function toutLire(table, tri) {
  const L = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sb.from(table).select('*').order(tri).range(i, i + 999);
    if (error) throw error;
    L.push(...data); if (data.length < 1000) return L;
  }
}
async function charger() {
  const [listes, prospects, interne, evs] = await Promise.all([
    toutLire('afc_listes', 'id'), toutLire('afc_prospects', 'id'), S.med ? toutLire('afc_interne', 'prospect_id') : [],
    sb.from('afc_suivi').select('*').order('quand', { ascending: false }).limit(200).then((r) => { if (r.error) throw r.error; return r.data; })]);
  S.listes = listes.sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, 'fr'));
  S.p = new Map(prospects.map((p) => [p.id, p])); S.interne = new Map(interne.map((x) => [x.prospect_id, x]));
  S.evs = evs; S.histo.clear(); S.charge = Date.now();
}
const PANNE = "L'enregistrement n'est pas passé. Vérifiez la connexion, puis réessayez.";
async function maj(ids, patch, { message, annuler } = {}) {
  ids = [].concat(ids); if (!ids.length) return null;
  const avant = ids.map((id) => ({ ...S.p.get(id) })), faits = [];
  ids.forEach((id) => S.p.set(id, { ...S.p.get(id), ...patch })); rendre();
  try {
    for (const lot of tranches(ids, 80)) {
      const { data, error } = await sb.from('afc_prospects').update(patch).in('id', lot).select();
      if (error) throw error; faits.push(...data);
    }
    if (faits.length < ids.length) throw new Error('droits');
  } catch (e) {
    avant.forEach((p) => S.p.set(p.id, p)); faits.forEach(ranger); rendre();
    dire(e.message === 'droits' ? "Modification refusée : votre accès ne le permet pas." : PANNE, { erreur: true }); return null;
  }
  faits.forEach(ranger); ids.forEach((id) => S.histo.delete(id)); rendre(); if (S.fiche && ids.includes(S.fiche)) histoFiche(); if (!S.direct) relireFil();
  if (message) dire(message, annuler ? { action: ['Annuler', () => defaire(avant, patch)] } : {});
  return faits;
}
async function relireFil() {
  const { data } = await sb.from('afc_suivi').select('*').order('quand', { ascending: false }).order('id', { ascending: false }).limit(60);
  if (!data) return; const vus = new Set(data.map((x) => x.id)); S.evs = [...data, ...S.evs.filter((x) => !vus.has(x.id))]; if (S.vue === 'jour') rendre();
}
async function defaire(avant, patch) {
  const cles = Object.keys(patch); if (cles.includes('etape')) cles.push('transmis_le', 'rappele_le', 'souscrit_le');
  const groupes = new Map();
  avant.forEach((p) => { const v = Object.fromEntries(cles.map((k) => [k, p[k]])), k = JSON.stringify(v); if (!groupes.has(k)) groupes.set(k, [v, []]); groupes.get(k)[1].push(p.id); });
  for (const [v, ids] of groupes.values()) if (!await maj(ids, v)) return;
  dire('Changement annulé.');
}
async function noter(id, texte) {
  const { data, error } = await sb.from('afc_suivi').insert({ prospect_id: id, genre: 'note', texte }).select().single();
  if (error) { dire(PANNE, { erreur: true }); return false; }
  evenement(data, true); return true;
}
async function majInterne(id, patch) {
  const v = { prospect_id: id, motif: '', facturable: '', note: '', ...S.interne.get(id), ...patch };
  const { data, error } = await sb.from('afc_interne').upsert({ prospect_id: id, motif: v.motif, facturable: v.facturable, note: v.note }).select().single();
  if (error) { dire(PANNE, { erreur: true }); return false; }
  S.interne.set(id, data); return true;
}
function evenement(ev, demoi) {
  if (!ev || S.evs.some((x) => x.id === ev.id)) return;
  S.evs.unshift(ev); S.evs.length = Math.min(S.evs.length, 300);
  const H = S.histo.get(ev.prospect_id); if (H && !H.some((x) => x.id === ev.id)) H.unshift(ev);
  if (S.fiche === ev.prospect_id) dessinerHisto();
  if (!demoi && ev.qui !== S.moi.nom) annoncer(ev);
  if (S.vue === 'jour') rendre();
}
let annonces = [], minuterie = 0;
function annoncer(ev) {
  annonces.push(ev); clearTimeout(minuterie);
  minuterie = setTimeout(() => {
    const L = annonces; annonces = []; const p = S.p.get(L[0].prospect_id), autres = new Set(L.map((x) => x.prospect_id)).size;
    if (autres > 1) dire(L[0].qui + ' a mis à jour ' + autres + ' prospects.');
    else if (p) dire(L[0].qui + ' ' + phrase(L.find((x) => x.genre === 'etape') || L[0], nomDe(p)), { action: ['Ouvrir', () => ouvrir(p.id)] });
  }, 900);
}
function phrase(ev, nom) {
  if (ev.genre === 'etape') return 'a passé ' + nom + ' à « ' + ev.a + ' »';
  if (ev.genre === 'note') return 'a noté sur ' + nom + ' : « ' + (ev.texte.length > 140 ? ev.texte.slice(0, 137) + '…' : ev.texte) + ' »';
  return 'a complété la fiche de ' + nom + ' (' + ev.texte.split(' : ')[0].toLowerCase() + ')';
}
function ecouter() {
  sb.channel('suivi-afc')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'afc_prospects' }, (m) => { if (m.eventType === 'DELETE') S.p.delete(m.old.id); else ranger(m.new); rendre(); })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'afc_suivi' }, (m) => evenement(m.new))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'afc_listes' }, (m) => {
      S.listes = S.listes.filter((l) => l.id !== (m.new.id || m.old.id)); if (m.eventType !== 'DELETE') S.listes.push(m.new);
      S.listes.sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, 'fr')); rendre();
    }).subscribe((etat) => {
      const avant = S.direct; S.direct = etat === 'SUBSCRIBED';
      if (S.direct && !avant && Date.now() - S.charge > 15000) charger().then(rendre).catch(() => {});   // reprise après une coupure
    });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - S.charge > 120000) charger().then(rendre).catch(() => {}); });
  setInterval(() => { if (!document.hidden && S.vue !== 'prospects') rendre(); }, 60000);
}

/* ---------- étapes ---------- */
function etiquette(p, { bouton = true } = {}) {
  const e = ETAPES[p.etape];
  if (!S.ecrit || !bouton) return h('span.et', { c: e.c }, h('i'), p.etape);
  return h('button.et', { type: 'button', c: e.c, 'aria-haspopup': 'menu', 'aria-label': 'Étape : ' + p.etape + '. Changer', onclick: (ev) => { ev.stopPropagation(); menuEtape(ev.currentTarget, [p.id]); } }, h('i'), p.etape);
}
function menuEtape(ancre, ids) {
  const un = ids.length === 1 ? S.p.get(ids[0]) : null;
  const permis = un ? NOMS : ['À lancer', 'En campagne', 'A répondu', 'Intéressé', 'Pas intéressé', 'Hors cible'];
  const grp = (camp, titre) => [h('h4', { text: titre }), NOMS.filter((e) => ETAPES[e].camp === camp && permis.includes(e)).map((e) =>
    h('button', { type: 'button', role: 'menuitemradio', 'aria-checked': un && un.etape === e ? 'true' : 'false', c: ETAPES[e].c, onclick: () => { fermerMenu(); changer(ids, e); } }, h('i'), e))];
  ouvrirMenu(ancre, S.med ? [grp('med', 'Côté Medcretech'), grp('afc', 'Côté AFC')] : [grp('afc', 'Côté AFC'), grp('med', 'Rendre à Medcretech')]);
}
const sansSuite = (p, etape) => !!(p.action_le || p.action_quoi) && (['Plus tard', 'Injoignable'].includes(p.etape) || ['Pas intéressé', 'Hors cible', 'Souscrit', 'RDV fixé', 'À rappeler'].includes(etape));
function changer(ids, etape) {
  ids = [].concat(ids); const p = S.p.get(ids[0]);
  if (ids.length === 1 && p.etape === etape && !['À rappeler', 'RDV fixé', 'Plus tard'].includes(etape)) return;
  const direct = ['Pas intéressé', 'Hors cible'].includes(etape) && ETAPES[p.etape].camp === 'med';
  if (ids.length === 1 && DEMANDE.includes(etape) && !direct) return demander(p, etape);
  S.sel.clear();
  maj(ids, ids.some((id) => sansSuite(S.p.get(id), etape)) ? { etape, action_le: null, action_quoi: '' } : { etape }, { annuler: true, message: ids.length > 1 ? pluriel(ids.length, 'prospect passé', 'prospects passés') + ' à « ' + etape + ' ».' : nomDe(p) + ' : « ' + etape + ' ».' });
}

/* ---------- fenêtres ---------- */
function fenetre(grand, ...contenu) { const d = $('dlg'); d.className = grand ? 'grand' : ''; d.replaceChildren(...contenu); if (!d.open) d.showModal(); const c = d.querySelector('[autofocus]'); if (c) c.focus(); return d; }
const fermer = () => $('dlg').close();
$('dlg').addEventListener('click', (e) => { if (e.target === $('dlg')) fermer(); });
$('dlg').addEventListener('close', () => { if (!$('dlg').open) $('dlg').replaceChildren(); });
const champ = (lib, nom, type, val, plus = {}) => { const { cls, ...o } = plus; return h('label.ch', { cls }, lib, type === 'zone' ? h('textarea', { name: nom, rows: 2, value: val || '', ...o }) : h('input', { name: nom, type, value: val || '', autocomplete: 'off', ...o })); };
const datesRapides = (nom, choix) => h('div.rapide', null, choix.map(([t, n]) => h('button.btn.petit', { type: 'button', text: t, onclick: (e) => { e.target.closest('form').elements[nom].value = dansJours(n); } })));
function demander(p, etape) {
  const nom = nomDe(p), err = h('p.err', { role: 'alert' }), F = [];
  let titre, expl = '', ok, afc = ETAPES[etape].camp === 'afc', valider;
  const lire = (f, n) => (f.elements[n] ? f.elements[n].value.trim() : '');
  if (etape === 'À rappeler') {
    const nouveau = !p.transmis_le;
    titre = nouveau ? 'Transmettre ' + nom + ' à AFC' : 'Remettre ' + nom + ' dans la file de rappel'; ok = nouveau ? 'Transmettre à AFC' : 'Remettre dans la file';
    expl = nouveau ? 'AFC a 48 h pour rappeler à partir de maintenant.' : '';
    F.push(h('div.grille2', null, champ('Téléphone', 'telephone', 'tel', telFr(p.telephone), { autofocus: true, placeholder: '54 000 000' }), champ('E-mail', 'email', 'email', p.email)),
      champ('Contexte : ce qui a été demandé, ce qui est attendu', 'contexte', 'zone', p.contexte, { maxlength: 1000 }),
      h('div.grille2', null, champ('Moment préféré pour l’appel', 'creneau', 'text', p.creneau, { placeholder: 'Le matin, avant 11 h' }), champ('Montant envisagé, en dinars (facultatif)', 'montant', 'number', p.montant_simule || '', { min: 0, step: 'any' })),
      h('label.coche', null, h('input', { type: 'checkbox', name: 'accord', checked: p.accord_rappel }), h('span', { text: 'La personne accepte d’être rappelée par AFC' })));
    valider = (f) => {
      const t = lire(f, 'telephone'), m = lire(f, 'email').toLowerCase(), c = lire(f, 'contexte'), mt = lire(f, 'montant');
      if (!t && !m) return 'Il faut au moins un numéro ou un e-mail.';
      if (t && !telValide(t)) return 'Ce numéro est incomplet : 8 chiffres, ou +33… pour l’étranger.';
      if (m && !mailValide(m)) return 'Cette adresse e-mail est incomplète.';
      if (!c) return 'Ajoutez une ligne de contexte : le conseiller doit savoir ce que la personne attend.';
      if (!f.elements.accord.checked) return 'Il faut l’accord de la personne avant de la transmettre.';
      return { patch: { telephone: normTel(t), email: m, email_verifie: p.email_verifie || (!!m && m !== p.email), contexte: c, creneau: lire(f, 'creneau'), montant_simule: mt ? Number(mt) : null, accord_rappel: true }, suite: nouveau && S.med ? () => prevenir(p.id) : null };
    };
  } else if (etape === 'RDV fixé') {
    const d = p.rdv_le ? new Date(p.rdv_le) : null;
    titre = 'Rendez-vous avec ' + nom; ok = 'Enregistrer le rendez-vous';
    F.push(h('div.grille2', null, champ('Date', 'jour', 'date', d ? jourIso(d) : dansJours(1), { autofocus: true, required: true }), champ('Heure', 'heure', 'time', d ? deux(d.getHours()) + ':' + deux(d.getMinutes()) : '10:00', { required: true })), champ('Note (facultatif)', 'note', 'zone', ''));
    valider = (f) => { const x = new Date(lire(f, 'jour') + 'T' + (lire(f, 'heure') || '00:00')); return isNaN(x) ? 'Choisissez une date et une heure.' : { patch: { rdv_le: x.toISOString() }, note: lire(f, 'note') }; };
  } else if (etape === 'Plus tard') {
    titre = 'Relancer ' + nom + ' plus tard'; ok = 'Programmer la relance'; expl = 'La relance reviendra dans la vue du jour à cette date.';
    F.push(champ('Date de relance', 'jour', 'date', p.action_le || dansJours(7), { autofocus: true, required: true }), datesRapides('jour', [['Dans une semaine', 7], ['Dans un mois', 30], ['Dans trois mois', 91]]), champ('Ce qu’il faudra faire', 'quoi', 'text', p.action_quoi, { placeholder: 'Reprendre contact après la rentrée' }));
    valider = (f) => (lire(f, 'jour') ? { patch: { action_le: lire(f, 'jour'), action_quoi: lire(f, 'quoi') } } : 'Choisissez une date.');
  } else if (etape === 'Rappelé') {
    titre = nom + ' a été appelé(e)'; ok = 'Enregistrer l’appel';
    F.push(champ('Ce qui s’est dit', 'note', 'zone', '', { autofocus: true, placeholder: 'Souhaite recevoir la documentation avant de décider' }), h('div.grille2', null, champ('Suite à donner (facultatif)', 'quoi', 'text', ''), champ('Pour le', 'jour', 'date', '')));
    valider = (f) => ({ patch: { action_quoi: lire(f, 'quoi'), action_le: lire(f, 'jour') || null }, note: lire(f, 'note') });
  } else if (etape === 'Injoignable') {
    titre = nom + ' n’a pas répondu'; ok = 'Enregistrer';
    F.push(champ('Prochain essai', 'jour', 'date', dansJours(1), { autofocus: true }), datesRapides('jour', [['Demain', 1], ['Dans trois jours', 3], ['Dans une semaine', 7]]), champ('Note (facultatif)', 'note', 'zone', ''));
    valider = (f) => ({ patch: { action_le: lire(f, 'jour') || null, action_quoi: 'Rappeler' }, note: lire(f, 'note') });
  } else {
    titre = { 'Souscrit': nom + ' a ouvert son CEA', 'Pas intéressé': nom + ' n’est pas intéressé(e)', 'Hors cible': nom + ' est hors cible' }[etape]; ok = 'Enregistrer';
    F.push(champ(etape === 'Souscrit' ? 'Note (facultatif)' : 'Raison (facultatif)', 'note', 'zone', '', { autofocus: true }));
    valider = (f) => ({ patch: { action_le: null, action_quoi: '' }, note: lire(f, 'note') });
  }
  const b = h('button.btn', { type: 'submit', cls: afc ? 'afc' : 'fort', text: ok });
  fenetre(false, h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); const r = valider(e.target); if (typeof r === 'string') { err.textContent = r; return; }
    b.disabled = true; fermer();
    const f = await maj(p.id, { ...(sansSuite(p, etape) ? { action_le: null, action_quoi: '' } : {}), ...r.patch, etape }, { annuler: !r.suite, message: r.suite ? null : nom + ' : « ' + etape + ' ».' });
    if (f && r.note) await noter(p.id, r.note);
    if (f && r.suite) r.suite();
  } }, h('h2', { text: titre }), expl && h('p.expl', { text: expl }), F, err, h('div.fin', null, h('button.btn', { type: 'button', text: 'Fermer', onclick: fermer }), b)));
}
const lienFiche = (id) => location.origin + location.pathname + '#p-' + id;
function prevenir(id) {
  const p = S.p.get(id), nom = nomDe(p);
  const t = 'Bonjour, un nouveau lead CEA est à rappeler : ' + nom + (p.fonction ? ', ' + p.fonction : '') + '.\nLe numéro et le contexte sont dans le suivi : ' + lienFiche(id);
  fenetre(false, h('div.f', null, h('h2', { text: nom + ' est dans la file de rappel d’AFC' }), h('p.expl', { text: 'Pour prévenir le conseiller, le message est prêt. Le numéro reste dans le suivi, il n’est pas dans le message.' }), h('div.mess', { text: t }),
    h('div.fin', null, h('button.btn.gauche', { type: 'button', text: 'Fermer', onclick: fermer }), boutonCopier('Copier', t),
      h('a.btn', { href: 'mailto:?subject=' + encodeURIComponent('Lead CEA, ' + nom + (p.montant_simule ? ', ' + p.montant_simule + ' DT' : '')) + '&body=' + encodeURIComponent(t), text: 'E-mail' }),
      h('a.btn.fort', { href: 'https://wa.me/?text=' + encodeURIComponent(t), target: '_blank', rel: 'noopener', text: 'WhatsApp' }))));
}
function boutonCopier(lib, texte, cls) {
  return h('button.btn', { type: 'button', text: lib, cls, onclick: (e) => { const b = e.currentTarget; navigator.clipboard.writeText(texte).then(() => { b.textContent = 'Copié'; setTimeout(() => { b.textContent = lib; }, 1600); }, () => dire('Copie impossible : sélectionnez le texte à la main.', { erreur: true })); } });
}

/* ---------- menu flottant ---------- */
let ancreMenu = null;
function ouvrirMenu(ancre, contenu) {
  if (ancreMenu === ancre) return fermerMenu();
  fermerMenu(); ancreMenu = ancre; ancre.setAttribute('aria-expanded', 'true');
  const m = $('menu'), dansDlg = ancre.closest('dialog'); (dansDlg || document.body).append(m); m.replaceChildren(...[contenu].flat(Infinity).filter(Boolean)); m.hidden = false;
  const r = ancre.getBoundingClientRect(), fixe = !!ancre.closest('#fiche, .tete, .lot, dialog');
  m.style.position = fixe ? 'fixed' : 'absolute';
  const dy = fixe ? 0 : scrollY, L = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 10)), H = m.offsetHeight;
  m.style.left = L + 'px'; m.style.top = (r.bottom + H + 8 > innerHeight && r.top > H + 8 ? r.top - H - 5 : Math.max(8, Math.min(r.bottom + 5, innerHeight - H - 8))) + dy + 'px';
  const b = m.querySelector('[aria-checked=true]') || m.querySelector('button, a'); if (b) b.focus({ preventScroll: true });
}
function fermerMenu() { const m = $('menu'); if (m.hidden) return; m.hidden = true; if (ancreMenu) { ancreMenu.setAttribute('aria-expanded', 'false'); if (m.contains(document.activeElement)) ancreMenu.focus({ preventScroll: true }); } ancreMenu = null; }
document.addEventListener('pointerdown', (e) => { if (!$('menu').hidden && !$('menu').contains(e.target) && !(ancreMenu && ancreMenu.contains(e.target))) fermerMenu(); });
$('menu').addEventListener('keydown', (e) => {
  const L = [...$('menu').querySelectorAll('button, a')], i = L.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); L[(i + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length].focus(); }
  if (e.key === 'Escape') { e.stopPropagation(); fermerMenu(); }
});

/* ---------- vue du jour ---------- */
const nomBouton = (p) => h('button.nomb', { type: 'button', text: nomDe(p), onclick: (e) => { e.stopPropagation(); ouvrir(p.id); } });
const parDate = (k) => (a, b) => String(a[k] || '9').localeCompare(String(b[k] || '9'));
function ligne(p, actes, plus) {
  return h('div.ligne', { onclick: () => ouvrir(p.id) }, h('div.qui', null, nomBouton(p), h('span', { text: [p.fonction, p.societe].filter(Boolean).join(', ') })),
    actes && S.ecrit && h('div.act', { onclick: (e) => e.stopPropagation() }, actes), plus, p.contexte && h('div.ctx', { text: p.contexte }), suite(p), jauge(p));
}
function suite(p) { if (!p.action_le && !p.action_quoi) return null; const du = p.action_le && p.action_le <= jourIso(); return h('div.ctx.suivante', { cls: du ? 'due' : '', text: (p.action_quoi || 'À relancer') + (p.action_le ? (du ? ', prévu le ' : ' le ') + dateFr(p.action_le) : '') }); }
const passe = (p) => !!p.rdv_le && new Date(p.rdv_le) < Date.now() - 36e5;
const bt = (t, f, cls) => h('button.btn.petit', { type: 'button', text: t, cls, onclick: f });
function file(titre, L, faire, max = 6) {
  if (!L.length) return null; const n = S.deplie.has(titre) ? L.length : max;
  return h('section.file', null, h('h3', null, titre, h('em', { text: String(L.length) })), L.slice(0, n).map(faire), L.length > n && h('button.lien', { type: 'button', text: 'Voir les ' + (L.length - n) + ' autres', onclick: () => { S.deplie.add(titre); rendre(); } }));
}
function numero(p) { return p.telephone && h('div.tel', null, h('a', { href: 'tel:' + p.telephone, onclick: (e) => e.stopPropagation(), text: telFr(p.telephone) }), p.creneau ? ', ' + p.creneau : ''); }
function vueJour() {
  const P = enJeu(), n = compter(P), auj = jourIso(), de = (e) => P.filter((p) => p.etape === e);
  const joignable = (p) => p.telephone || (p.email && p.email_verifie);
  const interet = de('Intéressé'), aTrans = interet.filter(joignable), sansNum = interet.filter((p) => !joignable(p)).sort(parDate('action_le'));
  const rep = de('A répondu'), plusT = de('Plus tard'), dues = plusT.filter((p) => p.action_le && p.action_le <= auj).sort(parDate('action_le')), sansDate = plusT.filter((p) => !p.action_le);
  const aRap = de('À rappeler').sort(parDate('transmis_le')), tard = aRap.filter((p) => (delai(p) || {}).tard), rdv = de('RDV fixé').sort(parDate('rdv_le'));
  const inj = de('Injoignable').sort(parDate('action_le')), rappeles = de('Rappelé').sort(parDate('action_le'));
  const transmis = P.filter((p) => p.transmis_le), traites = transmis.filter((p) => p.rappele_le), atemps = traites.filter((p) => new Date(p.rappele_le) - new Date(p.transmis_le) <= DELAI_H * 36e5);

  const B = [];
  if (S.med) {
    if (aTrans.length === 1) B.push(nomDe(aTrans[0]) + ' a laissé ses coordonnées : il reste à prévenir AFC.');
    else if (aTrans.length) B.push(aTrans.length + ' prospects ont laissé leurs coordonnées : il reste à les transmettre à AFC.');
    if (tard.length) B.push(pluriel(tard.length, 'lead attend', 'leads attendent') + ' un rappel d’AFC depuis plus de 48 h.');
    if (dues.length) B.push(pluriel(dues.length, 'relance prévue', 'relances prévues') + ' aujourd’hui.');
    if (!B.length) B.push(sansNum.length ? pluriel(sansNum.length, 'personne intéressée n’a', 'personnes intéressées n’ont') + ' pas encore donné de numéro.' : 'Rien d’urgent pour l’instant.');
  } else {
    const rdvJour = rdv.filter((p) => p.rdv_le && jourIso(new Date(p.rdv_le)) === auj).length, suites = [...inj, ...rappeles].filter((p) => p.action_le && p.action_le <= auj).length;
    if (aRap.length) B.push(pluriel(aRap.length, 'lead à rappeler', 'leads à rappeler') + (tard.length ? ', dont ' + tard.length + ' depuis plus de 48 h.' : '.'));
    if (rdvJour) B.push(rdvJour + ' rendez-vous aujourd’hui.');
    if (suites) B.push(pluriel(suites, 'relance prévue', 'relances prévues') + ' aujourd’hui.');
    if (!B.length) B.push('Aucun lead à rappeler pour l’instant.');
  }

  S.ordreFiche = (S.med ? [aTrans, dues, sansNum, rep, sansDate, aRap, rdv, inj, rappeles] : [aRap, rdv, inj, rappeles, interet]).flat().map((p) => p.id);
  const pas = (e, lib, petit) => h('button', { type: 'button', onclick: () => allerEtape(e) }, h('b', { text: nf(n[e]) }), h('span', { text: lib }), petit && h('small', { text: petit }));
  const colMed = h('section.cote', null, h('h2', { text: S.med ? 'À faire chez Medcretech' : 'En préparation chez Medcretech' }),
    S.med ? [
      file('À transmettre à AFC', aTrans, (p) => ligne(p, bt('Transmettre', () => changer(p.id, 'À rappeler'), 'afc'), numero(p))),
      file('Relances du jour', dues, (p) => ligne(p, [bt('Intéressé', () => changer(p.id, 'Intéressé')), bt('Reporter', () => demander(p, 'Plus tard'))])),
      file('Intéressés, numéro à obtenir', sansNum, (p) => ligne(p, bt('Ajouter le numéro', () => demander(p, 'À rappeler')))),
      file('Ont répondu, à qualifier', rep, (p) => ligne(p, [bt('Intéressé', () => changer(p.id, 'Intéressé')), bt('Pas intéressé', () => changer(p.id, 'Pas intéressé'))])),
      file('À relancer, date à choisir', sansDate, (p) => ligne(p, bt('Choisir une date', () => demander(p, 'Plus tard')))),
      !(aTrans.length + dues.length + sansNum.length + rep.length + sansDate.length) && h('p.rien', { text: 'Aucune réponse en attente. Les prochaines arriveront avec l’import de l’export Waalaxy, dans Listes.' })
    ] : [file('Intéressés, bientôt transmis', interet, (p) => ligne(p, null)), !interet.length && h('p.rien', { text: 'Aucun prospect intéressé en attente de numéro.' })]);
  const outilsAfc = (p) => (S.med ? null : [bt('Rappelé', () => changer(p.id, 'Rappelé'), 'afc'), bt('RDV fixé', () => changer(p.id, 'RDV fixé')), bt('Injoignable', () => changer(p.id, 'Injoignable'))]);
  const colAfc = h('section.cote.afc', null, h('h2', { text: S.med ? 'Chez AFC' : 'À faire chez AFC' }),
    file('À rappeler', aRap, (p) => ligne(p, outilsAfc(p), numero(p))),
    file('Rendez-vous', rdv, (p) => ligne(p, S.med ? null : [bt('Souscrit', () => changer(p.id, 'Souscrit'), 'afc'), bt('Déplacer', () => demander(p, 'RDV fixé'))], [h('div.tel', { cls: passe(p) ? 'due' : '', text: !p.rdv_le ? 'Date à préciser' : passe(p) ? 'Rendez-vous passé, ' + moment(p.rdv_le) + ' : suite à noter' : moment(p.rdv_le) }), numero(p)])),
    file('À retenter', inj, (p) => ligne(p, outilsAfc(p), numero(p))),
    file('Rappelés, suite à donner', rappeles, (p) => ligne(p, S.med ? null : [bt('RDV fixé', () => changer(p.id, 'RDV fixé'), 'afc'), bt('Souscrit', () => changer(p.id, 'Souscrit'))], numero(p))),
    !(aRap.length + rdv.length + inj.length + rappeles.length) && h('p.rien', { text: S.med ? 'Aucun lead transmis pour l’instant. Dès qu’un prospect donne son numéro, « Transmettre » le place ici avec un délai de rappel de 48 h.' : 'Les leads transmis par Medcretech s’affichent ici, avec le numéro, le contexte et le temps restant pour rappeler.' }));

  return [h('div.accueil', null, h('h1', null, 'Bonjour ' + (S.moi.nom.split(/[\s@]/)[0] === 'M.' ? S.moi.nom : S.moi.nom.split(/[\s@]/)[0]) + '. ', h('b', { text: B.join(' ') }))),
    h('div.relais', { cls: S.med ? '' : 'pour-afc' },
      h('div.camp.med', null, h('h2', { text: 'Medcretech prospecte' }), h('div.pas', null, pas('En campagne', 'En campagne'), pas('A répondu', 'Ont répondu'), pas('Intéressé', 'Intéressés', aTrans.length ? aTrans.length + ' avec numéro' : ''))),
      h('div.camp.afc', null, h('h2', { text: 'AFC rappelle' }), h('div.pas', null, pas('À rappeler', 'À rappeler', tard.length ? tard.length + ' en retard' : ''), pas('Rappelé', 'Rappelés'), pas('RDV fixé', 'Rendez-vous'), pas('Souscrit', 'Souscrits')))),
    h('div.apres', null, h('span', null, 'Transmis à AFC depuis le début : ', h('b', { text: String(transmis.length) })), traites.length > 0 && h('span', null, 'Rappelés sous 48 h : ', h('b', { text: atemps.length + ' sur ' + traites.length })),
      h('span', null, 'Pas intéressés : ', h('b', { text: String(n['Pas intéressé']) })), n['Plus tard'] > 0 && h('span', null, 'À relancer plus tard : ', h('b', { text: String(n['Plus tard']) })), n['À lancer'] > 0 && h('span', null, 'Pas encore contactés : ', h('b', { text: String(n['À lancer']) }))),
    h('div.deux', null, S.med ? [colMed, colAfc] : [colAfc, colMed]), filActivite()];
}
function filActivite() {
  const G = [];
  for (const ev of S.evs) {
    const p = S.p.get(ev.prospect_id), d = G[G.length - 1]; if (!p) continue;
    if (d && d.ev.genre === 'etape' && ev.genre === 'etape' && d.ev.qui === ev.qui && d.ev.a === ev.a && new Date(d.fin) - new Date(ev.quand) < 6e5) { d.ids.add(ev.prospect_id); d.fin = ev.quand; continue; }
    if (G.length === 12) break; G.push({ ev, p, ids: new Set([ev.prospect_id]), fin: ev.quand });
  }
  if (!G.length) return null;
  return h('section.fil', null, h('h2', { text: 'Ce qui a bougé' }), G.map(({ ev, p, ids }) => {
    const nom = h('button', { type: 'button', text: nomDe(p), onclick: () => ouvrir(p.id) }), q = ev.qui || 'Medcretech';
    const T = ids.size > 1 ? [q + ' a passé ' + ids.size + ' prospects à « ' + ev.a + ' »'] : ev.genre === 'etape' ? [q + ' a passé ', nom, ' à « ' + ev.a + ' »'] : ev.genre === 'note' ? [q + ' a noté sur ', nom, ' : « ' + ev.texte + ' »'] : [nom, ' : ' + ev.texte.charAt(0).toLowerCase() + ev.texte.slice(1) + ' (' + q + ')'];
    return h('div.ev', null, h('time', { text: moment(ev.quand) }), h('div', null, T));
  }));
}
function allerEtape(e) { S.f = { ...S.f, etape: e, liste: '', zone: '', contact: '', tri: 'ok', q: '' }; $('q').value = ''; aller('prospects'); }

/* ---------- prospects ---------- */
const GT = ['Tunis', 'Ariana', 'Ben Arous', 'La Manouba'];
function selection() {
  const f = S.f, mots = sans(f.q).split(/\s+/).filter(Boolean), res = new Set(S.listes.filter((l) => l.etat === 'En réserve').map((l) => l.id));
  const texte = (p) => !mots.length || mots.every((m) => (p._t = p._t || sans([p.prenom, p.nom, p.fonction, p.titre, p.societe, p.telephone, p.email, p.zone].join(' '))).includes(m));
  const base = [...S.p.values()].filter((p) => p.tri === f.tri && texte(p));
  const liste = base.filter((p) => (f.liste ? p.liste_id === f.liste : !res.has(p.liste_id)));
  const tamis = liste.filter((p) => (!f.zone || (f.zone === 'Grand Tunis' ? GT.includes(p.zone) : p.zone === f.zone)) && (!f.contact || (f.contact === 'tel' ? p.telephone : f.contact === 'mail' ? p.email : !p.telephone && !p.email)));
  const L = tamis.filter((p) => !f.etape || p.etape === f.etape), nom = (a, b) => nomDe(a).localeCompare(nomDe(b), 'fr');
  L.sort({ priorite: (a, b) => ETAPES[a.etape].rang - ETAPES[b.etape].rang || String(b.dernier_echange || '').localeCompare(String(a.dernier_echange || '')) || nom(a, b),
    mouvement: (a, b) => String(b.modifie_le).localeCompare(String(a.modifie_le)) || nom(a, b), nom, societe: (a, b) => (a.societe || 'zzz').localeCompare(b.societe || 'zzz', 'fr') || nom(a, b) }[f.ordre]);
  return { base, liste, tamis, L };
}
const filtre = (patch) => { S.f = { ...S.f, ...patch }; S.nb = 60; S.sel.clear(); rendre(); };
function vueProspects() {
  const { base, liste, tamis, L } = selection(), f = S.f, n = compter(tamis), cur = f.liste ? listeDe(f.liste) : null; S.ordreFiche = L.map((p) => p.id);
  const parListe = (id) => base.filter((p) => p.liste_id === id).length, res = (l) => l.etat === 'En réserve';
  const attente = S.med ? [...S.p.values()].filter((p) => p.tri === 'a_verifier' && (f.liste ? p.liste_id === f.liste : !res(listeDe(p.liste_id)))).length : 0;
  const retires = S.med ? [...S.p.values()].filter((p) => p.tri === 'retire' && (!f.liste || p.liste_id === f.liste)).length : 0;
  const zones = [...new Set(liste.map((p) => p.zone).filter((z) => z && !GT.includes(z)))].sort((a, b) => a.localeCompare(b, 'fr'));
  const gerer = S.ecrit && S.med, opt = (v, t, c) => h('option', { value: v, text: t, selected: c === v });
  const V = L.slice(0, S.nb), coches = V.filter((p) => S.sel.has(p.id)).length;
  return [
    h('div.haut', null, h('h1', null, h('b', { text: nf(L.length) }), ' ' + (L.length > 1 ? 'prospects' : 'prospect') + (f.tri === 'a_verifier' ? ' à trier' : f.tri === 'retire' ? (L.length > 1 ? ' retirés' : ' retiré') : '') + (cur ? ', ' + cur.nom : '') + (f.q ? ', recherche « ' + f.q + ' »' : '')),
      gerer && h('button.btn', { type: 'button', text: 'Ajouter un prospect', onclick: () => ajouter() }), gerer && h('button.btn', { type: 'button', text: 'Importer', onclick: () => importer() }), h('button.btn', { type: 'button', text: 'Exporter', onclick: () => exporter(L) })),
    h('div.puces', { role: 'group', 'aria-label': 'Listes' }, h('button.puce', { type: 'button', 'aria-pressed': String(!f.liste), onclick: () => filtre({ liste: '' }) }, 'Toutes les listes', h('em', { text: nf(base.filter((p) => !res(listeDe(p.liste_id))).length) })),
      S.listes.map((l) => h('button.puce', { type: 'button', cls: res(l) ? 'res' : '', 'aria-pressed': String(f.liste === l.id), onclick: () => filtre({ liste: l.id }) }, l.nom, h('em', { text: nf(parListe(l.id)) })))),
    f.tri === 'ok' && attente > 0 && h('div.avis', null, h('span', null, h('b', { text: pluriel(attente, 'profil à trier', 'profils à trier') }), ' avant le lancement : fonction ou situation à vérifier. AFC ne les voit pas.'), h('button.lien', { type: 'button', text: 'Les trier', onclick: () => filtre({ tri: 'a_verifier', etape: '' }) })),
    f.tri !== 'ok' && h('div.avis', null, h('span', { text: f.tri === 'a_verifier' ? 'Garder remet le profil dans la liste, visible par AFC. Retirer le sort de la liste, sans l’effacer.' : 'Ces profils ne sont plus dans les listes. AFC ne les voit pas.' }), h('button.lien', { type: 'button', text: 'Revenir à la liste', onclick: () => filtre({ tri: 'ok' }) })),
    h('div.filtres', null,
      h('div.etapes', { role: 'group', 'aria-label': 'Étapes' }, h('button', { type: 'button', 'aria-pressed': String(!f.etape), onclick: () => filtre({ etape: '' }) }, 'Toutes ' + nf(tamis.length)),
        NOMS.filter((e) => n[e] || f.etape === e).map((e) => h('button', { type: 'button', c: ETAPES[e].c, 'aria-pressed': String(f.etape === e), onclick: () => filtre({ etape: f.etape === e ? '' : e }) }, h('i'), e + ' ' + nf(n[e])))),
      h('div.outils', null,
        h('select', { 'aria-label': 'Zone', onchange: (e) => filtre({ zone: e.target.value }) }, opt('', 'Toutes les zones', f.zone), opt('Grand Tunis', 'Grand Tunis', f.zone), zones.map((z) => opt(z, z, f.zone))),
        h('select', { 'aria-label': 'Coordonnées', onchange: (e) => filtre({ contact: e.target.value }) }, opt('', 'Toutes coordonnées', f.contact), opt('tel', 'Avec numéro', f.contact), opt('mail', 'Avec e-mail', f.contact), opt('rien', 'Sans coordonnées', f.contact)),
        h('select', { 'aria-label': 'Trier par', onchange: (e) => filtre({ ordre: e.target.value }) }, opt('priorite', 'Par priorité', f.ordre), opt('mouvement', 'Derniers modifiés', f.ordre), opt('nom', 'Par nom', f.ordre), opt('societe', 'Par société', f.ordre)))),
    !L.length ? h('div.tab', null, h('div.vide', null, h('b', { text: 'Aucun prospect ne correspond' }), h('button.lien', { type: 'button', text: 'Effacer les filtres', onclick: () => { $('q').value = ''; filtre({ etape: '', zone: '', contact: '', q: '', liste: '', tri: 'ok' }); } }))) :
    h('div.tab', { cls: f.tri === 'ok' ? '' : 'atrier' }, h('table', null, h('thead', null, h('tr', null, gerer && h('th.co', null, h('input', { type: 'checkbox', 'aria-label': 'Tout sélectionner', checked: coches === V.length, indeterminate: coches > 0 && coches < V.length, onchange: (e) => { V.forEach((p) => (e.target.checked ? S.sel.add(p.id) : S.sel.delete(p.id))); rendre(); } })),
      h('th', { text: 'Prospect' }), h('th.soc', { text: 'Société' }), h('th.ets', { text: 'Étape' }), h('th.num', { text: 'Téléphone' }), h('th.suite', { text: f.tri === 'ok' ? 'Contexte et suite' : 'Raison' }), f.tri !== 'ok' && gerer && h('th.act', { 'aria-label': 'Décision' }))),
      h('tbody', null, V.map((p) => rang(p, gerer)))),
      L.length > S.nb && h('button.plus', { type: 'button', text: 'Afficher ' + Math.min(60, L.length - S.nb) + ' prospects de plus, sur ' + (L.length - S.nb), onclick: () => { S.nb += 60; rendre(); } })),
    f.tri === 'ok' && retires > 0 && h('p', null, h('button.lien', { type: 'button', text: 'Voir ' + pluriel(retires, 'profil retiré', 'profils retirés'), onclick: () => filtre({ tri: 'retire', etape: '' }) })),
    gerer && S.sel.size > 0 && barreLot()];
}
function suiteDe(p) {
  if (p.tri !== 'ok') return (S.interne.get(p.id) || {}).motif || '';
  const a = p.etape === 'RDV fixé' && p.rdv_le ? 'Rendez-vous ' + moment(p.rdv_le) : p.action_le ? (p.action_quoi || 'Relancer') + ' le ' + dateFr(p.action_le) : p.action_quoi;
  return [a, p.contexte].filter(Boolean).join('. ');
}
function rang(p, gerer) {
  const s = suiteDe(p), L = !S.f.liste && p.tri === 'ok';
  return h('tr', { cls: S.fiche === p.id ? 'ouvert' : '', onclick: (e) => { if (!e.target.closest('a, button, input')) ouvrir(p.id); } },
    gerer && h('td.co', null, h('input', { type: 'checkbox', 'aria-label': 'Sélectionner ' + nomDe(p), checked: S.sel.has(p.id), onchange: (e) => { e.target.checked ? S.sel.add(p.id) : S.sel.delete(p.id); rendre(); } })),
    h('td.nom', null, nomBouton(p), h('span', { text: p.fonction || p.titre, title: p.fonction || p.titre })),
    h('td.soc', null, p.societe && h('b', { text: p.societe, title: p.societe }), h('small', { text: L ? listeDe(p.liste_id).nom : p.zone })), h('td.ets', null, etiquette(p)),
    h('td.num', null, p.telephone && h('a', { href: 'tel:' + p.telephone, text: telFr(p.telephone) })), h('td.suite', null, s && h('span', { text: s, title: s })),
    p.tri !== 'ok' && gerer && h('td.act', null, bt(p.tri === 'retire' ? 'Remettre' : 'Garder', () => trier([p.id], 'ok')), ' ', p.tri !== 'retire' && bt('Retirer', () => trier([p.id], 'retire'))));
}
function trier(ids, tri) { S.sel.clear(); maj(ids, { tri }, { annuler: true, message: tri === 'ok' ? pluriel(ids.length, 'profil gardé', 'profils gardés') + ', visible par AFC si la liste l’est.' : pluriel(ids.length, 'profil retiré', 'profils retirés') + ' de la liste.' }); }
function barreLot() {
  const ids = [...S.sel], f = S.f;
  return h('div.lot', { role: 'region', 'aria-label': 'Actions sur la sélection' }, h('b', { text: pluriel(ids.length, 'sélectionné', 'sélectionnés') }),
    f.tri === 'ok' ? [h('button.btn.petit', { type: 'button', text: 'Changer l’étape', 'aria-haspopup': 'menu', onclick: (e) => menuEtape(e.currentTarget, ids) }),
      h('button.btn.petit', { type: 'button', text: 'Changer de liste', 'aria-haspopup': 'menu', onclick: (e) => ouvrirMenu(e.currentTarget, S.listes.map((l) => h('button', { type: 'button', text: l.nom, onclick: () => { fermerMenu(); S.sel.clear(); maj(ids, { liste_id: l.id }, { annuler: true, message: pluriel(ids.length, 'prospect déplacé', 'prospects déplacés') + ' vers « ' + l.nom + ' ».' }); } }))) }),
      bt('Retirer', () => trier(ids, 'retire'))] : [bt(f.tri === 'retire' ? 'Remettre' : 'Garder', () => trier(ids, 'ok')), f.tri !== 'retire' && bt('Retirer', () => trier(ids, 'retire'))],
    bt('Exporter', () => exporter(ids.map((i) => S.p.get(i)))), h('button.lien', { type: 'button', text: 'Désélectionner', onclick: () => { S.sel.clear(); rendre(); } }));
}

/* ---------- pipeline ---------- */
let prise = null;
function vuePipeline() {
  const P = enJeu().filter((p) => !S.pipeListe || p.liste_id === S.pipeListe), cols = ['A répondu', 'Intéressé', 'À rappeler', 'Rappelé', 'RDV fixé', 'Souscrit'], sorties = ['Plus tard', 'Pas intéressé', 'Injoignable', 'Hors cible'];
  const cible = (e) => ({ ondragover: (ev) => { if (prise) { ev.preventDefault(); ev.currentTarget.classList.add('cible'); } }, ondragleave: (ev) => ev.currentTarget.classList.remove('cible'),
    ondrop: (ev) => { ev.preventDefault(); ev.currentTarget.classList.remove('cible'); const id = prise; prise = null; if (id && S.p.get(id).etape !== e) changer(id, e); } });
  const tri = { 'À rappeler': 'transmis_le', 'RDV fixé': 'rdv_le' };
  const carte = (p) => h('article.carte', { draggable: S.ecrit ? 'true' : null, tabindex: 0, onclick: (e) => { if (!e.target.closest('a, button')) ouvrir(p.id); }, onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) ouvrir(p.id); },
    ondragstart: (e) => { prise = p.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', nomDe(p)); e.currentTarget.classList.add('prise'); }, ondragend: (e) => { prise = null; e.currentTarget.classList.remove('prise'); } },
    h('b', { text: nomDe(p) }), h('span', { text: p.societe || p.fonction }), p.telephone && h('span.tel', { text: telFr(p.telephone) }), p.etape === 'RDV fixé' && p.rdv_le && h('span.tel', { text: moment(p.rdv_le) }), p.contexte && h('p', { text: p.contexte }), jauge(p, true));
  const col = (e, max) => { const L = P.filter((p) => p.etape === e).sort(tri[e] ? parDate(tri[e]) : (a, b) => String(b.modifie_le).localeCompare(String(a.modifie_le)));
    return h('section.col', { cls: ETAPES[e].camp === 'afc' ? 'afc' : '', c: ETAPES[e].c, ...cible(e) }, h('h3', null, e, h('span', { text: String(L.length) })), L.slice(0, max).map(carte), L.length > max && h('button.lien', { type: 'button', text: 'Voir les ' + L.length, onclick: () => allerEtape(e) }), !L.length && h('p.rien', { text: S.ecrit ? 'Déposez une carte ici.' : 'Vide.' })); };
  S.ordreFiche = [...cols, ...sorties].flatMap((e) => P.filter((p) => p.etape === e).map((p) => p.id));
  return [h('div.haut', null, h('h1', { text: 'Qui en est où' }), h('div.outils', null, h('select', { 'aria-label': 'Liste', onchange: (e) => { S.pipeListe = e.target.value; rendre(); } }, h('option', { value: '', text: 'Toutes les listes' }), S.listes.filter((l) => l.etat !== 'En réserve').map((l) => h('option', { value: l.id, text: l.nom, selected: S.pipeListe === l.id }))))),
    h('div.kan', null, h('h2.grp', { text: 'Medcretech prospecte' }), h('h2.grp.afc', { text: 'AFC rappelle' }), cols.map((e) => col(e, 40))),
    h('h2.sorties', { text: 'Sortis du parcours, ou à reprendre' }), h('div.kan.quatre', null, sorties.map((e) => col(e, 3)))];
}

/* ---------- listes ---------- */
function vueListes() {
  const gerer = S.ecrit && S.med, tous = [...S.p.values()];
  return [h('div.haut', null, h('h1', { text: 'Listes de prospection' }), gerer && h('button.btn', { type: 'button', text: 'Importer un export Waalaxy', onclick: () => importer() }), gerer && h('button.btn.fort', { type: 'button', text: 'Nouvelle liste', onclick: () => modifierListe(null) })),
    S.listes.map((l) => {
      const L = tous.filter((p) => p.liste_id === l.id), ok = L.filter((p) => p.tri === 'ok'), av = L.filter((p) => p.tri === 'a_verifier').length, n = compter(ok);
      const G = [['À lancer', ['À lancer']], ['En campagne', ['En campagne']], ['Ont répondu', ['A répondu']], ['Intéressés', ['Intéressé']], ['À relancer', ['Plus tard']], ['Chez AFC', ['À rappeler', 'Rappelé', 'RDV fixé', 'Injoignable']], ['Souscrits', ['Souscrit']], ['Sortis', ['Pas intéressé', 'Hors cible']]]
        .map(([t, E]) => ({ t, n: E.reduce((a, e) => a + n[e], 0), c: t === 'Chez AFC' ? '#9E052B' : ETAPES[E[0]].c })).filter((g) => g.n);
      return h('article.liste', null,
        h('div', null, h('h2', { text: l.nom }), h('p.sous', null, h('span.etat', { cls: l.etat === 'En cours' ? 'cours' : '', text: l.etat }), l.lancee_le ? ' depuis le ' + dateFr(l.lancee_le) : '', S.med && !l.visible_afc ? ', masquée pour AFC' : ''), l.note && h('p.sous', { text: l.note })),
        h('div.mil', null, h('div.tot', null, String(ok.length), h('small', { text: (ok.length > 1 ? 'prospects' : 'prospect') + (av ? ', et ' + av + ' à trier' : '') })), h('div.barre', { role: 'img', 'aria-label': G.map((g) => g.t + ' : ' + g.n).join(', ') }, G.map((g) => h('i', { c: g.c, flex: g.n + ' 1 0', title: g.t + ' : ' + g.n }))), h('div.leg', null, G.map((g) => h('span', { c: g.c }, h('i'), g.t + ' ' + g.n)))),
        h('div.btns', null, h('button.btn', { type: 'button', text: 'Ouvrir', onclick: () => { S.f = { ...S.f, liste: l.id, etape: '', tri: 'ok', q: '', zone: '', contact: '' }; $('q').value = ''; aller('prospects'); } }),
          gerer && av > 0 && h('button.btn', { type: 'button', text: 'Trier', onclick: () => { S.f = { ...S.f, liste: l.id, etape: '', tri: 'a_verifier', q: '', zone: '', contact: '' }; aller('prospects'); } }),
          gerer && l.etat === 'À lancer' && ok.length > 0 && h('button.btn.fort', { type: 'button', text: 'Lancer', onclick: () => lancer(l, ok.filter((p) => p.etape === 'À lancer'), av) }),
          gerer && h('button.btn', { type: 'button', text: 'Modifier', onclick: () => modifierListe(l) })));
    })];
}
function lancer(l, L, av) {
  fenetre(false, h('div.f', null, h('h2', { text: 'Lancer « ' + l.nom + ' »' }), h('p', { text: pluriel(L.length, 'prospect passera', 'prospects passeront') + ' à « En campagne ». Rien ne part sur LinkedIn : la séquence se lance dans Waalaxy, comme d’habitude.' }), av > 0 && h('p', null, h('b', { text: pluriel(av, 'profil reste', 'profils restent') + ' à trier' }), ' : ils ne seront pas concernés.'),
    h('div.fin', null, h('button.btn', { type: 'button', text: 'Fermer', onclick: fermer }), h('button.btn.fort', { type: 'button', text: 'Passer en campagne', onclick: async () => { fermer(); const { data, error } = await sb.from('afc_listes').update({ etat: 'En cours', lancee_le: jourIso() }).eq('id', l.id).select().single(); if (error) return dire(PANNE, { erreur: true }); Object.assign(l, data); await maj(L.map((p) => p.id), { etape: 'En campagne' }, { message: 'Campagne « ' + l.nom + ' » en cours.' }); } }))));
}
const slug = (s) => sans(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'liste';
function modifierListe(l) {
  const err = h('p.err', { role: 'alert' });
  fenetre(false, h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); const f = e.target.elements, nom = f.nom.value.trim(); if (!nom) { err.textContent = 'Donnez un nom à la liste.'; return; }
    const v = { nom, segment: f.segment.value.trim(), etat: f.etat.value, lancee_le: f.lancee.value || null, note: f.note.value.trim(), visible_afc: f.visible.checked };
    let id = l && l.id; if (!l) { id = slug(nom); while (S.listes.some((x) => x.id === id)) id += '-2'; v.id = id; v.ordre = Math.max(0, ...S.listes.filter((x) => x.etat !== 'En réserve').map((x) => x.ordre)) + 1; }
    const q = l ? sb.from('afc_listes').update(v).eq('id', id) : sb.from('afc_listes').insert(v), { data, error } = await q.select().single();
    if (error) { err.textContent = PANNE; return; }
    if (l) Object.assign(l, data); else if (!S.listes.some((x) => x.id === data.id)) S.listes.push(data);
    S.listes.sort((a, b) => a.ordre - b.ordre); fermer(); rendre(); dire(l ? 'Liste modifiée.' : 'Liste créée. Ajoutez-y des prospects avec « Importer ».');
  } }, h('h2', { text: l ? 'Modifier la liste' : 'Nouvelle liste' }), champ('Nom', 'nom', 'text', l && l.nom, { autofocus: true, maxlength: 120, placeholder: 'Médecins, Grand Tunis' }), h('div.grille2', null, champ('Segment', 'segment', 'text', l && l.segment, { placeholder: 'Médecins' }),
    h('label.ch', null, 'État', h('select', { name: 'etat' }, ['À lancer', 'En cours', 'Terminée', 'En réserve'].map((x) => h('option', { text: x, value: x, selected: l ? l.etat === x : x === 'À lancer' }))))), champ('Date de lancement', 'lancee', 'date', l && l.lancee_le), champ('Note', 'note', 'zone', l && l.note, { maxlength: 500 }),
    h('label.coche', null, h('input', { type: 'checkbox', name: 'visible', checked: l ? l.visible_afc : true }), h('span', { text: 'AFC voit cette liste' })), err, h('div.fin', null, h('button.btn', { type: 'button', text: 'Fermer', onclick: fermer }), h('button.btn.fort', { type: 'submit', text: l ? 'Enregistrer' : 'Créer la liste' }))));
}

/* ---------- fiche ---------- */
function ouvrir(id) { if (!S.p.has(id)) return; S.fiche = id; dessinerFiche(true); histoFiche(); document.querySelectorAll('tr.ouvert').forEach((x) => x.classList.remove('ouvert')); if (S.vue === 'prospects') rendre(); }
function fermerFiche() { S.fiche = null; $('fiche').hidden = true; $('fiche').replaceChildren(); if (location.hash.startsWith('#p-')) history.replaceState(null, '', '#' + S.vue); if (S.vue === 'prospects') rendre(); }
function voisin(d) { const L = S.ordreFiche, i = L.indexOf(S.fiche); return i < 0 ? null : L[i + d] || null; }
const saisie = () => { const a = document.activeElement; return a && $('fiche').contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName); };
let brouillon = { id: null, t: '' }, enAttenteFiche = false;
function dessinerFiche(neuve) {
  const z = $('fiche'), p = S.p.get(S.fiche); if (!p) { S.fiche = null; z.hidden = true; return; }
  if (!neuve && saisie()) { enAttenteFiche = true; return; }        // on n'interrompt pas une saisie en cours
  enAttenteFiche = false;
  const corps = z.querySelector('.f-corps'), haut = neuve || !corps ? 0 : corps.scrollTop, dis = !S.ecrit, l = listeDe(p.liste_id), inn = S.interne.get(p.id) || { motif: '', facturable: '', note: '' };
  const garde = (k, conv = (v) => v.trim()) => async (e) => { const v = conv(e.target.value); if (v === undefined) return; if (String(v ?? '') !== String((S.p.get(p.id) || p)[k] ?? '')) { const r = await maj(p.id, { [k]: v }); if (r) dire('Enregistré.', { duree: 1600 }); } };
  const cc = (lib, k, type, plus = {}, conv) => champ(lib, k, type, k === 'telephone' ? telFr(p[k]) : p[k] ?? '', { disabled: dis, onchange: garde(k, conv), ...plus });
  const etapeMini = (e, lib) => h('button', { type: 'button', disabled: dis, 'aria-current': p.etape === e ? 'step' : null, text: lib || e, onclick: () => changer(p.id, e) });
  const lk = lienSur(p.linkedin), avant = voisin(-1), apres = voisin(1), d = delai(p);
  const crit = [['Profil conforme à un segment validé', p.tri === 'ok'], ['Intérêt exprimé', ['Intéressé', 'À rappeler', 'Rappelé', 'RDV fixé', 'Souscrit', 'Injoignable'].includes(p.etape) || !!p.transmis_le], ['Nom, activité et un contact direct', !!(p.nom && p.fonction && (p.telephone || p.email))], ['Accord pour être rappelé par AFC', p.accord_rappel], ['Pas déjà client AFC', p.deja_client === '' ? null : p.deja_client === 'non']];
  const segm = (k, val, choix, f) => h('div.segm', { role: 'group', 'aria-label': k }, choix.map(([v, t]) => h('button', { type: 'button', disabled: dis, 'aria-pressed': String(val === v), text: t, onclick: () => f(v) })));
  let acte = null;
  if (S.ecrit && p.tri === 'ok') {
    if (p.etape === 'À rappeler') acte = h('div.appel', null, h('p', null, h('b', { text: d ? (d.tard ? 'Rappel ' + d.txt : 'À rappeler, ' + d.txt.replace(' pour rappeler', '')) : 'À rappeler' }), p.creneau ? '. Moment préféré : ' + p.creneau : ''), h('div.btns', null, bt('Rappelé', () => changer(p.id, 'Rappelé'), 'afc'), bt('RDV fixé', () => changer(p.id, 'RDV fixé')), bt('Injoignable', () => changer(p.id, 'Injoignable')), S.med && bt('Prévenir AFC', () => prevenir(p.id))));
    else if (['Rappelé', 'Injoignable', 'RDV fixé'].includes(p.etape)) acte = h('div.appel', null, h('p', null, h('b', { text: p.etape === 'RDV fixé' && p.rdv_le ? 'Rendez-vous ' + moment(p.rdv_le) : p.action_le ? (p.action_quoi || 'Relancer') + ' le ' + dateFr(p.action_le) : p.etape })), h('div.btns', null, bt('Souscrit', () => changer(p.id, 'Souscrit'), 'afc'), bt(p.etape === 'RDV fixé' ? 'Déplacer le rendez-vous' : 'RDV fixé', () => changer(p.id, 'RDV fixé')), p.etape !== 'RDV fixé' && bt('Nouvel appel', () => demander(p, 'Rappelé')), bt('Hors cible', () => changer(p.id, 'Hors cible'))));
    else if (S.med && ['A répondu', 'Intéressé', 'Plus tard', 'En campagne'].includes(p.etape)) acte = h('div.appel.med', null, h('p', { text: p.telephone ? 'Le numéro est là : AFC peut rappeler.' : 'L’objectif : obtenir le numéro et l’accord pour un appel.' }), h('div.btns', null, bt(p.telephone ? 'Transmettre à AFC' : 'Numéro obtenu, transmettre', () => changer(p.id, 'À rappeler'), 'afc'), p.etape !== 'Intéressé' && bt('Intéressé', () => changer(p.id, 'Intéressé')), bt('Plus tard', () => demander(p, 'Plus tard')), bt('Pas intéressé', () => changer(p.id, 'Pas intéressé'))));
  }
  if (S.ecrit && S.med && p.tri !== 'ok') acte = h('div.appel.med', null, h('p', null, h('b', { text: p.tri === 'retire' ? 'Profil retiré de la liste' : 'À trier' }), inn.motif ? ' : ' + inn.motif.charAt(0).toLowerCase() + inn.motif.slice(1) + '.' : '.'), h('div.btns', null, bt(p.tri === 'retire' ? 'Remettre' : 'Garder', () => trier([p.id], 'ok'), 'fort'), p.tri !== 'retire' && bt('Retirer', () => trier([p.id], 'retire'))));

  z.replaceChildren(...[
    h('div.f-haut', null, h('span', { text: l.nom }), h('span.esp'), h('button.ico', { type: 'button', 'aria-label': 'Prospect précédent', title: 'Précédent (flèche haut)', disabled: !avant, onclick: () => ouvrir(voisin(-1)) }, ico('haut')), h('button.ico', { type: 'button', 'aria-label': 'Prospect suivant', title: 'Suivant (flèche bas)', disabled: !apres, onclick: () => ouvrir(voisin(1)) }, ico('bas')), h('button.ico', { type: 'button', 'aria-label': 'Fermer la fiche', title: 'Fermer (Échap)', onclick: fermerFiche }, ico('croix'))),
    h('div.f-corps', null, h('h2.f-nom', { text: nomDe(p), tabindex: -1 }), h('p.f-sous', { text: [p.fonction, p.societe].filter(Boolean).join(', ') || 'Fonction à compléter' }), p.titre && sans(p.titre) !== sans(p.fonction) && h('p.f-sous', { text: p.titre }), h('p.f-sous', { text: [p.zone, p.lk_statut && 'LinkedIn : ' + p.lk_statut.toLowerCase(), p.dernier_echange && 'dernier échange le ' + dateFr(p.dernier_echange)].filter(Boolean).join(', ') }),
      h('div.contacts', null, p.telephone && h('a.btn.petit', { href: 'tel:' + p.telephone, text: 'Appeler le ' + telFr(p.telephone) }), p.telephone && /^\+/.test(p.telephone) && h('a.btn.petit', { href: 'https://wa.me/' + p.telephone.slice(1), target: '_blank', rel: 'noopener', text: 'WhatsApp' }), p.email && h('a.btn.petit', { href: 'mailto:' + p.email, text: 'E-mail' }), lk && h('a.btn.petit', { href: lk, target: '_blank', rel: 'noopener', text: 'Profil LinkedIn' })),
      h('div.mini', { role: 'group', 'aria-label': 'Étape' }, h('div.med', null, etapeMini('En campagne', 'Campagne'), etapeMini('A répondu', 'Répondu'), etapeMini('Intéressé')), h('div.afc', null, etapeMini('À rappeler'), etapeMini('Rappelé'), etapeMini('RDV fixé', 'RDV'), etapeMini('Souscrit'))),
      (S.ecrit || ['Plus tard', 'Pas intéressé', 'Injoignable', 'Hors cible'].includes(p.etape)) && h('div.hors', null, h('span', { text: 'Sortie :' }), ['Plus tard', 'Pas intéressé', 'Injoignable', 'Hors cible'].filter((e) => S.ecrit || p.etape === e).map((e) => h('button.lien', { type: 'button', disabled: dis, 'aria-current': p.etape === e ? 'step' : null, text: e, onclick: () => changer(p.id, e) }))), acte,
      h('div.bloc', null, h('h3', { text: 'Pour l’appel' }), h('div.champs', null,
        cc('Téléphone', 'telephone', 'tel', { placeholder: '54 000 000' }, (v) => { if (v && !telValide(v)) { dire('Ce numéro est incomplet.', { erreur: true }); return undefined; } return normTel(v); }),
        cc('E-mail' + (p.email && !p.email_verifie ? ' (de la base, à vérifier)' : ''), 'email', 'email', {}, (v) => { v = v.trim().toLowerCase(); if (v && !mailValide(v)) { dire('Cette adresse est incomplète.', { erreur: true }); return undefined; } return v; }),
        cc('Contexte', 'contexte', 'zone', { cls: 'large', maxlength: 1000, placeholder: 'Ce que la personne a demandé, ce qu’elle attend' }), cc('Moment préféré', 'creneau', 'text'), cc('Montant envisagé, en dinars', 'montant_simule', 'number', { min: 0, step: 'any' }, (v) => (v.trim() ? Number(v) : null)),
        cc('Prochaine action', 'action_quoi', 'text'), cc('Pour le', 'action_le', 'date', {}, (v) => v || null),
        h('div.ch.large', null, h('span', { cls: 'sous', text: 'Déjà client AFC ?' }), segm('Déjà client AFC', p.deja_client, [['', 'À vérifier'], ['non', 'Non'], ['oui', 'Oui']], (v) => maj(p.id, { deja_client: v }))))),
      h('div.bloc', null, h('h3', { text: 'Identité' }), h('div.champs', null, cc('Prénom', 'prenom', 'text'), cc('Nom', 'nom', 'text'), cc('Activité réelle', 'fonction', 'text'), cc('Société', 'societe', 'text'), cc('Zone', 'zone', 'text'),
        S.med ? h('label.ch', null, 'Liste', h('select', { disabled: dis, onchange: (e) => maj(p.id, { liste_id: e.target.value }, { message: 'Déplacé vers « ' + listeDe(e.target.value).nom + ' ».' }) }, S.listes.map((x) => h('option', { value: x.id, text: x.nom, selected: x.id === p.liste_id })))) : h('label.ch', null, 'Liste', h('input', { value: l.nom, disabled: true })))),
      p.transmis_le && h('div.bloc', null, h('h3', { text: 'Dates' }), h('p', { text: 'Transmis ' + moment(p.transmis_le) + '.' + (p.rappele_le ? ' Premier appel ' + moment(p.rappele_le) + '.' : '') + (p.souscrit_le ? ' Souscrit ' + moment(p.souscrit_le) + '.' : '') })),
      S.med && h('div.bloc', null, h('h3', null, 'Interne Medcretech', h('small', { text: 'AFC ne voit pas cette partie' })), h('ul.criteres', null, crit.map(([t, v]) => h('li', { cls: v === true ? 'oui' : v === false ? 'non' : '', text: t + (v === null ? ' : à confirmer par AFC' : '') }))),
        h('div.ch', null, h('span', { cls: 'sous', text: 'Facturable, selon les critères du plan' }), segm('Facturable', inn.facturable, [['', 'À vérifier'], ['oui', 'Oui'], ['non', 'Non']], async (v) => { if (await majInterne(p.id, { facturable: v })) dessinerFiche(true); })),
        champ('Note interne', 'interne', 'zone', inn.note, { disabled: dis, maxlength: 2000, onchange: async (e) => { if (await majInterne(p.id, { note: e.target.value.trim() })) dire('Note interne enregistrée.', { duree: 1600 }); } })),
      h('div.bloc', null, h('h3', { text: 'Historique' }), h('ul.histo', { id: 'histo' }))),
    S.ecrit && h('form.f-note', { onsubmit: async (e) => { e.preventDefault(); const t = e.target.elements.note, v = t.value.trim(); if (!v) return; t.value = ''; brouillon = { id: null, t: '' }; if (!await noter(p.id, v)) t.value = v; } },
      h('textarea', { name: 'note', rows: 1, 'aria-label': 'Ajouter une note', placeholder: 'Note visible par les deux équipes', maxlength: 2000, value: brouillon.id === p.id ? brouillon.t : '', oninput: (e) => { brouillon = { id: p.id, t: e.target.value }; e.target.style.height = 'auto'; e.target.style.height = Math.min(150, e.target.scrollHeight + 2) + 'px'; }, onkeydown: (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.target.form.requestSubmit(); } } }), h('button.btn.fort', { type: 'submit', text: 'Noter' }))].filter(Boolean));
  z.hidden = false; const c2 = z.querySelector('.f-corps'); c2.scrollTop = neuve === true && !corps ? 0 : haut; dessinerHisto();
}
async function histoFiche() {
  const id = S.fiche; if (!id) return;
  const { data, error } = await sb.from('afc_suivi').select('*').eq('prospect_id', id).order('quand', { ascending: false }).order('id', { ascending: false }).limit(300);
  if (error) return; S.histo.set(id, data); if (S.fiche === id) dessinerHisto();
}
function dessinerHisto() {
  const u = $('histo'), H = S.histo.get(S.fiche); if (!u) return;
  if (!H) { u.replaceChildren(h('li', null, h('p', { text: 'Chargement…' }))); return; }
  u.replaceChildren(...(H.length ? H.map((x) => h('li', { cls: x.equipe === 'afc' ? 'afc' : '' }, h('div', null, h('p', { text: x.genre === 'etape' ? 'De « ' + x.de + ' » à « ' + x.a + ' »' : x.texte }), h('small', { text: (x.qui || 'Medcretech') + ', ' + moment(x.quand) })))) : [h('li', null, h('p', { text: 'Rien pour l’instant. Les changements d’étape et les notes s’ajoutent ici.' }))]));
}
function ajouter() {
  const err = h('p.err', { role: 'alert' });
  fenetre(false, h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); const f = e.target.elements, v = Object.fromEntries(['prenom', 'nom', 'fonction', 'societe', 'linkedin', 'contexte'].map((k) => [k, f[k].value.trim()])), t = f.telephone.value.trim(), m = f.email.value.trim().toLowerCase();
    if (!v.nom && !v.prenom) { err.textContent = 'Indiquez au moins un nom.'; return; }
    if (t && !telValide(t)) { err.textContent = 'Ce numéro est incomplet.'; return; }
    if (m && !mailValide(m)) { err.textContent = 'Cette adresse e-mail est incomplète.'; return; }
    if (v.linkedin && !lienSur(v.linkedin)) { err.textContent = 'Le lien LinkedIn doit commencer par https://www.linkedin.com/.'; return; }
    const deja = [...S.p.values()].find((p) => (v.linkedin && cleUrl(p.linkedin) === cleUrl(v.linkedin)) || cleNom(p.prenom, p.nom) === cleNom(v.prenom, v.nom));
    if (deja && !err.dataset.vu) { err.dataset.vu = '1'; err.textContent = nomDe(deja) + ' est déjà dans « ' + listeDe(deja.liste_id).nom + ' ». Validez encore une fois s’il s’agit d’une autre personne.'; return; }
    const { data, error } = await sb.from('afc_prospects').insert({ ...v, linkedin: v.linkedin || null, telephone: normTel(t), email: m, email_verifie: !!m, liste_id: f.liste.value, etape: f.etape.value, canal: f.canal.value }).select().single();
    if (error) { err.textContent = error.code === '23505' ? 'Ce profil LinkedIn est déjà dans une liste.' : PANNE; return; }
    ranger(data); fermer(); rendre(); ouvrir(data.id); dire(nomDe(data) + ' est ajouté(e).');
  } }, h('h2', { text: 'Ajouter un prospect' }), h('div.grille2', null, champ('Prénom', 'prenom', 'text', '', { autofocus: true }), champ('Nom', 'nom', 'text', ''), champ('Activité', 'fonction', 'text', ''), champ('Société', 'societe', 'text', ''), champ('Téléphone', 'telephone', 'tel', ''), champ('E-mail', 'email', 'email', '')), champ('Profil LinkedIn', 'linkedin', 'url', '', { placeholder: 'https://www.linkedin.com/in/…' }), champ('Contexte', 'contexte', 'zone', ''),
    h('div.grille2', null, h('label.ch', null, 'Liste', h('select', { name: 'liste' }, S.listes.map((l) => h('option', { value: l.id, text: l.nom, selected: l.id === S.f.liste })))), h('label.ch', null, 'Étape', h('select', { name: 'etape' }, ['À lancer', 'En campagne', 'A répondu', 'Intéressé'].map((x) => h('option', { value: x, text: x, selected: x === 'A répondu' })))), h('label.ch', null, 'Canal', h('select', { name: 'canal' }, ['LinkedIn', 'E-mail', 'Autre'].map((x) => h('option', { value: x, text: x }))))),
    err, h('div.fin', null, h('button.btn', { type: 'button', text: 'Fermer', onclick: fermer }), h('button.btn.fort', { type: 'submit', text: 'Ajouter' }))));
}

/* ---------- import ---------- */
function lireCsv(t) {
  t = t.replace(/^\uFEFF/, ''); const l1 = t.split(/\r?\n/, 1)[0], sep = ['\t', ';', ','].map((s) => [s, l1.split(s).length]).sort((a, b) => b[1] - a[1])[0][0], L = []; let c = '', r = [], g = false;
  const fin = () => { r.push(c); c = ''; if (r.some((v) => v.trim())) L.push(r); r = []; };
  for (let i = 0; i < t.length; i++) { const x = t[i]; if (g) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else g = false; } else c += x; } else if (x === '"' && !c) g = true; else if (x === sep) { r.push(c); c = ''; } else if (x === '\n' || x === '\r') { if (x === '\r' && t[i + 1] === '\n') i++; fin(); } else c += x; }
  fin(); return L;
}
// classeur Excel : première feuille, lue dans la page (le fichier ne part nulle part)
async function lireXlsx(b) {
  const v = new DataView(b), u = new Uint8Array(b), td = new TextDecoder(), F = new Map();
  let i = b.byteLength - 22; while (i >= 0 && v.getUint32(i, true) !== 0x06054b50) i--; if (i < 0) throw new Error('zip');
  for (let n = v.getUint16(i + 10, true), p = v.getUint32(i + 16, true); n > 0; n--) {
    const ln = v.getUint16(p + 28, true); F.set(td.decode(u.subarray(p + 46, p + 46 + ln)), { m: v.getUint16(p + 10, true), t: v.getUint32(p + 20, true), o: v.getUint32(p + 42, true) });
    p += 46 + ln + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const xml = async (nom) => { const f = F.get(nom); if (!f) return null; const d = f.o + 30 + v.getUint16(f.o + 26, true) + v.getUint16(f.o + 28, true), z = new Blob([b.slice(d, d + f.t)]);
    return new DOMParser().parseFromString(f.m ? await new Response(z.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : await z.text(), 'application/xml'); };
  const tags = (e, t) => (e ? [...e.getElementsByTagNameNS('*', t)] : []), texte = (e) => tags(e, 't').filter((t) => !t.closest('rPh')).map((t) => t.textContent).join('');
  const feuille = tags(await xml('xl/workbook.xml'), 'sheet').find((s) => !['hidden', 'veryHidden'].includes(s.getAttribute('state'))), rid = feuille && [...feuille.attributes].find((a) => a.localName === 'id' && a.prefix);
  const lien = rid && tags(await xml('xl/_rels/workbook.xml.rels'), 'Relationship').find((r) => r.getAttribute('Id') === rid.value), chemin = lien ? lien.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/') : 'xl/worksheets/sheet1.xml';
  const chaines = tags(await xml('xl/sharedStrings.xml'), 'si').map(texte), doc = await xml(chemin); if (!doc) throw new Error('feuille');
  return tags(doc, 'row').map((r) => { const L = []; tags(r, 'c').forEach((c, k) => { const ref = /^[A-Z]+/.exec(c.getAttribute('r') || ''), col = ref ? [...ref[0]].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : k, t = c.getAttribute('t'), x = (tags(c, 'v')[0] || {}).textContent || '';
    L[col] = t === 's' ? chaines[+x] || '' : t === 'inlineStr' ? texte(c) : /^-?[\d.]+E[+-]?\d+$/i.test(x) ? String(Number(x)) : x; }); return Array.from(L, (x) => x ?? ''); }).filter((r) => r.some((x) => x.trim()));
}
const COLS = { prenom: ['firstname', 'prenom'], nom: ['lastname', 'nom', 'nomdefamille'], complet: ['fullname', 'nometprenom', 'nomcomplet', 'name', 'nomprenom'], fonction: ['occupation', 'fonction', 'poste', 'profession', 'job', 'activite'], titre: ['jobtitle', 'headline', 'titre'], societe: ['companyname', 'company', 'societe', 'entreprise'],
  zone: ['location', 'ville', 'zone', 'region', 'lieu', 'localisation'], linkedin: ['linkedinurl', 'linkedin', 'profillinkedin', 'urllinkedin', 'profileurl', 'url'], telephone: ['telephone', 'tel', 'phone', 'mobile', 'gsm', 'numero'], email: ['proemail', 'email', 'mail', 'adresseemail'], email2: ['linkedinemail'],
  connexion: ['profilestatus', 'connectionstatus'], message: ['messagesent'], repondu: ['messagereplied'], etat: ['state', 'prospectionstate'], repLe: ['lastlinkedinreplydate'], msgLe: ['lastlinkedinmessagesentdate'], liste: ['liste'], averifier: ['averifier'] };
const VILLES = Object.entries({ Ariana: 'ariana,soukra,raoued', 'Ben Arous': 'ben arous,rades,megrine,hammam lif,ezzahra', 'La Manouba': 'manouba', Sfax: 'sfax,kerkennah', Sousse: 'sousse', Nabeul: 'nabeul,hammamet', Monastir: 'monastir', Mahdia: 'mahdia', Bizerte: 'bizerte', 'Gabès': 'gabes', Kairouan: 'kairouan', Gafsa: 'gafsa', 'Béja': 'beja', Jendouba: 'jendouba,tabarka', 'Médenine': 'medenine,djerba,zarzis', Zaghouan: 'zaghouan', Siliana: 'siliana', 'Le Kef': 'el kef,le kef', Tozeur: 'tozeur', Kasserine: 'kasserine', Tataouine: 'tataouine', 'Sidi Bouzid': 'sidi bouzid', Tunis: 'marsa,gammarth,carthage,bardo,menzah,tunis' })
  .flatMap(([z, noms]) => noms.split(',').map((n) => [n, z]));
function zoneDe(s) {                                                      // ville tunisienne, sinon pays, sinon rien
  const q = sans(s).replace(/tunisi[ea]/g, ' '), v = VILLES.find(([k]) => new RegExp('(^|[^a-z])' + k + '([^a-z]|$)').test(q));
  if (v) return v[1]; if (!s) return ''; return /tunisi/i.test(s) || /non pr/i.test(s) ? 'Non précisée' : s.split(',').pop().trim().slice(0, 40);
}
const joli = (s) => { s = String(s || '').replace(/[\p{Extended_Pictographic}\u200b-\u200f\ufe0f®™]/gu, '').replace(/\s+/g, ' ').trim(); return s === s.toUpperCase() || s === s.toLowerCase() ? s.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : s; };
function analyser(T, avancement) {
  const titres = (r) => r.map((x) => sans(x).replace(/[^a-z0-9]/g, '')), connus = new Set(Object.values(COLS).flat()); let i0 = 0, mieux = 0;
  T.slice(0, 12).forEach((r, i) => { const n = titres(r).filter((x) => connus.has(x)).length; if (n > mieux) { mieux = n; i0 = i; } });   // les titres ne sont pas toujours en première ligne
  const L = T.slice(i0), tete = titres(L[0] || []), ix = {};
  for (const [k, noms] of Object.entries(COLS)) ix[k] = noms.map((n) => tete.indexOf(n)).find((i) => i >= 0) ?? -1;
  if (ix.linkedin < 0 && ix.nom < 0 && ix.complet < 0) return null;
  const val = (r, k) => (ix[k] < 0 ? '' : String(r[ix[k]] ?? '').trim()), parUrl = new Map(), parNom = new Map(), oui = (v) => /^(yes|true|oui|1)$/i.test(v);
  for (const p of S.p.values()) { if (p.linkedin) parUrl.set(cleUrl(p.linkedin), p); const k = cleNom(p.prenom, p.nom); parNom.set(k, parNom.has(k) ? null : p); }
  const R = { lignes: L.length - 1, nouveaux: [], majs: [], identiques: 0, incomplets: 0, doubles: 0, activite: 0, trouve: Object.keys(ix).filter((k) => ix[k] >= 0) }, vus = new Set(), AUTO = { 'À lancer': 0, 'En campagne': 1, 'A répondu': 2 }, CIBLE = { 'En campagne': 1, 'A répondu': 2, 'Intéressé': 3, 'Plus tard': 3, 'Pas intéressé': 3 };
  for (const r of L.slice(1)) {
    let pr = joli(val(r, 'prenom')), nm = joli(val(r, 'nom')); if (!pr && !nm && val(r, 'complet')) [pr, nm] = [joli(val(r, 'complet')), ''];
    const u = lienSur(val(r, 'linkedin')) || '', t = val(r, 'telephone'), m = (val(r, 'email') || val(r, 'email2')).toLowerCase(), k = u ? cleUrl(u) : cleNom(pr, nm);
    if (!k || (!pr && !nm)) { R.incomplets++; continue; } if (vus.has(k)) { R.doubles++; continue; } vus.add(k);
    const st = val(r, 'etat').toLowerCase(), cx = val(r, 'connexion').toLowerCase(), a = oui(val(r, 'repondu')) || ['replied', 'interested', 'not_interested', 'later_interested'].includes(st);
    const lk = a ? 'A répondu' : oui(val(r, 'message')) ? 'Message envoyé' : cx === 'connected' ? 'Connecté' : /pending|invit/.test(cx) ? 'Invitation envoyée' : '';
    const et = { interested: 'Intéressé', not_interested: 'Pas intéressé', later_interested: 'Plus tard' }[st] || (lk === 'A répondu' ? 'A répondu' : lk ? 'En campagne' : ''), le = (/^\d{4}-\d{2}-\d{2}/.exec(val(r, 'repLe') || val(r, 'msgLe')) || [''])[0];
    if (lk) R.activite++;
    const d = (u && parUrl.get(cleUrl(u))) || parNom.get(cleNom(pr, nm)) || null;
    if (d) {
      const x = {}; if (m && mailValide(m) && !d.email) x.email = m; if (telValide(t) && !d.telephone) x.telephone = normTel(t);
      if (avancement && lk) { if (lk !== d.lk_statut) x.lk_statut = lk; if (le && le > (d.dernier_echange || '')) x.dernier_echange = le; if (et && d.etape in AUTO && CIBLE[et] > AUTO[d.etape]) x.etape = et; }
      if (Object.keys(x).length) R.majs.push([d, x]); else R.identiques++;
    } else R.nouveaux.push({ prenom: pr, nom: nm, fonction: val(r, 'fonction').slice(0, 400), titre: val(r, 'titre').replace(/^-+$/, '').slice(0, 600), societe: val(r, 'societe').slice(0, 300), zone: zoneDe(val(r, 'zone')), linkedin: u || null, telephone: telValide(t) ? normTel(t) : '', email: mailValide(m) ? m : '', lk_statut: avancement ? lk : '', dernier_echange: avancement && le ? le : null, _etape: avancement ? et : '', _motif: val(r, 'averifier').slice(0, 300),
      _liste: (S.listes.find((l) => sans(l.nom) === sans(val(r, 'liste'))) || {}).id || '' });
  }
  return R;
}
function importer() {
  let L = null, nom = ''; const zone = h('div'), choisir = h('div');
  const lire = async (f) => { const b = await f.arrayBuffer(), d = new Uint8Array(b, 0, Math.min(2, b.byteLength)); nom = f.name;
    if (d[0] === 0x50 && d[1] === 0x4b) { try { L = await lireXlsx(b); } catch (e) { zone.replaceChildren(h('p.err', { text: 'Ce classeur ne se lit pas. Enregistrez-le en CSV, puis réessayez.' })); return; } }
    else { let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { t = new TextDecoder('windows-1252').decode(b); } L = lireCsv(t); }
    voir(); };
  const voir = (avance) => {
    const essai = analyser(L, true); if (!essai || L.length < 2) { zone.replaceChildren(h('p.err', { text: 'Je ne reconnais pas les colonnes. Il faut une première ligne de titres, avec au moins le nom ou le lien LinkedIn.' })); return; }
    const av = avance ?? essai.activite > 0, R = analyser(L, av), etq = { etapes: R.majs.filter(([, x]) => x.etape).length };
    const repart = S.listes.map((l) => [l.nom, R.nouveaux.filter((p) => p._liste === l.id).length]).filter((x) => x[1]), reste = R.nouveaux.filter((p) => !p._liste).length, trier = R.nouveaux.filter((p) => p._motif).length;
    const choix = h('select', { name: 'liste' }, S.listes.map((l) => h('option', { value: l.id, text: l.nom, selected: l.id === S.f.liste })));
    choisir.hidden = true;
    zone.replaceChildren(h('div.f', null,
      h('div.bilan', null, h('span', null, h('b', { text: nf(R.lignes) }), ' lignes lues' + (nom ? ' dans ' + nom : '')), h('span', null, h('b', { text: nf(R.nouveaux.length) }), (R.nouveaux.length > 1 ? ' nouveaux prospects' : ' nouveau prospect') + (trier ? ', dont ' + trier + ' à trier' : '')), repart.map(([n, k]) => h('span', { text: n + ' : ' + k })), R.majs.length > 0 && h('span', null, h('b', { text: nf(R.majs.length) }), ' déjà présents, à compléter' + (etq.etapes ? ', dont ' + pluriel(etq.etapes, 'change d’étape', 'changent d’étape') : '')), R.identiques > 0 && h('span', null, h('b', { text: nf(R.identiques) }), ' déjà présents, sans changement'), R.doubles + R.incomplets > 0 && h('span', null, h('b', { text: String(R.doubles + R.incomplets) }), ' laissés de côté (lignes en double ou sans nom)')),
      essai.activite > 0 && h('label.coche', null, h('input', { type: 'checkbox', checked: av, onchange: (e) => voir(e.target.checked) }), h('span', { text: 'Cet export vient du compte LinkedIn d’AFC : reprendre les invitations, les messages et les réponses. Décochez pour l’export d’un autre compte.' })),
      reste > 0 && h('label.ch', null, repart.length ? 'Mettre les ' + reste + ' autres dans' : 'Mettre les nouveaux prospects dans', choix),
      R.nouveaux.length > 0 && h('div.apercu', null, h('table', null, h('thead', null, h('tr', null, ['Prospect', 'Fonction', 'Société', 'Zone'].map((x) => h('th', { text: x })))), h('tbody', null, R.nouveaux.slice(0, 4).map((p) => h('tr', null, h('td', { text: nomDe(p) }), h('td', { text: p.fonction.slice(0, 40) }), h('td', { text: p.societe.slice(0, 30) }), h('td', { text: p.zone })))))),
      h('div.fin', null, h('button.lien.gauche', { type: 'button', text: 'Choisir un autre fichier', onclick: () => { zone.replaceChildren(); choisir.hidden = false; } }), h('button.btn', { type: 'button', text: 'Fermer', onclick: fermer }), h('button.btn.fort', { type: 'button', disabled: !(R.nouveaux.length + R.majs.length), text: R.nouveaux.length + R.majs.length ? 'Importer' : 'Rien à importer', onclick: (e) => executer(R, choix.value, e.currentTarget) }))));
  };
  const depot = h('label.depot', { ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('sur'); }, ondragleave: (e) => e.currentTarget.classList.remove('sur'), ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('sur'); if (e.dataTransfer.files[0]) lire(e.dataTransfer.files[0]); } }, h('b', { text: 'Choisir un fichier Excel ou CSV' }), ' ou le déposer ici', h('input.sr', { type: 'file', 'aria-label': 'Fichier à importer', accept: '.csv,.txt,.tsv,.xlsx', onchange: (e) => { if (e.target.files[0]) lire(e.target.files[0]); } }));
  const colle = h('label.ch', null, 'Ou coller des lignes copiées depuis Excel, avec les titres', h('textarea', { rows: 2, onpaste: (e) => { const t = e.clipboardData.getData('text'); if (t) { e.preventDefault(); nom = ''; L = lireCsv(t); voir(); } } }));
  choisir.append(depot, colle);
  fenetre(true, h('div.f', null, h('h2', { text: 'Importer des prospects' }), h('p.expl', { text: 'L’export Waalaxy marche tel quel. Un prospect déjà présent est complété, jamais ajouté en double, et vos notes ne sont pas touchées.' }), choisir), zone);
}
async function executer(R, liste, b) {
  b.disabled = true; b.textContent = 'Import en cours…'; let n = 0, m = 0; const cle = (p) => (p.linkedin ? cleUrl(p.linkedin) : cleNom(p.prenom, p.nom));
  try {
    for (const lot of tranches(R.nouveaux, 200)) { const { data, error } = await sb.from('afc_prospects').insert(lot.map(({ _etape, _liste, _motif, ...p }) => ({ ...p, liste_id: _liste || liste, tri: _motif ? 'a_verifier' : 'ok', etape: _etape || (listeDe(_liste || liste).etat === 'En cours' ? 'En campagne' : 'À lancer') }))).select(); if (error) throw error; data.forEach(ranger); n += data.length;
      const M = new Map(lot.filter((p) => p._motif).map((p) => [cle(p), p._motif])), I = data.filter((p) => p.tri === 'a_verifier' && M.has(cle(p))).map((p) => ({ prospect_id: p.id, motif: M.get(cle(p)) }));
      if (I.length) { const r = await sb.from('afc_interne').upsert(I).select(); if (r.error) throw r.error; r.data.forEach((x) => S.interne.set(x.prospect_id, x)); } }
    const G = new Map(); R.majs.forEach(([p, x]) => { const k = JSON.stringify(x); if (!G.has(k)) G.set(k, [x, []]); G.get(k)[1].push(p.id); });
    for (const [x, ids] of G.values()) for (const lot of tranches(ids, 80)) { const { data, error } = await sb.from('afc_prospects').update(x).in('id', lot).select(); if (error) throw error; data.forEach(ranger); m += data.length; }
  } catch (e) { fermer(); await charger().catch(() => {}); rendre(); dire('L’import s’est arrêté après ' + (n + m) + ' lignes. Relancez-le avec le même fichier : rien ne sera en double.', { erreur: true }); return; }
  fermer(); rendre(); dire([n && pluriel(n, 'prospect ajouté', 'prospects ajoutés'), m && pluriel(m, 'prospect complété', 'prospects complétés')].filter(Boolean).join(', ') + '.');
}
function exporter(L) {
  const C = [['Date de transmission', (p) => dt(p.transmis_le)], ['Canal', (p) => p.canal], ['Segment', (p) => listeDe(p.liste_id).segment || listeDe(p.liste_id).nom], ['Prénom', (p) => p.prenom], ['Nom', (p) => p.nom], ['Profession', (p) => p.fonction], ['Société', (p) => p.societe], ['Zone', (p) => p.zone], ['Téléphone', (p) => (p.telephone.startsWith('+216') ? '+216 ' + telFr(p.telephone) : p.telephone.replace(/^(\+\d\d)(\d)/, '$1 $2'))], ['E-mail', (p) => p.email], ['Montant envisagé', (p) => p.montant_simule ?? ''], ['Contexte', (p) => p.contexte], ['Étape', (p) => p.etape], ['Date de rappel AFC', (p) => dt(p.rappele_le)], ['Rendez-vous', (p) => dt(p.rdv_le)], ['Prochaine action', (p) => [p.action_quoi, p.action_le && dateFr(p.action_le)].filter(Boolean).join(', ')], ['Déjà client AFC', (p) => p.deja_client], ['Profil LinkedIn', (p) => p.linkedin || '']];
  if (S.med) C.push(['Facturable', (p) => (S.interne.get(p.id) || {}).facturable || '']);
  function dt(x) { if (!x) return ''; const d = new Date(x); return deux(d.getDate()) + '/' + deux(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + deux(d.getHours()) + ':' + deux(d.getMinutes()); }
  const cel = (v) => { v = String(v ?? ''); if (/^[=@\t\r]|^[+\-](?!\d)/.test(v)) v = "'" + v; return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const t = '\uFEFF' + [C.map((c) => c[0]), ...L.map((p) => C.map((c) => c[1](p)))].map((r) => r.map(cel).join(';')).join('\r\n');
  const a = h('a', { href: URL.createObjectURL(new Blob([t], { type: 'text/csv;charset=utf-8' })), download: 'AFC - Suivi des prospects - ' + jourIso() + '.csv' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  dire(pluriel(L.length, 'prospect exporté', 'prospects exportés') + '. Le fichier s’ouvre dans Excel.');
}

/* ---------- accès ---------- */
const EQ = { medcretech: 'Medcretech', afc: 'AFC' }, RO = { admin: 'Administration', modifier: 'Peut modifier', lecture: 'Lecture seule' };
function invitation(a) { return 'Bonjour' + (a.nom ? ' ' + a.nom.split(' ')[0] : '') + ',\n\nVoici le suivi des prospects CEA : ' + location.origin + location.pathname + '\n\nÀ la première visite, cliquez sur « Première visite ? Créer mon compte », avec cette adresse : ' + a.email + '. Vous choisissez votre mot de passe, puis vous cliquez sur le lien de l’e-mail que Medcretech vous envoie (s’il n’arrive pas, regardez dans les indésirables).' + (a.equipe === 'afc' ? '\n\nLes leads à rappeler sont sur la page d’accueil, avec le numéro et le contexte.' : ''); }
async function fenetreAcces() {
  const { data, error } = await sb.from('afc_acces').select('*').order('equipe', { ascending: false }).order('nom'); if (error) return dire(PANNE, { erreur: true });
  const form = (a) => { const err = h('p.err', { role: 'alert' });
    fenetre(false, h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); const f = e.target.elements, v = { email: a ? a.email : f.email.value.trim().toLowerCase(), nom: f.nom.value.trim(), equipe: f.equipe.value, role: f.role.value };
      if (!mailValide(v.email)) { err.textContent = 'Cette adresse e-mail est incomplète.'; return; } if (!v.nom) { err.textContent = 'Indiquez le nom : il signe les actions dans l’historique.'; return; }
      if (v.role === 'admin' && v.equipe !== 'medcretech') { err.textContent = 'L’administration est réservée à Medcretech.'; return; }
      if (v.email === S.moi.email && (v.role !== 'admin' || v.equipe !== 'medcretech')) { err.textContent = 'Vous ne pouvez pas retirer votre propre droit d’administration.'; return; }
      const r = a ? await sb.from('afc_acces').update(v).eq('email', a.email).select() : await sb.from('afc_acces').insert(v).select(); if (r.error || !r.data.length) { err.textContent = r.error && r.error.code === '23505' ? 'Cette adresse a déjà un accès.' : PANNE; return; }
      if (a) { fenetreAcces(); return; }
      fenetre(false, h('div.f', null, h('h2', { text: v.nom + ' peut maintenant entrer' }), h('p.expl', { text: 'Il reste à lui envoyer le lien. Le message est prêt.' }), h('div.mess', { text: invitation(v) }), h('div.fin', null, h('button.btn.gauche', { type: 'button', text: 'Voir les accès', onclick: fenetreAcces }), boutonCopier('Copier le message', invitation(v)), h('a.btn.fort', { href: 'https://wa.me/?text=' + encodeURIComponent(invitation(v)), target: '_blank', rel: 'noopener', text: 'WhatsApp' }))));
    } }, h('h2', { text: a ? 'Accès de ' + (a.nom || a.email) : 'Donner un accès' }), champ('Adresse e-mail', 'email', 'email', a && a.email, { autofocus: !a, disabled: !!a }), champ('Nom et prénom', 'nom', 'text', a && a.nom, { maxlength: 80, placeholder: 'Prénom Nom' }),
      h('div.grille2', null, h('label.ch', null, 'Équipe', h('select', { name: 'equipe' }, Object.entries(EQ).map(([k, t]) => h('option', { value: k, text: t, selected: a ? a.equipe === k : k === 'afc' })))), h('label.ch', null, 'Droit', h('select', { name: 'role' }, Object.entries(RO).reverse().map(([k, t]) => h('option', { value: k, text: t, selected: a ? a.role === k : k === 'modifier' }))))),
      h('p.expl', { text: 'AFC voit les listes ouvertes, sans les profils à trier ni les notes internes.' }), err,
      h('div.fin', null, a && a.email !== S.moi.email && h('button.lien.rouge.gauche', { type: 'button', text: 'Retirer cet accès', onclick: async (e) => { const b = e.currentTarget; if (!b.dataset.vu) { b.dataset.vu = '1'; b.textContent = 'Confirmer le retrait'; return; } const r = await sb.from('afc_acces').delete().eq('email', a.email).select(); if (r.error || !r.data.length) { err.textContent = PANNE; return; } fenetreAcces(); } }), h('button.btn', { type: 'button', text: 'Retour', onclick: fenetreAcces }), h('button.btn.fort', { type: 'submit', text: a ? 'Enregistrer' : 'Donner l’accès' })))); };
  fenetre(false, h('div.f', null, h('h2', { text: 'Qui a accès au suivi' }), h('div.accesl', null, data.map((a) => h('div', null, h('div', null, h('b', { text: a.nom || a.email }), h('span', { text: a.email }), h('span', { text: EQ[a.equipe] + ', ' + RO[a.role].toLowerCase() })), h('button.lien', { type: 'button', text: 'Modifier', onclick: () => form(a) })))), h('div.fin', null, h('button.btn', { type: 'button', text: 'Fermer', onclick: fermer }), h('button.btn.fort', { type: 'button', text: 'Donner un accès', onclick: () => form(null) }))));
}

/* ---------- affichage et navigation ---------- */
const VUES = { jour: vueJour, prospects: vueProspects, pipeline: vuePipeline, listes: vueListes };
let prevu = false, appui = false, enAttente = false;
addEventListener('pointerdown', () => { appui = true; }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => { appui = false; if (enAttente) rendre(); }, 0), true);
$('fiche').addEventListener('focusout', () => setTimeout(() => { if (S.fiche && enAttenteFiche && !saisie()) rendre(); }, 60));
function rendre() { if (prevu || !S.moi) return; prevu = true; requestAnimationFrame(() => { prevu = false; dessiner(); }); }
function dessiner() {
  if (prise || appui) { enAttente = true; return; }                  // ni pendant un clic, ni pendant un glisser-déposer
  enAttente = false;
  const z = $('vue'), a = document.activeElement, nomDuBouton = (x) => x.getAttribute('aria-label') || x.textContent, memes = (cle) => [...z.querySelectorAll('button, select, input, a, [tabindex]')].filter((x) => nomDuBouton(x) === cle),
    cle = a && z.contains(a) && nomDuBouton(a), rangFocus = cle ? memes(cle).indexOf(a) : 0, pu = z.querySelector('.puces'), gauche = pu ? pu.scrollLeft : 0, ka = z.querySelector('.kan'), kg = ka ? ka.scrollLeft : 0;
  z.replaceChildren(...VUES[S.vue]().flat(Infinity).filter(Boolean));
  document.body.classList.toggle('avec-lot', !!z.querySelector('.lot'));
  if (pu && z.querySelector('.puces')) z.querySelector('.puces').scrollLeft = gauche; if (ka && z.querySelector('.kan')) z.querySelector('.kan').scrollLeft = kg;
  if (cle) { const L = memes(cle), m = L[rangFocus] || L[0]; if (m) m.focus({ preventScroll: true }); }
  if (S.fiche) dessinerFiche();
}
function aller(v) { if (location.hash === '#' + v) route(); else location.hash = '#' + v; }
function route() {
  const x = location.hash.slice(1), m = /^p-([0-9a-f-]{36})$/.exec(x), v = VUES[x] ? x : S.vue; const change = v !== S.vue; S.vue = v; S.sel.clear(); if (change) S.nb = 60;
  document.querySelectorAll('#nav a').forEach((l) => (l.dataset.v === v ? l.setAttribute('aria-current', 'page') : l.removeAttribute('aria-current')));
  dessiner(); if (change) scrollTo(0, 0);
  if (m) { if (S.p.has(m[1])) ouvrir(m[1]); else dire('Ce prospect n’est pas dans les listes que vous pouvez voir.', { erreur: true }); }
}
addEventListener('hashchange', () => { if (S.moi) { fermerMenu(); route(); } });
document.querySelectorAll('#nav a').forEach((l) => l.addEventListener('click', () => { if (l.dataset.v === 'prospects' && S.vue !== 'prospects' && !S.f.q) S.f = { ...S.f, etape: '', tri: 'ok' }; if (innerWidth < 1100) { S.fiche = null; $('fiche').hidden = true; } }));
let frappe = 0;
$('q').addEventListener('input', () => { clearTimeout(frappe); frappe = setTimeout(() => { S.f = { ...S.f, q: $('q').value.trim(), ...($('q').value.trim() ? { etape: '', liste: '', zone: '', contact: '', tri: 'ok' } : {}) }; S.nb = 60; if (S.vue !== 'prospects') aller('prospects'); else rendre(); }, 160); });
document.addEventListener('keydown', (e) => {
  if (!S.moi || $('dlg').open) return; const ecrire = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  if (e.key === '/' && !ecrire) { e.preventDefault(); $('q').focus(); }
  if (e.key === 'Escape') { if (!$('menu').hidden) fermerMenu(); else if (ecrire && $('fiche').contains(e.target)) e.target.blur(); else if (S.fiche) fermerFiche(); }
  if (S.fiche && !ecrire && $('menu').hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { const v = voisin(e.key === 'ArrowDown' ? 1 : -1); if (v) { e.preventDefault(); ouvrir(v); } }
});
$('compte').addEventListener('click', (e) => ouvrirMenu(e.currentTarget, [h('div.inf', null, h('b', { text: S.moi.nom }), h('span', { text: S.moi.email }), h('br'), h('span', { text: EQ[S.moi.equipe] + ', ' + RO[S.moi.role].toLowerCase() })), S.admin && h('button', { type: 'button', text: 'Gérer les accès', onclick: () => { fermerMenu(); fenetreAcces(); } }), h('button', { type: 'button', text: 'Se déconnecter', onclick: () => sb.auth.signOut().then(() => location.reload()) })]));

/* ---------- connexion ---------- */
let mode = 'connexion', demarre = false;
const TX = {
  connexion: ['Suivi des prospects AFC', 'Connectez-vous avec l’adresse e-mail qui a été autorisée.', 'Se connecter', 'Première visite ? Créer mon compte'],
  creation: ['Créer mon compte', 'Utilisez l’adresse qui a été autorisée et choisissez un mot de passe d’au moins 8 caractères.', 'Créer mon compte', 'Retour à la connexion'],
  oubli: ['Mot de passe oublié', 'Indiquez votre adresse : vous recevrez un lien pour en choisir un nouveau.', 'Recevoir le lien', 'Retour à la connexion'],
  nouveau: ['Nouveau mot de passe', 'Choisissez un mot de passe d’au moins 8 caractères.', 'Enregistrer', ''],
  refus: ['Accès à demander', '', '', 'Utiliser une autre adresse']
};
function dit(t, ok) { $('e-msg').textContent = t || ''; $('e-msg').className = ok ? 'ok' : ''; }
function porte(m, mail) {
  mode = m; dit(''); $('entree').hidden = false; $('app').hidden = true; const [t, x, b, l] = TX[m];
  $('e-titre').textContent = t; $('e-texte').textContent = m === 'refus' ? 'L’adresse ' + mail + ' n’a pas encore accès au suivi. Demandez à Ghada Ben Meriam, chez Medcretech, de l’ajouter, puis rechargez la page.' : x;
  $('e-ok').textContent = b; $('e-ok').hidden = !b; $('e-mode').textContent = l; $('e-mode').hidden = !l; $('e-oubli').hidden = m !== 'connexion'; $('e-l-email').hidden = m === 'nouveau' || m === 'refus'; $('e-l-passe').hidden = m === 'oubli' || m === 'refus';
  $('e-passe').autocomplete = m === 'connexion' ? 'current-password' : 'new-password';
}
$('e-mode').addEventListener('click', () => { if (mode === 'refus') sb.auth.signOut().then(() => location.reload()); else porte(mode === 'connexion' ? 'creation' : 'connexion'); });
$('e-oubli').addEventListener('click', () => porte('oubli'));
$('f-entree').addEventListener('submit', async (e) => {
  e.preventDefault(); const email = $('e-email').value.trim().toLowerCase(), password = $('e-passe').value, ici = location.origin + location.pathname;
  if (mode !== 'nouveau' && !mailValide(email)) return dit('Indiquez votre adresse e-mail.'); if (mode !== 'oubli' && password.length < 8) return dit(mode === 'connexion' ? 'Adresse ou mot de passe incorrect.' : 'Le mot de passe doit faire au moins 8 caractères.');
  $('e-ok').disabled = true;
  try {
    if (mode === 'connexion') { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) dit(/confirm/i.test(error.message) ? 'Confirmez d’abord votre adresse avec l’e-mail reçu, puis reconnectez-vous.' : /fetch|network/i.test(error.message) ? 'Connexion au service impossible. Vérifiez votre accès internet.' : 'Adresse ou mot de passe incorrect.'); }
    else if (mode === 'creation') { const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: ici } }); if (error) dit(/registered/i.test(error.message) ? 'Un compte existe déjà pour cette adresse. Revenez à la connexion.' : 'Création impossible pour le moment. Réessayez dans quelques minutes.'); else if (!data.session) { porte('connexion'); dit('Medcretech vient de vous envoyer un e-mail. Cliquez sur son lien, puis connectez-vous ici. Pensez à regarder dans les indésirables.', true); } }
    else if (mode === 'oubli') { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: ici }); dit(error ? 'Envoi impossible pour le moment. Réessayez dans quelques minutes.' : 'Si cette adresse a un compte, un e-mail vient de partir.', !error); }
    else { const { error } = await sb.auth.updateUser({ password }); if (error) dit('Enregistrement impossible. Redemandez un lien.'); else { $('e-passe').value = ''; mode = 'connexion'; entrer(); } }
  } finally { $('e-ok').disabled = false; }
});
async function entrer() {
  const { data } = await sb.auth.getSession(), se = data && data.session;
  if (!se) { porte('connexion'); if (lienPerime) { dit('Ce lien a expiré ou a déjà servi. Essayez de vous connecter ; sinon, demandez un nouveau lien avec « Mot de passe oublié ».'); history.replaceState(null, '', location.pathname); } return; }
  const mail = (se.user.email || '').toLowerCase(), { data: moi, error } = await sb.from('afc_acces').select('email,nom,equipe,role').eq('email', mail).maybeSingle();
  if (mode === 'nouveau') return;
  if (error) { porte('connexion'); return dit('Le suivi ne répond pas. Rechargez la page dans un instant.'); } if (!moi) return porte('refus', mail);
  if (demarre) { $('entree').hidden = true; $('app').hidden = false; return; } demarre = true;
  S.moi = { ...moi, nom: moi.nom || moi.email }; S.med = moi.equipe === 'medcretech'; S.admin = moi.role === 'admin'; S.ecrit = moi.role !== 'lecture';
  $('entree').hidden = true; $('app').hidden = false; $('compte').textContent = S.moi.nom.replace(/^M\.\s*/, '').split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase(); $('compte').classList.toggle('afc', !S.med); $('compte').setAttribute('aria-label', 'Compte de ' + S.moi.nom);
  $('vue').replaceChildren(h('p.attente', { text: 'Chargement des prospects…' }));
  try { await charger(); } catch (e) { demarre = false; $('vue').replaceChildren(h('p.attente', null, 'Les prospects ne se chargent pas. ', h('button.lien', { type: 'button', text: 'Réessayer', onclick: () => location.reload() }))); return; }
  route(); ecouter();
}
if (!sb) { porte('connexion'); dit('La page ne s’est pas chargée en entier. Rechargez-la.'); }
else { sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') porte('nouveau'); else if (ev === 'SIGNED_IN' && mode !== 'nouveau' && !demarre) setTimeout(entrer, 0); else if (ev === 'SIGNED_OUT' && demarre) location.reload(); }); entrer(); }
})();
