// Devis Lefort : devis par lots à partir du métré du relevé de chantier, avec les tarifs et les mentions de l'entreprise.
// Tout reste sur l'appareil (localStorage). PDF par l'impression du navigateur, nommé pour le dossier 03_Devis du chantier.
{
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const dateFr = (s) => (s ? new Date(s + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const nb = (v) => { const n = parseFloat(String(v ?? '').replace(/\s|€/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const fq = (n) => (n ? String(+(+n).toFixed(3)).replace('.', ',') : '');
const fpu = (n) => (n ? (+n).toFixed(2).replace('.', ',') : '');
const euro = (n) => (Math.round((n || 0) * 100) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const pct = (t) => String(t).replace('.', ',') + ' %';
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '');

const KEY = 'devis-lefort', IMPORT_KEY = 'devis-import';
const TVAS = [5.5, 10, 20];
const UNITES = ['m²', 'ml', 'm³', 'u', 'forfait', 'h', 'jour', 'kg', 't', 'ens'];
const STATUTS = ['Brouillon', 'Envoyé', 'Accepté', 'Refusé'];

// Ouvrages types des métiers de l'entreprise. Prix à 0 : chacun met SES prix une fois dans « Mes tarifs ».
// TVA proposée : 5,5 % isolation (rénovation énergétique), 10 % rénovation de logement de plus de 2 ans, 20 % neuf.
const BIBLIO0 = [
  ['Installation de chantier', 'Installation, repli et nettoyage de chantier', 'forfait', 10],
  ['Installation de chantier', 'Échafaudage de façade : montage, location et démontage', 'm²', 10],
  ['Installation de chantier', 'Benne et évacuation des gravats en décharge agréée', 'u', 10],
  ['Installation de chantier', 'Protection des abords, sols et menuiseries', 'forfait', 10],
  ['Maçonnerie', 'Démolition de maçonnerie et évacuation', 'm³', 10],
  ['Maçonnerie', 'Ouverture dans mur porteur avec étaiement et linteau', 'u', 10],
  ['Maçonnerie', 'Terrassement en fouilles', 'm³', 20],
  ['Maçonnerie', 'Fondations en béton armé', 'm³', 20],
  ['Maçonnerie', 'Dalle béton armé ép. 12 cm sur hérisson', 'm²', 20],
  ['Maçonnerie', 'Mur en blocs béton de 20 cm', 'm²', 20],
  ['Maçonnerie', 'Chaînage horizontal ou vertical béton armé', 'ml', 20],
  ['Maçonnerie', 'Reprise de maçonnerie en pierre', 'm²', 10],
  ['Maçonnerie', 'Chape ciment', 'm²', 10],
  ['Couverture', 'Dépose de couverture existante et évacuation', 'm²', 10],
  ['Couverture', 'Écran sous-toiture HPV', 'm²', 10],
  ['Couverture', 'Contre-liteaux et liteaux', 'm²', 10],
  ['Couverture', 'Fourniture et pose de tuiles', 'm²', 10],
  ['Couverture', 'Faîtage scellé ou à sec ventilé', 'ml', 10],
  ['Couverture', 'Rives', 'ml', 10],
  ['Couverture', 'Noue zinc', 'ml', 10],
  ['Couverture', 'Gouttière zinc demi-ronde', 'ml', 10],
  ['Couverture', 'Descente d\'eaux pluviales zinc', 'ml', 10],
  ['Couverture', 'Fenêtre de toit avec raccord d\'étanchéité', 'u', 10],
  ['Couverture', 'Traitement et démoussage de toiture', 'm²', 10],
  ['Enduit / façade', 'Nettoyage de façade haute pression', 'm²', 10],
  ['Enduit / façade', 'Piquage d\'enduit existant', 'm²', 10],
  ['Enduit / façade', 'Traitement des fissures (ouverture, armature, rebouchage)', 'ml', 10],
  ['Enduit / façade', 'Enduit monocouche finition grattée', 'm²', 10],
  ['Enduit / façade', 'Enduit à la chaux en trois couches', 'm²', 10],
  ['Enduit / façade', 'Rejointoiement de pierres à la chaux', 'm²', 10],
  ['Enduit / façade', 'Encadrements et modénatures', 'ml', 10],
  ['ITE (isolation par l\'extérieur)', 'Isolant PSE graphité collé-chevillé (épaisseur et R à préciser)', 'm²', 5.5],
  ['ITE (isolation par l\'extérieur)', 'Isolant laine de roche collé-chevillé (épaisseur et R à préciser)', 'm²', 5.5],
  ['ITE (isolation par l\'extérieur)', 'Rail de départ aluminium', 'ml', 5.5],
  ['ITE (isolation par l\'extérieur)', 'Sous-enduit armé de treillis de verre', 'm²', 5.5],
  ['ITE (isolation par l\'extérieur)', 'Enduit de finition', 'm²', 5.5],
  ['ITE (isolation par l\'extérieur)', 'Retours de tableaux et voussures isolés', 'ml', 5.5],
  ['ITE (isolation par l\'extérieur)', 'Appuis de fenêtre aluminium', 'u', 5.5],
  ['ITE (isolation par l\'extérieur)', 'Déport de descentes, luminaires, boîtiers', 'u', 5.5],
  ['Isolation intérieure', 'Isolation des combles perdus par soufflage (R à préciser)', 'm²', 5.5],
  ['Isolation intérieure', 'Doublage isolant collé (R à préciser)', 'm²', 5.5],
  ['Rénovation intérieure', 'Cloison en plaques de plâtre sur ossature', 'm²', 10],
  ['Rénovation intérieure', 'Faux plafond en plaques de plâtre', 'm²', 10],
  ['Rénovation intérieure', 'Peinture des murs (2 couches)', 'm²', 10],
  ['Rénovation intérieure', 'Peinture des plafonds (2 couches)', 'm²', 10],
  ['Rénovation intérieure', 'Carrelage au sol', 'm²', 10],
  ['Rénovation intérieure', 'Plinthes', 'ml', 10],
  ['Divers', 'Main-d\'œuvre', 'h', 10],
  ['Divers', 'Déplacement', 'forfait', 10],
];

const ENT0 = {
  nom: 'Lefort', forme: '', adresse: '', ville: '', tel: '', email: '', siret: '', tva: '', rm: '',
  assureur: '', police: '', zone: 'France métropolitaine', rge: '', mediateur: '',
  validite: 90, acompte: 30, paiement: 'Acompte à la commande, solde à la réception des travaux. Paiement par virement ou chèque.',
};
const ENT_OBLIG = [['siret', 'SIRET'], ['adresse', 'adresse'], ['assureur', 'assureur décennale'], ['police', 'n° de police décennale'], ['mediateur', 'médiateur de la consommation']];

let S;
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && d.devis) return d; } catch (e) { /* données illisibles : on repart à neuf */ }
  return { v: 1, ent: { ...ENT0 }, biblio: BIBLIO0.map(([lot, des, u, tva]) => ({ id: uid(), lot, des, u, pu: 0, tva })), devis: [] };
}
let saveT;
function save() {
  $('#save').textContent = '…';
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(S)); $('#save').textContent = 'Enregistré ✓'; Cloud.soon(); }
    catch (e) { $('#save').textContent = '⚠ Non enregistré'; toast('Impossible d\'enregistrer : ' + e.message); }
  }, 250);
}
const touch = (d) => { if (d) d.maj = Date.now(); save(); };

function toast(msg, ms = 3200) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms);
}
function dialog(html, onOpen) { $('#ovbody').innerHTML = html; $('#ov').hidden = false; if (onOpen) onOpen($('#ovbody')); }
function closeDialog() { $('#ov').hidden = true; $('#ovbody').innerHTML = ''; }
$('#ov').addEventListener('click', (e) => { if (e.target.id === 'ov') closeDialog(); });
function ask(msg, ok = 'Confirmer') {
  return new Promise((res) => {
    dialog(`<h2>${esc(msg)}</h2><div class="row"><button class="btn del" data-r="1">${esc(ok)}</button><button class="btn" data-r="0">Annuler</button></div>`, (b) => {
      b.onclick = (e) => { const r = e.target.closest('[data-r]'); if (r) { closeDialog(); res(r.dataset.r === '1'); } };
    });
  });
}

// ---------- Calculs ----------
const numDevis = (d) => `D-${d.num || 'SANS-NUMERO'}-V${d.version}`;
const nomPdf = (d) => `${d.date || today()}_Devis_V${d.version}_${slug(d.num || 'sans-numero')}_${slug(d.client).toUpperCase() || 'CLIENT'}`;
function totaux(d) {
  const r = Math.min(100, Math.max(0, nb(d.remise))) / 100, parT = {};
  let ht = 0;
  for (const l of d.lignes) if (l.t === 'l') { const m = nb(l.q) * nb(l.pu); ht += m; parT[l.tva] = (parT[l.tva] || 0) + m; }
  let tva = 0;
  const det = Object.entries(parT).map(([t, m]) => { const base = m * (1 - r), v = base * +t / 100; tva += v; return { t: +t, base, v }; }).filter((x) => x.base).sort((a, b) => a.t - b.t);
  const htN = ht * (1 - r), ttc = htN + tva;
  return { ht, remise: ht * r, htN, det, tva, ttc, acompte: ttc * nb(d.acompte) / 100 };
}
// Sous-totaux par lot : { idLot: montant }
function sousTotaux(d) {
  const st = {}; let cur = null;
  for (const l of d.lignes) { if (l.t === 'lot') { cur = l.id; st[cur] = 0; } else if (l.t === 'l' && cur) st[cur] += nb(l.q) * nb(l.pu); }
  return st;
}

// ---------- Vues ----------
function vHome() {
  const miss = ENT_OBLIG.filter(([k]) => !S.ent[k]).map(([, l]) => l);
  const sansPrix = S.biblio.filter((b) => !b.pu).length;
  const list = S.devis.slice().sort((a, b) => b.maj - a.maj).map((d) => {
    const t = totaux(d);
    return `<button class="item" data-a="open" data-id="${d.id}"><h3>${esc(numDevis(d))} · ${esc(d.client || 'Client ?')}${d.commune ? ' · ' + esc(d.commune) : ''}</h3>
      <p>${esc(d.objet || 'Objet à compléter')}</p>
      <div class="tags"><span class="tag ${d.statut === 'Accepté' ? 'ok' : d.statut === 'Refusé' ? 'todo' : ''}">${esc(d.statut)}</span>
      <span class="tag">${euro(t.htN)} HT</span><span class="tag">${euro(t.ttc)} TTC</span><span class="tag">${esc(dateFr(d.date))}</span></div></button>`;
  }).join('');
  return `${miss.length ? `<div class="warnbox"><b>À compléter une fois dans « Mon entreprise » :</b> ${esc(miss.join(', '))}. Ces mentions sont obligatoires sur un devis.</div>` : ''}
  ${sansPrix ? `<div class="warnbox">${sansPrix} ouvrage${sansPrix > 1 ? 's' : ''} sans prix dans « Mes tarifs ». Mets tes prix une fois : ils seront repris dans chaque devis.</div>` : ''}
  <div class="card"><h2>Nouveau devis</h2>
    <div class="row"><button class="btn p" data-a="new">Nouveau devis</button>
    <button class="btn b" data-a="csv">Depuis un métré (metre.csv)</button></div>
    <p class="hint">Depuis la tablette : dans l'appli <a href="../releve/">Relevé</a>, page du chantier, bouton « Faire le devis ». Au bureau : « Depuis un métré » et choisir <code>metre.csv</code> dans <code>01_Releve_Etat_des_lieux</code> du chantier.</p></div>
  ${list ? `<div class="list">${list}</div>` : '<div class="card empty"><b>Aucun devis pour l\'instant</b>Crée ton premier devis ci-dessus.</div>'}
  <div class="grid2" style="margin-top:14px">
    <div class="card"><h2>Mon entreprise</h2><p class="hint">Nom, SIRET, assurance décennale, médiateur, conditions de paiement : imprimés sur chaque devis.</p><button class="btn" data-go="#ent">Ouvrir</button></div>
    <div class="card"><h2>Mes tarifs</h2><p class="hint">${S.biblio.length} ouvrages (installation, maçonnerie, couverture, enduit, ITE, isolation, rénovation) avec ton prix, ton unité et ta TVA.</p><button class="btn" data-go="#tarifs">Ouvrir</button></div>
    <div class="card"><h2>Sauvegarde</h2><p class="hint">Les devis et les tarifs restent sur cet appareil. Exporte une sauvegarde pour les garder ou les passer sur l'ordinateur du bureau.</p>
      <div class="row"><button class="btn" data-a="exp">Exporter</button><button class="btn" data-a="imp">Importer</button></div></div>
  </div>`;
}

function opt(list, v, lab = (x) => x) { return list.map((x) => `<option value="${esc(x)}"${String(x) === String(v) ? ' selected' : ''}>${esc(lab(x))}</option>`).join(''); }

function ligneRow(l) {
  if (l.t === 'lot') return `<tr class="lot" data-l="${l.id}"><td colspan="5"><input data-lf="des" value="${esc(l.des)}" aria-label="Nom du lot" placeholder="Nom du lot"></td>
    <td class="tot" data-st="${l.id}"></td><td class="act">${actBtns(l)}</td></tr>`;
  if (l.t === 'txt') return `<tr data-l="${l.id}"><td class="des" colspan="6"><textarea data-lf="des" aria-label="Texte" placeholder="Texte libre (précisions, variante, option…)">${esc(l.des)}</textarea></td><td class="act">${actBtns(l)}</td></tr>`;
  return `<tr data-l="${l.id}" class="${nb(l.pu) ? '' : 'zero'}"><td class="des"><textarea data-lf="des" aria-label="Désignation">${esc(l.des)}</textarea></td>
    <td><select data-lf="u" aria-label="Unité">${opt(UNITES.includes(l.u) ? UNITES : [l.u, ...UNITES], l.u)}</select></td>
    <td><input class="n" data-lf="q" inputmode="decimal" value="${esc(fq(l.q))}" placeholder="Qté" aria-label="Quantité"></td>
    <td class="pu"><input class="n" data-lf="pu" inputmode="decimal" value="${esc(fpu(l.pu))}" placeholder="PU HT €" aria-label="Prix unitaire HT"></td>
    <td><select data-lf="tva" aria-label="TVA">${opt(TVAS, l.tva, pct)}</select></td>
    <td class="tot" data-lt="${l.id}">${euro(nb(l.q) * nb(l.pu))}</td><td class="act">${actBtns(l)}</td></tr>`;
}
const actBtns = (l) => `<button class="btn sm ghost" data-a="up" data-id="${l.id}" aria-label="Monter">↑</button><button class="btn sm ghost" data-a="down" data-id="${l.id}" aria-label="Descendre">↓</button><button class="btn sm ghost del" data-a="delL" data-id="${l.id}" aria-label="Supprimer la ligne">✕</button>`;

function metreChips(d) {
  const m = d.metre; if (!m) return '';
  const T = m.tot || {}, items = [['sol', 'Sol', 'm²'], ['plafond', 'Plafond', 'm²'], ['mursN', 'Murs nets', 'm²'], ['plinthes', 'Plinthes', 'ml'], ['portes', 'Portes', 'u'], ['fenetres', 'Fenêtres', 'u'], ['radiateurs', 'Radiateurs', 'u']];
  const chip = (v, lab, u) => (v ? `<button class="chip" data-a="chip" data-v="${v}">${esc(lab)} : ${fq(v)} ${u}</button>` : '');
  return `<div class="card"><h2>Métré du relevé</h2><p class="hint">Touche une case « Quantité », puis une valeur ci-dessous pour la mettre dedans.</p>
    <div class="chips">${items.map(([k, l, u]) => chip(T[k], l + ' total', u)).join('')}</div>
    ${(m.pieces || []).length ? `<details style="margin-top:10px"><summary>Par pièce</summary>${m.pieces.map((p) => `<p style="margin:10px 0 4px"><b>${esc(p.nom)}</b></p><div class="chips">${items.slice(0, 4).map(([k, l, u]) => chip(p[k], l, u)).join('')}</div>`).join('')}</details>` : ''}
    <p class="hint" style="margin-top:10px">Mesures intérieures : pour une façade, une toiture ou une ITE, compte les surfaces extérieures à part.</p></div>`;
}

function totalsHtml(d) {
  const t = totaux(d);
  return `<div><span>Total HT</span><b>${euro(t.ht)}</b></div>
    ${t.remise ? `<div><span>Remise ${pct(nb(d.remise))}</span><span>− ${euro(t.remise)}</span></div><div><span>Total HT après remise</span><b>${euro(t.htN)}</b></div>` : ''}
    ${t.det.map((x) => `<div><span>TVA ${pct(x.t)} sur ${euro(x.base)}</span><span>${euro(x.v)}</span></div>`).join('')}
    <div class="big"><span>Total TTC</span><span>${euro(t.ttc)}</span></div>
    ${t.acompte ? `<div><span>Acompte ${pct(nb(d.acompte))} à la commande</span><b>${euro(t.acompte)}</b></div>` : ''}`;
}

function vDevis(d) {
  const lignes = d.lignes.map(ligneRow).join('');
  const t = totaux(d), sansPrix = d.lignes.filter((l) => l.t === 'l' && !nb(l.pu)).length;
  return `<div class="card"><h2>Client et chantier <span class="n">${esc(numDevis(d))}</span></h2><div class="fields">
      <label class="f">N° de chantier (registre)<input data-df="num" value="${esc(d.num)}" placeholder="${new Date().getFullYear()}-001"></label>
      <label class="f">Client<input data-df="client" value="${esc(d.client)}"></label>
      <label class="f">Adresse du client<input data-df="adrClient" value="${esc(d.adrClient)}" placeholder="Rue, CP Ville"></label>
      <label class="f">Téléphone<input data-df="tel" type="tel" value="${esc(d.tel)}"></label>
      <label class="f">E-mail<input data-df="email" type="email" value="${esc(d.email)}"></label>
      <label class="f">Adresse du chantier<input data-df="adresse" value="${esc(d.adresse)}" placeholder="Si différente"></label>
      <label class="f">Commune du chantier<input data-df="commune" value="${esc(d.commune)}"></label>
      <label class="f">Date du devis<input data-df="date" type="date" value="${esc(d.date)}"></label>
      <label class="f">Début prévu des travaux<input data-df="debut" value="${esc(d.debut)}" placeholder="Ex. mars 2027"></label>
      <label class="f">Durée estimée<input data-df="duree" value="${esc(d.duree)}" placeholder="Ex. 3 semaines"></label>
      <label class="f">Statut<select data-df="statut">${opt(STATUTS, d.statut)}</select></label>
    </div><label class="f" style="margin-top:10px">Objet des travaux<input data-df="objet" value="${esc(d.objet)}" placeholder="Ex. Isolation thermique par l'extérieur des façades nord et ouest"></label></div>
  ${metreChips(d)}
  <div class="card"><h2>Lignes du devis</h2>
    ${sansPrix ? `<div class="warnbox">${sansPrix} ligne${sansPrix > 1 ? 's' : ''} sans prix (encadrée${sansPrix > 1 ? 's' : ''} en rouge).</div>` : ''}
    <div class="scrollx"><table class="lg"><thead><tr><th style="width:44%">Désignation</th><th>Unité</th><th>Quantité</th><th>PU HT (€)</th><th>TVA</th><th style="text-align:right">Total HT</th><th></th></tr></thead>
    <tbody>${lignes || '<tr><td colspan="7" class="hint">Commence par un lot (ex. « Couverture »), puis ajoute les ouvrages depuis tes tarifs.</td></tr>'}</tbody></table></div>
    <div class="row" style="margin-top:12px"><button class="btn p" data-a="addB">+ Ouvrage de mes tarifs</button><button class="btn" data-a="addLot">+ Lot</button><button class="btn" data-a="addL">+ Ligne libre</button><button class="btn" data-a="addT">+ Texte</button></div>
  </div>
  <div class="grid2">
    <div class="card"><h2>Conditions</h2><div class="fields">
      <label class="f">Remise (%)<input data-df="remise" inputmode="decimal" value="${esc(fq(d.remise))}"></label>
      <label class="f">Acompte (%)<input data-df="acompte" inputmode="decimal" value="${esc(fq(d.acompte))}"></label>
      <label class="f">Validité (jours)<input data-df="validite" inputmode="numeric" value="${esc(d.validite)}"></label></div>
      <label class="f" style="margin-top:10px">Remarques imprimées sur le devis<textarea data-df="notes" placeholder="Exclusions, options, ce qui reste à la charge du client…">${esc(d.notes)}</textarea></label></div>
    <div class="card"><h2>Total</h2><div class="totals" id="totals">${totalsHtml(d)}</div></div>
  </div>
  <div class="card"><h2>Envoyer et classer</h2>
    <p class="hint">« Imprimer / PDF » puis « Enregistrer en PDF » : le fichier s'appelle <b>${esc(nomPdf(d))}.pdf</b>. Range-le dans <code>03_Devis</code> du chantier.</p>
    ${Cloud.connected() ? `<p class="hint">Ou « Ranger dans le dossier du chantier » : le devis arrive dans <code>${esc(Cloud.dossierChemin(d))}/03_Devis</code> (page à ouvrir et imprimer au bureau).</p>` : ''}
    <div class="row"><button class="btn p" data-a="print">Imprimer / PDF</button>${Cloud.connected() ? '<button class="btn b" data-a="ranger">Ranger dans le dossier du chantier</button>' : ''}<button class="btn b" data-a="version">Nouvelle version (V${d.version + 1})</button><button class="btn" data-a="dup">Dupliquer pour un autre client</button></div>
    <p class="hint" style="margin-top:12px" id="regline">Registre du bureau, ligne ${esc(d.num || '?')} : « Devis HT » = <b>${euro(t.htN)}</b>, statut <b>${d.statut === 'Accepté' ? '4-Accepté' : d.statut === 'Refusé' ? 'Perdu / refusé' : '3-Devis envoyé'}</b>.</p>
    ${t.det.some((x) => x.t < 20) ? '<p class="hint">TVA à 5,5 % ou 10 % : faire remplir et signer au client l\'attestation de TVA réduite (à ranger dans <code>09_Client_Admin_Aides</code>).</p>' : ''}
    <div class="row"><button class="btn ghost del" data-a="delD">Supprimer ce devis</button></div></div>`;
}

function vEnt() {
  const e = S.ent, f = (k, l, ph = '', type = 'text') => `<label class="f">${l}<input data-ef="${k}" type="${type}" value="${esc(e[k])}" placeholder="${esc(ph)}"></label>`;
  return `<div class="card"><h2>Identité</h2><div class="fields">
    ${f('nom', 'Nom de l\'entreprise')}${f('forme', 'Forme et capital', 'Ex. SARL au capital de 10 000 €')}
    ${f('adresse', 'Adresse')}${f('ville', 'Code postal et ville')}${f('tel', 'Téléphone', '', 'tel')}${f('email', 'E-mail', '', 'email')}
    ${f('siret', 'SIRET')}${f('tva', 'N° de TVA intracommunautaire')}${f('rm', 'Immatriculation (RM / RCS)', 'Ex. RM 123 456 789 Lozère')}</div></div>
  <div class="card"><h2>Assurance et qualifications</h2><p class="hint">L'assurance décennale (assureur, n° de police, zone couverte) doit figurer sur chaque devis. Le n° RGE est utile pour les aides (MaPrimeRénov', CEE) sur l'ITE et l'isolation.</p><div class="fields">
    ${f('assureur', 'Assureur décennale (nom et adresse)')}${f('police', 'N° de police')}${f('zone', 'Zone couverte')}${f('rge', 'Qualification RGE / Qualibat (n°)')}
    ${f('mediateur', 'Médiateur de la consommation (nom, site)')}</div></div>
  <div class="card"><h2>Conditions par défaut</h2><div class="fields">
    ${f('validite', 'Validité du devis (jours)')}${f('acompte', 'Acompte à la commande (%)')}</div>
    <label class="f" style="margin-top:10px">Conditions de paiement<textarea data-ef="paiement">${esc(e.paiement)}</textarea></label></div>`;
}

function vTarifs() {
  const lots = [...new Set(S.biblio.map((b) => b.lot))];
  const rows = lots.map((lot) => `<tr class="lot"><td colspan="6"><b>${esc(lot)}</b></td></tr>` + S.biblio.filter((b) => b.lot === lot).map((b) => `<tr data-b="${b.id}" class="${b.pu ? '' : 'zero'}">
    <td class="des"><textarea data-bf="des" aria-label="Désignation">${esc(b.des)}</textarea></td>
    <td><select data-bf="u" aria-label="Unité">${opt(UNITES.includes(b.u) ? UNITES : [b.u, ...UNITES], b.u)}</select></td>
    <td class="pu"><input class="n" data-bf="pu" inputmode="decimal" value="${esc(fpu(b.pu))}" aria-label="Prix unitaire HT"></td>
    <td><select data-bf="tva" aria-label="TVA">${opt(TVAS, b.tva, pct)}</select></td>
    <td><input data-bf="lot" value="${esc(b.lot)}" aria-label="Lot" list="lots"></td>
    <td class="act"><button class="btn sm ghost del" data-a="delB" data-id="${b.id}" aria-label="Supprimer">✕</button></td></tr>`).join('')).join('');
  return `<div class="card"><h2>Mes tarifs</h2><p class="hint">Tes prix HT, fourniture et pose. Un prix changé ici sert pour les prochains devis (les devis déjà faits ne bougent pas). Les ouvrages sans prix sont encadrés en rouge.</p>
    <datalist id="lots">${lots.map((l) => `<option value="${esc(l)}">`).join('')}</datalist>
    <div class="scrollx"><table class="lg"><thead><tr><th style="width:46%">Désignation</th><th>Unité</th><th>PU HT (€)</th><th>TVA</th><th>Lot</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="row" style="margin-top:12px"><button class="btn p" data-a="newB">+ Ajouter un ouvrage</button></div></div>`;
}

// ---------- Impression ----------
function printHtml(d) {
  const e = S.ent, t = totaux(d), st = sousTotaux(d);
  const rows = []; let curLot = null;
  const closeLot = () => { if (curLot) rows.push(`<tr class="st"><td colspan="5" class="r">Sous-total ${esc(curLot.des)}</td><td class="r">${euro(st[curLot.id])}</td></tr>`); };
  // Un lot sans ouvrage n'est pas imprimé
  const vides = new Set(); let lotC = null;
  for (const l of d.lignes) { if (l.t === 'lot') { lotC = l.id; vides.add(l.id); } else if (lotC) vides.delete(lotC); }
  for (const l of d.lignes) {
    if (l.t === 'lot' && vides.has(l.id)) { closeLot(); curLot = null; continue; }
    if (l.t === 'lot') { closeLot(); curLot = l; rows.push(`<tr class="lot"><td colspan="6">${esc(l.des)}</td></tr>`); }
    else if (l.t === 'txt') rows.push(`<tr><td colspan="6"><i>${esc(l.des).replace(/\n/g, '<br>')}</i></td></tr>`);
    else rows.push(`<tr><td>${esc(l.des).replace(/\n/g, '<br>')}</td><td>${esc(l.u)}</td><td class="r">${fq(l.q)}</td><td class="r">${euro(nb(l.pu))}</td><td class="r">${pct(l.tva)}</td><td class="r">${euro(nb(l.q) * nb(l.pu))}</td></tr>`);
  }
  closeLot();
  const ent = [e.forme, e.adresse, e.ville, [e.tel, e.email].filter(Boolean).join(' · '), e.siret && 'SIRET ' + e.siret, e.tva && 'TVA ' + e.tva, e.rm, e.rge && 'RGE / Qualibat ' + e.rge].filter(Boolean).map(esc).join('<br>');
  const reduit = t.det.some((x) => x.t < 20);
  return `<div class="hd"><div class="ent"><b>${esc(e.nom)}</b><br>${ent}</div>
    <div class="cli"><b>${esc(d.client)}</b><br>${esc(d.adrClient)}${d.tel ? '<br>' + esc(d.tel) : ''}${d.email ? '<br>' + esc(d.email) : ''}</div></div>
  <h1>Devis n° ${esc(numDevis(d))}</h1>
  <p>Date : ${esc(dateFr(d.date))} · Valable ${esc(d.validite)} jours, jusqu'au ${esc(dateFr(addDays(d.date, nb(d.validite))))}<br>
  Chantier : ${esc([d.adresse, d.commune].filter(Boolean).join(', ') || d.adrClient)}${d.objet ? '<br>Objet : <b>' + esc(d.objet) + '</b>' : ''}<br>
  Début prévu : ${esc(d.debut || 'à convenir')} · Durée estimée : ${esc(d.duree || 'à préciser')}</p>
  <table><thead><tr><th>Désignation</th><th>Unité</th><th class="r">Quantité</th><th class="r">PU HT</th><th class="r">TVA</th><th class="r">Total HT</th></tr></thead><tbody>${rows.join('')}</tbody></table>
  <table class="tt"><tr><td>Total HT</td><td class="r">${euro(t.ht)}</td></tr>
    ${t.remise ? `<tr><td>Remise ${pct(nb(d.remise))}</td><td class="r">− ${euro(t.remise)}</td></tr><tr><td>Total HT après remise</td><td class="r">${euro(t.htN)}</td></tr>` : ''}
    ${t.det.map((x) => `<tr><td>TVA ${pct(x.t)} sur ${euro(x.base)}</td><td class="r">${euro(x.v)}</td></tr>`).join('')}
    <tr class="big"><td>Total TTC</td><td class="r">${euro(t.ttc)}</td></tr>
    ${t.acompte ? `<tr><td>Acompte ${pct(nb(d.acompte))} à la commande</td><td class="r">${euro(t.acompte)}</td></tr>` : ''}</table>
  ${d.notes ? `<p><b>Remarques :</b> ${esc(d.notes).replace(/\n/g, '<br>')}</p>` : ''}
  <div class="ment"><p><b>Conditions de paiement :</b> ${esc(e.paiement)}</p>
  <p>Devis gratuit. Prix en euros, fourniture et pose comprises sauf mention contraire. Tout travail non prévu au présent devis fera l'objet d'un avenant signé.</p>
  ${reduit ? '<p>TVA à taux réduit applicable aux travaux dans un logement achevé depuis plus de deux ans, sous réserve de l\'attestation remise et signée par le client.</p>' : ''}
  <p>Assurance décennale : ${esc(e.assureur || '……')}, police n° ${esc(e.police || '……')}, couverture : ${esc(e.zone || '……')}.</p>
  ${e.mediateur ? `<p>En cas de litige, le client consommateur peut recourir gratuitement au médiateur de la consommation : ${esc(e.mediateur)}.</p>` : ''}</div>
  <div class="sig"><div><b>L'entreprise</b><br>${esc(e.nom)}</div><div><b>Le client</b> : date, signature et mention manuscrite « Devis reçu avant l'exécution des travaux, bon pour accord »</div></div>`;
}
function addDays(s, n) { const d = new Date((s || today()) + 'T12:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function imprimer(d) {
  $('#print').innerHTML = printHtml(d);
  const old = document.title; document.title = nomPdf(d); // nom proposé pour le PDF
  window.print();
  setTimeout(() => { document.title = old; }, 1000);
}

// ---------- Création, import ----------
function newDevis(o = {}) {
  const d = { id: uid(), num: '', client: '', adrClient: '', tel: '', email: '', adresse: '', commune: '', objet: '', date: today(), debut: '', duree: '',
    statut: 'Brouillon', version: 1, remise: 0, acompte: nb(S.ent.acompte), validite: nb(S.ent.validite) || 90, notes: '', lignes: [], metre: null, maj: Date.now(), ...o };
  S.devis.push(d); touch(d); return d;
}
// metre.csv du relevé : « Pièce;Niveau;Sol (m²);Plafond (m²);Murs nets (m²);Plinthes (ml);Portes;Fenêtres;Radiateurs;… », ligne « Total » à la fin.
function parseMetreCsv(txt) {
  const rows = txt.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).map((l) => l.split(';').map((v) => v.replace(/^"|"$/g, '')));
  const h = rows.shift() || [], ix = (s) => h.findIndex((x) => x.startsWith(s));
  const cols = { sol: ix('Sol'), plafond: ix('Plafond'), mursN: ix('Murs nets'), plinthes: ix('Plinthes'), portes: ix('Portes'), fenetres: ix('Fenêtres'), radiateurs: ix('Radiateurs') };
  if (cols.sol < 0) throw new Error('ce n\'est pas un métré du relevé');
  const get = (r) => Object.fromEntries(Object.entries(cols).map(([k, i]) => [k, i >= 0 ? nb(r[i]) : 0]));
  const tot = rows.find((r) => r[0] === 'Total'), pieces = rows.filter((r) => r[0] !== 'Total').map((r) => ({ nom: r[0], ...get(r) }));
  return { tot: tot ? get(tot) : {}, pieces };
}
function lignesDepuisTravaux(trav) {
  const t = (trav || '').toLowerCase(), lots = [];
  const map = [['ite', 'ITE (isolation par l\'extérieur)'], ['isolation', 'ITE (isolation par l\'extérieur)'], ['couv', 'Couverture'], ['toit', 'Couverture'], ['enduit', 'Enduit / façade'], ['façade', 'Enduit / façade'], ['facade', 'Enduit / façade'], ['maçon', 'Maçonnerie'], ['macon', 'Maçonnerie'], ['neuf', 'Maçonnerie'], ['réno', 'Rénovation intérieure'], ['reno', 'Rénovation intérieure']];
  for (const [k, lot] of map) if (t.includes(k) && !lots.includes(lot)) lots.push(lot);
  return ['Installation de chantier', ...lots].map((des) => ({ id: uid(), t: 'lot', des }));
}
function importRelevé() {
  let o; try { o = JSON.parse(localStorage.getItem(IMPORT_KEY)); } catch (e) { o = null; }
  localStorage.removeItem(IMPORT_KEY);
  if (!o) return null;
  return newDevis({ num: o.num || '', client: o.client || '', tel: o.tel || '', adresse: o.adresse || '', commune: o.commune || '', objet: o.travaux ? o.travaux + ' – ' + (o.nom || '') : (o.nom || ''), metre: o.metre || null, lignes: lignesDepuisTravaux(o.travaux || o.nom) });
}

// ---------- Navigation ----------
const main = $('#main');
let lastQ = null; // dernière case « Quantité » touchée (pour le métré)
const cur = () => { const m = /^#d=(.+)$/.exec(location.hash); return m ? S.devis.find((d) => d.id === m[1]) : null; };
function render() {
  const h = location.hash, d = cur();
  $('#back').hidden = !h || h === '#';
  if (d) { $('#crumb').textContent = 'Devis Lefort'; $('#title').textContent = numDevis(d) + (d.client ? ' · ' + d.client : ''); main.innerHTML = vDevis(d); refreshTotals(d); }
  else if (h === '#ent') { $('#crumb').textContent = 'Devis Lefort'; $('#title').textContent = 'Mon entreprise'; main.innerHTML = vEnt(); }
  else if (h === '#tarifs') { $('#crumb').textContent = 'Devis Lefort'; $('#title').textContent = 'Mes tarifs'; main.innerHTML = vTarifs(); }
  else { $('#crumb').textContent = 'Lefort'; $('#title').textContent = 'Mes devis'; main.innerHTML = vHome(); }
}
const go = (h) => { if (location.hash === h) render(); else location.hash = h; window.scrollTo(0, 0); };
window.addEventListener('hashchange', () => { if (location.hash === '#import') { const d = importRelevé(); return go(d ? '#d=' + d.id : ''); } render(); });
$('#back').onclick = () => go('');

function refreshTotals(d) {
  const st = sousTotaux(d);
  for (const [id, v] of Object.entries(st)) { const c = $(`[data-st="${id}"]`); if (c) c.textContent = euro(v); }
  const tt = $('#totals'); if (tt) tt.innerHTML = totalsHtml(d);
  const rl = $('#regline b'); if (rl) rl.textContent = euro(totaux(d).htN);
}

function bibDialog(d) {
  const lots = [...new Set(S.biblio.map((b) => b.lot))];
  const list = (q) => lots.map((lot) => {
    const it = S.biblio.filter((b) => b.lot === lot && (!q || (b.des + ' ' + lot).toLowerCase().includes(q)));
    return it.length ? `<h4>${esc(lot)}</h4>` + it.map((b) => `<button data-bid="${b.id}">${esc(b.des)}<br><small>${esc(b.u)} · ${b.pu ? euro(b.pu) + ' HT' : 'prix à mettre'} · TVA ${pct(b.tva)}</small></button>`).join('') : '';
  }).join('') || '<p class="hint">Rien trouvé.</p>';
  dialog(`<h2>Ajouter un ouvrage</h2><input id="bq" placeholder="Chercher (tuile, enduit, isolant…)" style="width:100%;margin-bottom:8px" autocomplete="off"><div class="bib" id="bl">${list('')}</div>
    <div class="row" style="margin-top:10px"><button class="btn" data-x="1">Fermer</button></div>`, (box) => {
    $('#bq', box).oninput = (e) => { $('#bl', box).innerHTML = list(e.target.value.trim().toLowerCase()); };
    box.onclick = (e) => {
      if (e.target.closest('[data-x]')) return closeDialog();
      const b = S.biblio.find((x) => x.id === e.target.closest('[data-bid]')?.dataset.bid); if (!b) return;
      // L'ouvrage va à la fin de son lot s'il existe dans le devis, sinon un lot est créé
      let li = -1, inLot = false;
      d.lignes.forEach((l, i) => { if (l.t === 'lot') inLot = l.des.toLowerCase() === b.lot.toLowerCase(); if (inLot) li = i; });
      if (li < 0) { d.lignes.push({ id: uid(), t: 'lot', des: b.lot }); li = d.lignes.length - 1; }
      const nl = { id: uid(), t: 'l', des: b.des, u: b.u, q: 0, pu: b.pu, tva: b.tva };
      d.lignes.splice(li + 1, 0, nl); touch(d); closeDialog(); render();
      toast('Ajouté : ' + b.des);
      const q = $(`[data-l="${nl.id}"] [data-lf="q"]`); if (q) { q.focus(); q.scrollIntoView({ block: 'center' }); }
    };
  });
  setTimeout(() => $('#bq')?.focus(), 50);
}

main.addEventListener('click', async (e) => {
  const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go);
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = b.dataset.id, d = cur();
  switch (a) {
    case 'new': { const n = newDevis({ lignes: [{ id: uid(), t: 'lot', des: 'Installation de chantier' }] }); return go('#d=' + n.id); }
    case 'open': return go('#d=' + id);
    case 'csv': return $('#fCsv').click();
    case 'exp': {
      const blob = new Blob([JSON.stringify({ app: 'devis-lefort', ...S })], { type: 'application/json' }), u = URL.createObjectURL(blob), l = document.createElement('a');
      l.href = u; l.download = `sauvegarde_devis_${today()}.json`; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return;
    }
    case 'imp': return $('#fJson').click();
    case 'addB': return bibDialog(d);
    case 'addLot': d.lignes.push({ id: uid(), t: 'lot', des: '' }); touch(d); render(); return $(`[data-l="${d.lignes.at(-1).id}"] input`)?.focus();
    case 'addL': d.lignes.push({ id: uid(), t: 'l', des: '', u: 'u', q: 0, pu: 0, tva: 10 }); touch(d); render(); return $(`[data-l="${d.lignes.at(-1).id}"] textarea`)?.focus();
    case 'addT': d.lignes.push({ id: uid(), t: 'txt', des: '' }); touch(d); render(); return $(`[data-l="${d.lignes.at(-1).id}"] textarea`)?.focus();
    case 'up': case 'down': {
      const i = d.lignes.findIndex((l) => l.id === id), j = a === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= d.lignes.length) return;
      [d.lignes[i], d.lignes[j]] = [d.lignes[j], d.lignes[i]]; touch(d); return render();
    }
    case 'delL': d.lignes = d.lignes.filter((l) => l.id !== id); touch(d); return render();
    case 'chip': {
      const l = d.lignes.find((x) => x.id === lastQ);
      if (!l) return toast('Touche d\'abord la case « Quantité » d\'une ligne');
      l.q = +b.dataset.v; touch(d);
      const inp = $(`[data-l="${l.id}"] [data-lf="q"]`); if (inp) inp.value = fq(l.q);
      const c = $(`[data-lt="${l.id}"]`); if (c) c.textContent = euro(nb(l.q) * nb(l.pu));
      return refreshTotals(d);
    }
    case 'ranger': {
      if (!d.num || !d.client) return toast('Mets d\'abord le n° de chantier et le client');
      try {
        const css = (await (await fetch('style.css')).text()).split('\n').filter((l) => l.startsWith('#print ')).map((l) => l.replace(/#print /g, '')).join('\n');
        const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(nomPdf(d))}</title><style>@page{size:A4;margin:12mm}body{font:11px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#000;max-width:800px;margin:0 auto}${css}</style></head><body>${printHtml(d)}</body></html>`;
        toast('Envoi…');
        await Cloud.upload(`${Cloud.dossierChemin(d)}/03_Devis/${nomPdf(d)}.html`, new Blob([html], { type: 'text/html' }));
        toast('Rangé dans 03_Devis du chantier ✓ (au bureau : l\'ouvrir puis Ctrl+P pour le PDF)', 6000);
      } catch (er) { toast('Envoi impossible : ' + er.message, 6000); }
      return;
    }
    case 'print': {
      const miss = ENT_OBLIG.filter(([k]) => !S.ent[k]).map(([, l]) => l);
      if (miss.length && !(await ask(`Il manque dans « Mon entreprise » : ${miss.join(', ')}. Imprimer quand même ?`, 'Imprimer'))) return;
      return imprimer(d);
    }
    case 'version': {
      const n = newDevis({ ...structuredClone(d), id: uid(), version: Math.max(...S.devis.filter((x) => x.num === d.num && x.client === d.client).map((x) => x.version)) + 1, statut: 'Brouillon', date: today() });
      if (d.statut === 'Brouillon') d.statut = 'Envoyé';
      touch(d); toast(`Version ${n.version} créée : la ${d.version} reste telle quelle`); return go('#d=' + n.id);
    }
    case 'dup': { const n = newDevis({ ...structuredClone(d), id: uid(), num: '', client: '', adrClient: '', tel: '', email: '', adresse: '', commune: '', version: 1, statut: 'Brouillon', date: today(), metre: null }); return go('#d=' + n.id); }
    case 'delD': if (await ask(`Supprimer le devis ${numDevis(d)} ?`, 'Supprimer')) { S.devis = S.devis.filter((x) => x.id !== d.id); (S.tomb ||= []).push({ id: d.id, maj: Date.now(), del: true }); save(); go(''); } return;
    case 'newB': S.biblioMaj = Date.now(); S.biblio.push({ id: uid(), lot: 'Divers', des: 'Nouvel ouvrage', u: 'u', pu: 0, tva: 10 }); save(); render(); return $$('[data-bf="des"]').at(-1)?.select();
    case 'delB': S.biblioMaj = Date.now(); S.biblio = S.biblio.filter((x) => x.id !== id); save(); return render();
  }
});

main.addEventListener('focusin', (e) => { if (e.target.dataset?.lf === 'q') lastQ = e.target.closest('[data-l]').dataset.l; });

// Saisie : on enregistre et on recalcule sans redessiner (le curseur reste en place)
main.addEventListener('input', (e) => {
  const el = e.target, d = cur();
  if (el.dataset.df !== undefined) { d[el.dataset.df] = el.value; touch(d); if (['remise', 'acompte'].includes(el.dataset.df)) refreshTotals(d); return; }
  if (el.dataset.lf !== undefined) {
    const tr = el.closest('[data-l]'), l = d.lignes.find((x) => x.id === tr.dataset.l), k = el.dataset.lf;
    l[k] = ['q', 'pu'].includes(k) ? nb(el.value) : k === 'tva' ? +el.value : el.value; touch(d);
    if (l.t === 'l') { const c = $(`[data-lt="${l.id}"]`); if (c) c.textContent = euro(nb(l.q) * nb(l.pu)); tr.classList.toggle('zero', !nb(l.pu)); }
    return refreshTotals(d);
  }
  if (el.dataset.ef !== undefined) { S.ent[el.dataset.ef] = el.value; S.entMaj = Date.now(); return save(); }
  if (el.dataset.bf !== undefined) {
    const tr = el.closest('[data-b]'), b = S.biblio.find((x) => x.id === tr.dataset.b), k = el.dataset.bf;
    b[k] = k === 'pu' ? nb(el.value) : k === 'tva' ? +el.value : el.value; S.biblioMaj = Date.now();
    if (k === 'pu') tr.classList.toggle('zero', !b.pu);
    return save();
  }
});
main.addEventListener('change', (e) => {
  const el = e.target, d = cur();
  if (el.dataset.lf === 'q') el.value = fq(nb(el.value));
  if (el.dataset.lf === 'pu' || el.dataset.bf === 'pu') el.value = fpu(nb(el.value));
  // Redessiner tout de suite ferait perdre la case touchée ensuite : on attend la fin de la saisie
  if (el.dataset.df === 'statut') render();
  else if (['num', 'client', 'commune', 'date'].includes(el.dataset.df) || el.dataset.bf === 'lot') {
    if (d) $('#title').textContent = numDevis(d) + (d.client ? ' · ' + d.client : '');
    pendingRender = true; // fait quand on quitte les cases (voir focusout)
  }
});

$('#fCsv').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const metre = parseMetreCsv(await f.text());
    const d = newDevis({ metre, lignes: [{ id: uid(), t: 'lot', des: 'Installation de chantier' }] });
    toast('Métré importé : mets le n° de chantier et le client'); go('#d=' + d.id);
  } catch (er) { toast('Métré illisible : ' + er.message, 5000); }
};
$('#fJson').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const o = JSON.parse(await f.text());
    if (o.app !== 'devis-lefort' || !Array.isArray(o.devis)) throw new Error('ce n\'est pas une sauvegarde des devis');
    if (!(await ask(`Remplacer les devis, tarifs et infos de cet appareil par la sauvegarde (${o.devis.length} devis) ?`, 'Remplacer'))) return;
    delete o.app; S = o; S.entMaj = S.biblioMaj = Date.now(); S.devis.forEach((x) => { x.maj = Date.now(); }); save(); render(); toast('Sauvegarde importée');
  } catch (er) { toast('Import impossible : ' + er.message, 5000); }
};

// ---------- Démarrage ----------
S = load();
S.ent = { ...ENT0, ...S.ent };
if (location.hash === '#import') { const d = importRelevé(); history.replaceState(null, '', d ? '#d=' + d.id : location.pathname); }
render();
// ---------- Synchronisation Dropbox (commun/cloud.js) : devis, infos de l'entreprise et tarifs ----------
async function syncRun(say) {
  say('Devis et tarifs…');
  const changed = await Cloud.syncRecords('devis', {
    records: () => [...S.devis, ...(S.tomb || []), { id: '_entreprise', maj: S.entMaj || 0, ent: S.ent }, { id: '_tarifs', maj: S.biblioMaj || 0, biblio: S.biblio }],
    apply: (r) => {
      if (r.id === '_entreprise') { S.ent = { ...ENT0, ...r.ent }; S.entMaj = r.maj; return; }
      if (r.id === '_tarifs') { S.biblio = r.biblio || []; S.biblioMaj = r.maj; return; }
      if (r.del) { S.devis = S.devis.filter((x) => x.id !== r.id); if (!(S.tomb ||= []).some((t) => t.id === r.id)) S.tomb.push(r); return; }
      const i = S.devis.findIndex((x) => x.id === r.id);
      if (i >= 0) S.devis[i] = r; else S.devis.push(r);
    },
  });
  if (changed) { localStorage.setItem(KEY, JSON.stringify(S)); refresh(); }
}
let pendingRender = false;
function refresh() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || !$('#ov').hidden) { pendingRender = true; return; }
  render();
}
document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && $('#ov').hidden) { pendingRender = false; render(); } }, 200));
main.addEventListener('click', (e) => { if (e.target.closest('[data-a="cloud"]')) Cloud.panel({ dialog, closeDialog, toast }); });
Cloud.auto(syncRun, $('#cloud'), () => Cloud.panel({ dialog, closeDialog, toast }));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
