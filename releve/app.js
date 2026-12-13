// Relevé de chantier : prise de cotes au laser, photos, vidéos et notes rangées par pièce,
// export DXF (logiciels de plan), PDF et CSV. Tout reste sur l'appareil (IndexedDB).
{
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (t) => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dateFr = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

// Mesures : stockées en mètres. On accepte « 2,345 », « 2.345 », « 2.345 m », « 234,5 cm », « 2345 mm ».
function num(v) {
  let s = String(v ?? '').trim().toLowerCase().replace(/\s/g, '');
  if (!s) return null;
  let f = 1;
  if (s.endsWith('mm')) { f = 0.001; s = s.slice(0, -2); }
  else if (s.endsWith('cm')) { f = 0.01; s = s.slice(0, -2); }
  else if (s.endsWith('m')) s = s.slice(0, -1);
  const n = parseFloat(s.replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * f * 1000) / 1000 : null;
}
const fmt = (n) => (n == null || n === '' ? '' : String(+(+n).toFixed(3)).replace('.', ','));
const fmt2 = (n) => (+n).toFixed(2).replace('.', ',');

const PRESETS = ['Entrée', 'Séjour', 'Cuisine', 'Chambre', 'Salle de bain', 'WC', 'Couloir', 'Bureau', 'Cellier', 'Buanderie', 'Garage', 'Combles', 'Extérieur'];
const NIVEAUX = ['Sous-sol', 'RDC', 'R+1', 'R+2', 'R+3', 'Combles', 'Extérieur'];
const TYPES = { P: 'Porte', F: 'Fenêtre', PF: 'Porte-fenêtre', B: 'Baie / passage', R: 'Radiateur', T: 'Tableau élec.', O: 'Autre' };
const MURS = ['A', 'B', 'C', 'D'];
// Équipements posés sur le croquis : [nom, repère dessiné, couleur]
const EQ = {
  PC: ['Prise', 'PC', '#d08c00'], INT: ['Interrupteur', 'I', '#d08c00'], PL: ['Point lumineux', 'PL', '#d08c00'], RJ: ['Prise réseau / TV', 'RJ', '#d08c00'],
  TE: ['Tableau électrique', 'TE', '#d08c00'], EAU: ['Arrivée d\'eau', 'E', '#1d7fd6'], EV: ['Évacuation', 'EV', '#1d7fd6'], GAZ: ['Gaz', 'G', '#c2410c'],
  VMC: ['Ventilation (VMC, grille)', 'V', '#14875a'], AU: ['Autre', '?', '#5d666d'],
};
const CK_PIECE = ['Les 4 murs et le plafond photographiés', 'Hauteur sous plafond mesurée', 'Toutes les ouvertures cotées (largeur, hauteur, allège)', 'Sens d\'ouverture des portes noté', 'Prises, interrupteurs, points lumineux', 'Chauffage (radiateurs, sol chauffant)', 'Arrivées et évacuations d\'eau', 'Ventilation (VMC, grilles)', 'État des murs, sol et plafond', 'Poutres, retombées, gaines, coffres'];
const CK_CHANTIER = ['Accès, stationnement, livraison', 'Compteur et tableau électrique', 'Compteur d\'eau et vanne générale', 'Gaz (compteur, chaudière)', 'Murs porteurs repérés', 'Niveaux, marches, différences de hauteur', 'Façades, toiture, gouttières', 'Terrain, limites, mitoyenneté', 'Diagnostics (amiante, plomb) demandés', 'Contacts du client vérifiés'];

// ---------- Stockage (IndexedDB) ----------
const DB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('releve-chantier', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('media'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (store, mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = () => res(q && q.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  };
  return {
    get: (k) => tx('kv', 'readonly', (s) => s.get(k)),
    set: (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k)),
    mget: (id) => tx('media', 'readonly', (s) => s.get(id)),
    mput: (id, blob) => tx('media', 'readwrite', (s) => s.put(blob, id)),
    mdel: (id) => tx('media', 'readwrite', (s) => s.delete(id)),
    mkeys: () => tx('media', 'readonly', (s) => s.getAllKeys()),
  };
})();

let S = { v: 1, chantiers: [] };
let saveTimer;
function save() {
  $('#save').textContent = '…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try { await DB.set('state', S); $('#save').textContent = 'Enregistré ✓'; Cloud.soon(); }
    catch (e) { $('#save').textContent = '⚠ Non enregistré'; toast('Impossible d\'enregistrer : ' + e.message); }
  }, 300);
}

const urls = new Map();
async function mediaUrl(id) {
  if (urls.has(id)) return urls.get(id);
  let b = await DB.mget(id);
  if (!b && Cloud.connected()) { // pas encore sur cet appareil : on le prend dans Dropbox
    try { b = await Cloud.download(MEDIA_DIR() + '/' + id); if (b) await DB.mput(id, b); } catch (e) { b = null; }
  }
  if (!b) return null;
  const u = URL.createObjectURL(b);
  urls.set(id, u);
  return u;
}

function toast(msg, ms = 3200) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms);
}

// Fenêtre de dialogue (les alert/confirm natifs sont gênants sur tablette)
function dialog(html, onOpen) {
  $('#ovbody').innerHTML = html; $('#ov').hidden = false;
  if (onOpen) onOpen($('#ovbody'));
}
function closeDialog() { $('#ov').hidden = true; $('#ovbody').innerHTML = ''; }
function ask(msg, ok = 'Confirmer') {
  return new Promise((res) => {
    dialog(`<h2>${esc(msg)}</h2><div class="row"><button class="btn del" data-r="1">${esc(ok)}</button><button class="btn" data-r="0">Annuler</button></div>`, (b) => {
      b.onclick = (e) => { const r = e.target.closest('[data-r]'); if (r) { closeDialog(); res(r.dataset.r === '1'); } };
    });
  });
}
$('#ov').addEventListener('click', (e) => { if (e.target.id === 'ov') closeDialog(); });

// ---------- Navigation ----------
let cur = { c: null, p: null };
const ch = () => S.chantiers.find((c) => c.id === cur.c);
const pc = () => ch()?.pieces.find((p) => p.id === cur.p);
function go(c, p) { location.hash = c ? '#/' + c + (p ? '/' + p : '') : '#/'; }
function route() {
  // Une cote tapée puis « Retour » sans quitter la case : on l'enregistre avant de changer de page
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const [, c, p] = location.hash.split('/');
  cur = { c: c || null, p: p || null };
  if (cur.c && !ch()) cur = { c: null, p: null };
  if (cur.p && !pc()) cur.p = null;
  stopRec(); stopDict(); place = null;
  if ($('#sheet')) { $('#sheet').remove(); document.body.classList.remove('noscroll'); }
  render();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
$('#back').onclick = () => go(cur.p ? cur.c : null);

function render() {
  const c = ch(), p = pc();
  $('#back').hidden = !c;
  $('#crumb').textContent = p ? c.nom : c ? (c.adresse || 'Chantier') : 'Relevé de chantier';
  $('#title').textContent = p ? p.nom : c ? c.nom : 'Mes chantiers';
  document.title = (p ? p.nom + ' – ' : '') + (c ? c.nom + ' – ' : '') + 'Relevé de chantier';
  $('#main').innerHTML = p ? vPiece(c, p) : c ? vChantier(c) : vHome();
  hydrate();
}

// Les vignettes chargent leur fichier après l'affichage
async function hydrate() {
  for (const el of $$('[data-src]')) {
    const u = await mediaUrl(el.dataset.src);
    if (u) el.src = u;
  }
  for (const el of $$('.skw')) { el.innerHTML = sketch(pc()); el.classList.toggle('placing', !!place); }
  edBind();
}

// ---------- Vues ----------
function vHome() {
  const list = S.chantiers.slice().sort((a, b) => b.maj - a.maj).map((c) => {
    const todo = CK_CHANTIER.length - Object.values(c.checks || {}).filter(Boolean).length;
    return `<button class="item" data-a="openC" data-id="${c.id}"><h3>${esc(c.nom)}</h3>
      <p>${esc(c.adresse || 'Adresse à compléter')}${c.client ? ' · ' + esc(c.client) : ''}</p>
      <div class="tags"><span class="tag">${c.pieces.length} pièce${c.pieces.length > 1 ? 's' : ''}</span>
      <span class="tag">${c.medias.length} média${c.medias.length > 1 ? 's' : ''}</span>
      <span class="tag ${todo ? 'todo' : 'ok'}">${todo ? todo + ' point' + (todo > 1 ? 's' : '') + ' à vérifier' : 'Checklist complète'}</span>
      <span class="tag">${esc(c.date ? dateFr(c.date + 'T12:00') : '')}</span></div></button>`;
  }).join('');
  return `<div class="card"><h2>Nouveau chantier</h2>
    <div class="fields">
      <label class="f">Nom du chantier<input id="nNom" placeholder="Ex. Rénovation maison Martin" autocomplete="off"></label>
      <label class="f">Adresse<input id="nAdr" placeholder="Rue, ville" autocomplete="off"></label>
      <label class="f">Client<input id="nCli" autocomplete="off"></label>
      <label class="f">Commune<input id="nCom" placeholder="Ex. Mende" autocomplete="off"></label>
      <label class="f">N° de chantier (registre du bureau)<input id="nNum" value="${esc(nextNum())}" autocomplete="off"></label>
    </div>
    <div class="row" style="margin-top:12px"><button class="btn p" data-a="newC">Créer le chantier</button></div></div>
    ${list ? `<div class="list">${list}</div>` : `<div class="card empty"><b>Aucun chantier pour l'instant</b>Crée ton premier chantier ci-dessus, puis ajoute les pièces au fur et à mesure de la visite.</div>`}
    <div class="card" style="margin-top:14px"><h2>Sauvegarde</h2>
      <p class="hint">Les chantiers sont gardés sur cette tablette, même sans internet. Pour les garder en sécurité ou les passer sur un autre appareil, exporte une sauvegarde depuis chaque chantier, puis importe-la ici.</p>
      <div class="row"><button class="btn" data-a="import">Importer une sauvegarde</button><span class="hint" id="quota"></span></div></div>`;
}

function vChantier(c) {
  const pieces = c.pieces.map((p) => {
    const nM = c.medias.filter((m) => m.p === p.id).length;
    const todo = CK_PIECE.length - Object.values(p.checks || {}).filter(Boolean).length;
    const dims = dimsTxt(p);
    return `<button class="item" data-a="openP" data-id="${p.id}"><h3>${esc(p.nom)}</h3><p>${esc(p.niveau)} · ${dims}</p>
      <div class="tags"><span class="tag">${p.ouv.length} ouverture${p.ouv.length > 1 ? 's' : ''}</span><span class="tag">${nM} média${nM > 1 ? 's' : ''}</span>
      <span class="tag ${todo ? 'todo' : 'ok'}">${todo ? todo + ' à vérifier' : 'Complet'}</span>${p.debut ? `<span class="tag">Entrée ${hhmm(p.debut)}</span>` : ''}</div></button>`;
  }).join('');
  const loose = c.medias.filter((m) => !m.p), v = verif(c), nR = v.filter((x) => x.lvl === 'r').length, nO = v.filter((x) => x.lvl === 'o').length;
  return `<div class="visit fin"><b>Fini ?</b><span>${!c.pieces.length ? 'Ajoute les pièces au fur et à mesure de la visite.' : nR + nO ? `${nR ? nR + ' chose' + (nR > 1 ? 's' : '') + ' à faire absolument' : ''}${nR && nO ? ', ' : ''}${nO ? nO + ' à vérifier' : ''} avant de partir.` : 'Tout semble complet.'}</span>
    <button class="btn" data-a="fini">J'ai fini la visite</button></div>
  <div class="grid2">
  <div class="stackgap">
    <div class="card"><h2>Pièces <span class="n">${c.pieces.length}</span></h2>
      <p class="hint">Crée la pièce en entrant dedans : l'heure d'entrée sert à ranger tout seul les photos et vidéos des lunettes.</p>
      <div class="row"><input id="pNom" placeholder="Nom de la pièce" style="flex:1" autocomplete="off"><button class="btn p" data-a="addP">Ajouter</button></div>
      <div class="presets">${PRESETS.map((n) => `<button class="btn sm" data-a="addP" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>
    </div>
    ${pieces ? `<div class="list">${pieces}</div>` : ''}
    ${feuillesCard(c, null)}
    <div class="card"><h2>Photos et vidéos des lunettes</h2>
      <p class="hint">Importe les photos et vidéos de la visite (galerie de la tablette ou du téléphone). Chaque fichier est rangé dans la pièce où tu étais à l'heure où il a été pris. Ce qui ne correspond à aucune pièce reste ci-dessous, à ranger d'un geste.</p>
      <button class="btn b" data-a="importAuto">Importer et ranger automatiquement</button>
      ${loose.length ? `<h3 style="margin-top:14px;font-size:16px">Non classés (${loose.length})</h3>${thumbs(loose)}` : ''}
    </div>
    <div class="card"><h2>Transcription de la parole</h2>
      <p class="hint">Ce que tu dis dans les vidéos et les notes vocales est écrit en texte et ajouté aux notes de la bonne pièce. Dis le nom de la pièce en début de phrase en y entrant (« Cuisine. Fenêtre côté jardin, fissure au-dessus de la porte… ») : la suite va dans cette pièce, même si la vidéo en traverse plusieurs.</p>
      <p class="hint">Tout se fait sur la tablette, rien n'est envoyé. La première fois, il faut internet (de préférence en Wi-Fi) pour télécharger le modèle de transcription ; ensuite il est gardé sur la tablette.</p>
      <div class="row"><select id="model" aria-label="Modèle de transcription">${Object.entries(MODELES).map(([k, v]) => `<option value="${k}"${(S.model || MODELE) === k ? ' selected' : ''}>${v}</option>`).join('')}</select>
      ${(() => { const n = aTranscrire(c.medias).length; return n ? `<button class="btn b" data-a="trAll">Transcrire ${n} fichier${n > 1 ? 's' : ''}</button>` : '<span class="hint">Tout est transcrit.</span>'; })()}</div>
    </div>
  </div>
  <div class="stackgap">
    <div class="card"><h2>Envoyer au bureau</h2>
      <p class="hint">Tout le chantier dans un seul dossier, rangé et prêt à ouvrir au bureau : rapport complet avec photos, plan DXF, métré et cotes pour Excel, photos et vidéos classées par pièce, transcriptions.</p>
      <p class="hint">Nom du dossier : <b>${esc(dossierNom(c))}</b>${c.num ? '' : ' <span class="todo">(mets le n° du registre dans « Infos du chantier »)</span>'}</p>
      ${Cloud.connected() ? `<button class="btn p" data-a="envoi">Envoyer au bureau (Dropbox)</button>${c.envoi ? `<p class="hint">Dernier envoi : ${esc(dateFr(c.envoi))} à ${hhmm(c.envoi)}. Renvoyer met le dossier à jour.</p>` : ''}
      <div class="row" style="margin-top:10px"><button class="btn sm" data-a="dossier">Fichier ZIP</button></div>` : '<button class="btn p" data-a="dossier">Dossier pour le bureau</button><p class="hint">Avec la <button class="btn sm" data-a="cloud">synchronisation Dropbox</button>, le dossier arrive directement au bureau, déjà rangé.</p>'}
      <p class="hint" style="margin-top:10px">Touche « Envoyer », puis choisis Google Drive, OneDrive ou Dropbox et le dossier partagé du bureau. Au bureau : clic droit sur le fichier, « Extraire tout », et comme destination choisir <b>LEFORT\\01_CHANTIERS\\${esc((c.num || today()).slice(0, 4))}</b> : le relevé se range tout seul dans le dossier du chantier. <a href="../bureau/" target="_blank" rel="noopener">Kit de classement du bureau</a></p>
    </div>
    <div class="card"><h2>Devis</h2>
      <p class="hint">Ouvre un devis avec le client, le n° de chantier et le métré de ce relevé : il reste à choisir les ouvrages dans tes tarifs.</p>
      <button class="btn p" data-a="devis">Faire le devis</button></div>
    <div class="card"><h2>Métré</h2><div class="scroll">${metreTable(c)}</div>
      <p class="hint">Murs nets = périmètre × hauteur sous plafond − portes et fenêtres. Plinthes = périmètre − largeur des portes et passages. À vérifier avant un devis.</p></div>
    <div class="card"><h2>Exports séparés</h2>
      <p class="hint">DXF : les pièces dessinées et cotées, à ouvrir dans AutoCAD, ArchiCAD, Revit, SketchUp, DraftSight… PDF : le relevé complet avec photos.</p>
      <div class="row"><select id="unit" aria-label="Unité du DXF"><option value="mm">DXF en millimètres</option><option value="cm">DXF en centimètres</option><option value="m">DXF en mètres</option></select>
      <button class="btn b" data-a="dxf">Plan DXF</button></div>
      <div class="row" style="margin-top:10px"><button class="btn" data-a="pdf">Rapport PDF</button><button class="btn" data-a="csv">Tableau des cotes (CSV)</button><button class="btn" data-a="metreCsv">Métré (CSV)</button><button class="btn" data-a="backup">Sauvegarde complète</button></div>
    </div>
    <div class="card"><h2>Infos du chantier</h2><div class="fields">
      <label class="f">Nom<input data-ck="nom" value="${esc(c.nom)}"></label>
      <label class="f">Adresse<input data-ck="adresse" value="${esc(c.adresse)}"></label>
      <label class="f">Client<input data-ck="client" value="${esc(c.client)}"></label>
      <label class="f">Commune<input data-ck="commune" value="${esc(c.commune)}"></label>
      <label class="f">N° de chantier (registre du bureau)<input data-ck="num" value="${esc(c.num)}" placeholder="${esc(nextNum())}"></label>
      <label class="f">Téléphone du client<input data-ck="tel" type="tel" value="${esc(c.tel)}"></label>
      <label class="f">Date de la visite<input data-ck="date" type="date" value="${esc(c.date)}"></label>
      <label class="f">Type de travaux<input data-ck="travaux" value="${esc(c.travaux)}" placeholder="Rénovation, extension, neuf…"></label>
      </div><label class="f" style="margin-top:10px">Notes générales<textarea data-ck="notes">${esc(c.notes)}</textarea></label></div>
    ${checklist(CK_CHANTIER, c.checks, 'Checklist du chantier')}
    <div class="row"><button class="btn ghost del" data-a="delC">Supprimer ce chantier</button></div>
  </div></div>`;
}

function vPiece(c, p) {
  const media = c.medias.filter((m) => m.p === p.id), keys = wallKeys(p);
  const ouv = p.ouv.map((o, i) => `<tr data-o="${o.id}">
    <td data-l="Type"><select data-of="type" aria-label="Type">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}"${o.type === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
    <td data-l="Mur"><select data-of="mur" aria-label="Mur">${keys.includes(o.mur) ? '' : '<option value="" selected>?</option>'}${keys.map((m) => `<option${o.mur === m ? ' selected' : ''}>${m}</option>`).join('')}</select></td>
    <td data-l="Depuis coin gauche"><input class="m lz" data-of="dist" inputmode="decimal" value="${fmt(o.dist)}" aria-label="Distance depuis le coin gauche"></td>
    <td data-l="Largeur"><input class="m lz" data-of="larg" inputmode="decimal" value="${fmt(o.larg)}" aria-label="Largeur"></td>
    <td data-l="Hauteur"><input class="m lz" data-of="haut" inputmode="decimal" value="${fmt(o.haut)}" aria-label="Hauteur"></td>
    <td data-l="Allège"><input class="m lz" data-of="all" inputmode="decimal" value="${fmt(o.all)}" aria-label="Allège"></td>
    <td><button class="btn sm ghost del" data-a="delO" data-id="${o.id}" aria-label="Supprimer ${esc(label(p, o, i))}">✕</button></td></tr>`).join('');
  const mes = p.mes.map((m) => `<tr data-mm="${m.id}"><td data-l="Désignation"><input data-mf="lib" value="${esc(m.lib)}" aria-label="Désignation"></td>
    <td data-l="Valeur"><input class="m lz" data-mf="val" inputmode="decimal" value="${fmt(m.val)}" aria-label="Valeur"></td>
    <td><button class="btn sm ghost del" data-a="delM" data-id="${m.id}" aria-label="Supprimer">✕</button></td></tr>`).join('');
  const notes = p.notes.slice().sort((x, y) => x.t - y.t).map((n) => `<div class="note"><small>${hhmm(n.t)}</small><p>${esc(n.txt)}</p><button class="btn sm ghost del" data-a="delN" data-id="${n.id}">Supprimer</button></div>`).join('');
  const dt = p.debut ? new Date(p.debut) : null;
  const canDict = !!(window.SpeechRecognition || window.webkitSpeechRecognition), libre = isLibre(p);
  return `<div class="visit"><b>Entrée dans la pièce</b>
    <span>Les médias pris après cette heure (et avant la pièce suivante) sont rangés ici.</span>
    <input type="time" id="debut" value="${dt ? pad(dt.getHours()) + ':' + pad(dt.getMinutes()) : ''}" aria-label="Heure d'entrée">
    <button class="btn sm" data-a="here">Je suis ici maintenant</button></div>
  <div class="grid2">
  <div class="stackgap">
    <div class="card"><h2>Dimensions</h2>
      <div class="fields" style="margin-bottom:10px">
        <label class="f">Nom<input data-pk="nom" value="${esc(p.nom)}"></label>
        <label class="f">Niveau<select data-pk="niveau">${NIVEAUX.map((n) => `<option${p.niveau === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      </div>
      <div class="seg" role="group" aria-label="Forme de la pièce"><button class="btn sm${libre ? '' : ' on'}" data-a="forme" data-f="rect" aria-pressed="${!libre}">Rectangle</button><button class="btn sm${libre ? ' on' : ''}" data-a="forme" data-f="libre" aria-pressed="${libre}">Croquis libre</button></div>
      ${libre ? libreHtml(p) : `<div class="dims">
        <label class="f unit">Longueur (murs A et C)<input class="m lz" data-pk="L" inputmode="decimal" value="${fmt(p.L)}"></label>
        <label class="f unit">Largeur (murs B et D)<input class="m lz" data-pk="l" inputmode="decimal" value="${fmt(p.l)}"></label>
        <label class="f unit">Hauteur sous plafond<input class="m lz" data-pk="h" inputmode="decimal" value="${fmt(p.h)}"></label>
      </div>`}
      <div class="surf" id="surf">${surf(p)}</div>
      <p class="hint" style="margin-top:10px">Avec un laser Bluetooth en « mode clavier » : touche un champ, vise, mesure. La valeur s'écrit et le champ suivant s'ouvre.</p>
    </div>
    ${libre ? '' : `<div class="card"><h2>Croquis</h2><div class="skw"></div><div id="eqw">${eqBar(p)}</div>
      <p class="hint">Mur A en haut, puis B, C, D dans le sens des aiguilles d'une montre. Les ouvertures se placent depuis le coin gauche du mur, vu de l'intérieur de la pièce. Pour une pièce en L ou avec des décrochements, choisis « Croquis libre ».</p></div>`}
    <div class="card"><h2>Ouvertures et éléments <span class="n">${p.ouv.length}</span></h2>
      ${p.ouv.length ? `<div class="scroll"><table class="t stack"><thead><tr><th>Type</th><th>Mur</th><th>Depuis coin gauche</th><th>Largeur</th><th>Hauteur</th><th>Allège</th><th></th></tr></thead><tbody>${ouv}</tbody></table></div>` : '<p class="hint">Portes, fenêtres, radiateurs, tableau électrique…</p>'}
      <div class="row" style="margin-top:10px">${['P', 'F', 'PF', 'R'].map((k) => `<button class="btn sm" data-a="addO" data-t="${k}">+ ${TYPES[k]}</button>`).join('')}<button class="btn sm" data-a="addO" data-t="O">+ Autre</button></div>
    </div>
    <div class="card"><h2>Autres mesures <span class="n">${p.mes.length}</span></h2>
      ${p.mes.length ? `<table class="t stack"><thead><tr><th>Désignation</th><th>Valeur (m)</th><th></th></tr></thead><tbody>${mes}</tbody></table>` : '<p class="hint">Hauteur de poutre, épaisseur de mur, diagonale, position d\'une arrivée d\'eau…</p>'}
      <div class="quick"><input id="qLib" placeholder="Ex. Épaisseur mur B" aria-label="Désignation" autocomplete="off"><input id="qVal" class="m" inputmode="decimal" placeholder="0,000" aria-label="Valeur"><button class="btn p" data-a="addM">Ajouter</button></div>
    </div>
  </div>
  <div class="stackgap">
    <div class="card"><h2>Photos, vidéos, vocaux <span class="n">${media.length}</span></h2>
      ${media.length ? thumbs(media) : '<p class="hint">Rien pour l\'instant. Utilise les boutons en bas de l\'écran, ou importe les fichiers des lunettes.</p>'}
      <div class="row" style="margin-top:10px"><button class="btn sm" data-a="files">Importer des fichiers dans cette pièce</button>${aTranscrire(media).length ? `<button class="btn sm b" data-a="trP">Transcrire la parole (${aTranscrire(media).length})</button>` : ''}</div>
    </div>
    <div class="card"><h2>Notes</h2>
      <textarea id="noteTxt" placeholder="Ce que tu vois : fissure au-dessus de la porte, prise à 30 cm du sol…"></textarea>
      <div class="row" style="margin-top:8px"><button class="btn p" data-a="addN">Ajouter la note</button>${canDict ? '<button class="btn" data-a="dict" id="dictBtn">Dicter</button>' : ''}</div>
      ${notes}
    </div>
    ${feuillesCard(c, p)}
    ${checklist(CK_PIECE, p.checks, 'À ne pas oublier')}
    <div class="row"><button class="btn ghost del" data-a="delP">Supprimer cette pièce</button></div>
  </div></div>
  <div class="bar"><button class="btn p" data-a="photo">Photo</button><button class="btn p" data-a="video">Vidéo</button>
    <button class="btn" data-a="rec" id="recBtn">Note vocale</button><button class="btn" data-a="nextP">+ Pièce suivante</button></div>`;
}

// ---------- « J'ai fini la visite » : tout ce qui manque avant de quitter le chantier ----------
// lvl : r = à faire absolument (le plan est faux ou impossible sans), o = à vérifier, i = pour info (peut se faire au bureau)
function verif(c) {
  const out = [], add = (p, lvl, msg) => out.push({ p, lvl, msg });
  if (!c.pieces.length) add(null, 'r', 'Aucune pièce relevée');
  const ckc = CK_CHANTIER.filter((_, i) => !(c.checks || {})[i]);
  if (ckc.length) add(null, 'o', 'Checklist du chantier : ' + ckc.join(' ; '));
  if (!c.tel) add(null, 'o', 'Téléphone du client');
  if (!c.adresse) add(null, 'o', 'Adresse du chantier');
  const loose = c.medias.filter((m) => !m.p).length;
  if (loose) add(null, 'o', `${loose} photo${loose > 1 ? 's' : ''} ou vidéo${loose > 1 ? 's' : ''} non classée${loose > 1 ? 's' : ''} (à ranger dans les pièces)`);
  if (!c.num) add(null, 'i', 'N° de chantier à demander au bureau');
  const nTr = aTranscrire(c.medias).length;
  if (nTr) add(null, 'i', `${nTr} fichier${nTr > 1 ? 's' : ''} pas encore transcrit${nTr > 1 ? 's' : ''} (possible plus tard, en Wi-Fi)`);
  for (const p of c.pieces) {
    const libre = isLibre(p), keys = wallKeys(p);
    if (libre && !p.sk) add(p, 'r', 'Croquis à dessiner');
    else if (libre) {
      const g = geom(p), est = g.segs.filter((s) => s.est).map((s) => s.k), f = g.info?.ferm;
      if (est.length) add(p, 'r', (est.length > 1 ? 'Murs à mesurer : ' : 'Mur à mesurer : ') + est.join(', '));
      const fl = g.segs.filter((s) => s.arc?.est).map((s) => s.k);
      if (fl.length) add(p, 'r', 'Flèche à mesurer (mur arrondi) : ' + fl.join(', '));
      if (f != null && f >= 0.02) add(p, f >= 0.06 ? 'r' : 'o', `La pièce ne se referme pas (écart ${(f * 100).toFixed(1).replace('.', ',')} cm) : remesure les murs`);
    } else {
      const miss = [!p.L && 'longueur', !p.l && 'largeur'].filter(Boolean);
      if (miss.length) add(p, 'r', miss.join(' et ').replace(/^./, (x) => x.toUpperCase()) + ' à mesurer');
    }
    if (!p.h) add(p, 'o', 'Hauteur sous plafond');
    p.ouv.forEach((o, i) => {
      const lb = label(p, o, i), cut = !['R', 'T', 'O'].includes(o.type);
      if (!keys.includes(o.mur)) add(p, 'r', `${lb} : mur à choisir`);
      const m = [o.dist == null && 'position (depuis le coin gauche)', o.larg == null && 'largeur', cut && o.haut == null && 'hauteur', o.type === 'F' && o.all == null && 'allège'].filter(Boolean);
      if (m.length) add(p, 'o', `${lb} ${TYPES[o.type].toLowerCase()} : ${m.join(', ')}`);
    });
    const eqNoH = p.eq.filter((e) => e.h == null && !['PL', 'VMC'].includes(e.t)).length, eqAppr = p.eq.filter((e) => e.mur != null && e.dm == null).length;
    if (eqNoH) add(p, 'i', `${eqNoH} équipement${eqNoH > 1 ? 's' : ''} sans hauteur`);
    if (eqAppr) add(p, 'i', `${eqAppr} équipement${eqAppr > 1 ? 's' : ''} placé${eqAppr > 1 ? 's' : ''} à l'œil (distance non mesurée)`);
    if (!c.medias.some((m) => m.p === p.id && m.k !== 'audio')) add(p, 'o', 'Aucune photo ni vidéo');
    const ck = CK_PIECE.filter((_, i) => !(p.checks || {})[i]);
    if (ck.length) add(p, 'o', 'À ne pas oublier : ' + ck.join(' ; '));
  }
  return out;
}
function finiVisite(c) {
  const v = verif(c), L = { r: 'À faire absolument', o: 'À vérifier', i: 'Pour info' };
  const grp = (items) => `<ul class="vf">${items.sort((a, b) => 'roi'.indexOf(a.lvl) - 'roi'.indexOf(b.lvl)).map((x) => `<li class="v${x.lvl}"><span>${L[x.lvl]}</span>${esc(x.msg)}</li>`).join('')}</ul>`;
  const parts = [];
  const gen = v.filter((x) => !x.p);
  if (gen.length) parts.push(`<h3>Chantier</h3>${grp(gen)}`);
  for (const p of c.pieces) {
    const it = v.filter((x) => x.p === p);
    if (it.length) parts.push(`<h3>${esc(p.nom)} <button class="btn sm" data-d="p" data-id="${p.id}">Ouvrir</button></h3>${grp(it)}`);
  }
  const nR = v.filter((x) => x.lvl === 'r').length, nO = v.filter((x) => x.lvl === 'o').length;
  const head = !v.length || (!nR && !nO) ? '<p class="okc" style="font-size:18px">Tout est complet ✓ Tu peux partir.</p>'
    : `<p class="${nR ? 'badc' : 'midc'}" style="font-size:17px">${nR ? `${nR} chose${nR > 1 ? 's' : ''} à faire avant de partir` : 'Rien de bloquant'}${nO ? ` · ${nO} à vérifier` : ''}</p>`;
  dialog(`<h2>Avant de partir</h2>${head}${parts.join('')}
    <div class="row" style="margin-top:14px">${nR ? '' : '<button class="btn p" data-d="send">Envoyer au bureau</button>'}<button class="btn" data-d="x">${nR ? 'Je retourne mesurer' : 'Fermer'}</button></div>`, (b) => {
    b.onclick = (ev) => {
      const d = ev.target.closest('[data-d]'); if (!d) return;
      closeDialog();
      if (d.dataset.d === 'p') go(c.id, d.dataset.id);
      if (d.dataset.d === 'send') ($('[data-a="envoi"]') || $('[data-a="dossier"]'))?.click();
    };
  });
}

function surf(p) {
  const libre = isLibre(p);
  if (libre && !p.sk) return 'Dessine la pièce, puis mesure chaque mur.';
  const g = geom(p);
  if (g.est) return libre ? 'Surface : mesure les murs (un ou deux peuvent manquer, ils seront calculés).' : 'Surface : mesure la longueur et la largeur.';
  const f = g.info?.ferm, fe = f == null ? '' : `<br><span class="${f < 0.02 ? 'okc' : f < 0.06 ? 'midc' : 'badc'}">${f < 0.005 ? 'La pièce se referme exactement' : `Écart de fermeture : ${(f * 100).toFixed(1).replace('.', ',')} cm`}${f >= 0.06 ? ' : une cote est sûrement fausse, vérifie-les' : f >= 0.02 ? ' : à vérifier' : ' ✓'}</span>`;
  const fl = g.segs.filter((s) => s.arc?.est).map((s) => s.k), fx = fl.length ? `<br><span class="badc">Flèche à mesurer (mur${fl.length > 1 ? 's' : ''} ${fl.join(', ')}) : surface estimée</span>` : '';
  return `Surface <b>${fl.length ? '≈ ' : ''}${fmt2(g.area)} m²</b> · Périmètre ${fmt2(g.perim)} m${p.h ? ` · Volume ${fmt2(g.area * p.h)} m³ · Murs ${fmt2(g.perim * p.h)} m² (brut)` : ''}${fx}${fe}`;
}

function checklist(items, st = {}, title) {
  const done = items.filter((_, i) => st[i]).length;
  return `<div class="card"><h2>${esc(title)} <span class="n">${done}/${items.length}</span></h2>${items.map((t, i) =>
    `<label class="ck${st[i] ? ' done' : ''}"><input type="checkbox" data-ckx="${i}"${st[i] ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`;
}

function thumbs(list) {
  return `<div class="media">${list.slice().sort((a, b) => a.t - b.t).map((m) => m.k === 'image'
    ? `<button class="th" data-a="media" data-id="${m.id}" aria-label="Photo ${hhmm(m.t)}"><img data-src="${m.id}" alt=""><span class="k">${hhmm(m.t)}</span></button>`
    : m.k === 'video'
      ? `<button class="th" data-a="media" data-id="${m.id}" aria-label="Vidéo ${hhmm(m.t)}"><video data-src="${m.id}" preload="metadata" muted playsinline></video><span class="k">▶ ${hhmm(m.t)}</span></button>`
      : `<button class="th au" data-a="media" data-id="${m.id}"><span>🎙</span>Vocal ${hhmm(m.t)}</button>`).join('')}</div>`;
}

// ---------- Géométrie commune (croquis, DXF, surfaces) ----------
// Repère : x vers la droite, y vers le haut. Les murs tournent dans le sens des aiguilles d'une montre ;
// chaque mur commence à son coin gauche vu de l'intérieur de la pièce.
// Rectangle : murs A (haut), B (droite), C (bas), D (gauche). Croquis libre : murs 1, 2, 3… depuis le coin en haut à gauche.
const isLibre = (p) => p.forme === 'libre';
const wallKeys = (p) => isLibre(p) ? (p.sk?.pts || []).map((_, i) => String(i + 1)) : MURS;

// Croquis libre : la direction de chaque mur vient du croquis, sa longueur de la mesure.
// Un mur sans mesure (ou deux, s'ils ne sont pas parallèles) est calculé pour que la pièce se referme.
function solve(p) {
  const pts = p.sk.pts, n = pts.length, dirs = [], sl = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = -(b[1] - a[1]), l = Math.hypot(dx, dy) || 1;
    dirs.push([dx / l, dy / l]); sl.push(l);
  }
  const len = Array.from({ length: n }, (_, i) => (p.murs?.[i] > 0 ? p.murs[i] : null));
  const unk = len.map((v, i) => (v == null ? i : -1)).filter((i) => i >= 0);
  const calc = {}, estI = new Set();
  const sum = () => len.reduce((s, v, i) => (v == null ? s : [s[0] + v * dirs[i][0], s[1] + v * dirs[i][1]]), [0, 0]);
  if (unk.length === 1) {
    const [sx, sy] = sum(), d = dirs[unk[0]], x = -(sx * d[0] + sy * d[1]);
    if (x > 0.01) { len[unk[0]] = x; calc[unk[0]] = x; }
  } else if (unk.length === 2) {
    const [sx, sy] = sum(), [a, b] = unk, d1 = dirs[a], d2 = dirs[b], det = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(det) > 0.2) {
      const x1 = (-sx * d2[1] + sy * d2[0]) / det, x2 = (-sy * d1[0] + sx * d1[1]) / det;
      if (x1 > 0.01 && x2 > 0.01) { len[a] = x1; len[b] = x2; calc[a] = x1; calc[b] = x2; }
    }
  }
  // Ce qui reste inconnu est estimé à l'échelle du croquis (dessin en pointillés)
  const r = len.map((v, i) => (v != null && calc[i] == null ? v / sl[i] : null)).filter((v) => v != null).sort((x, y) => x - y);
  const k = r.length ? r[r.length >> 1] : 0.02;
  len.forEach((v, i) => { if (v == null) { len[i] = sl[i] * k; estI.add(i); } });
  // Écart de fermeture, réparti sur les murs au prorata de leur longueur pour le dessin
  let ex = 0, ey = 0;
  len.forEach((v, i) => { ex += v * dirs[i][0]; ey += v * dirs[i][1]; });
  const tot = len.reduce((s, v) => s + v, 0) || 1, P = [[0, 0]];
  for (let i = 0; i < n - 1; i++) P.push([P[i][0] + len[i] * dirs[i][0] - ex * len[i] / tot, P[i][1] + len[i] * dirs[i][1] - ey * len[i] / tot]);
  return { P, len, calc, estI, ferm: estI.size ? null : Math.hypot(ex, ey) };
}

// Mur arrondi (croquis libre) : on mesure la corde (d'un coin à l'autre, en ligne droite) et la flèche
// (le plus grand écart entre la corde et le mur). p.arcs[i] = { f: flèche en m, ext: bombé vers l'extérieur }
function arcOf(p, i, ch) {
  const a = isLibre(p) ? p.arcs?.[i] : null; if (!a) return null;
  const f = a.f > 0.005 ? Math.min(a.f, ch * 2) : null;
  return { f: (a.ext === false ? -1 : 1) * (f ?? ch * 0.15), est: f == null };
}
function geom(p) {
  let P0, keys, info = null, est;
  if (isLibre(p) && p.sk?.pts?.length >= 3) { info = solve(p); P0 = info.P; keys = wallKeys(p); est = info.estI.size > 0; }
  else { const L = p.L || 4, W = p.l || 3; P0 = [[0, W], [L, W], [L, 0], [0, 0]]; keys = MURS; est = !(p.L && p.l); }
  // Deux passes : la première trouve le cadre (les arrondis peuvent dépasser des coins), la seconde place tout à partir de 0
  const build = (P) => {
    const walls = [], ops = [], segs = [], outline = [];
    let extra = 0;
    keys.forEach((k, wi) => {
      const [x1, y1] = P[wi], [x2, y2] = P[(wi + 1) % P.length], ch = Math.hypot(x2 - x1, y2 - y1) || 1e-9;
      const ux = (x2 - x1) / ch, uy = (y2 - y1) / ch, nx = uy, ny = -ux; // (nx, ny) : vers l'intérieur
      const ar = arcOf(p, wi, ch);
      let at, len, arc = null;
      if (ar) {
        const f = ar.f, af = Math.abs(f), sg = Math.sign(f), R = (ch * ch / 4 + af * af) / (2 * af), phi = 4 * Math.atan(2 * af / ch);
        const mx = (x1 + x2) / 2 - nx * f, my = (y1 + y2) / 2 - ny * f; // sommet de l'arc
        const cx = mx + sg * R * nx, cy = my + sg * R * ny, a0 = Math.atan2(y1 - cy, x1 - cx);
        const pt = (a) => [cx + R * Math.cos(a), cy + R * Math.sin(a)];
        const dir = dist(pt(a0 + phi / 2), [mx, my]) < dist(pt(a0 - phi / 2), [mx, my]) ? 1 : -1;
        len = R * phi;
        at = (d) => { const [x, y] = pt(a0 + dir * phi * Math.min(Math.max(d / len, 0), 1)); return [x, y, sg * (cx - x) / R, sg * (cy - y) / R]; };
        arc = { cx, cy, R, a0, dir, phi, f, est: ar.est };
        extra += sg * R * R / 2 * (phi - Math.sin(phi));
      } else { len = ch; at = (d) => [x1 + ux * d, y1 + uy * d, nx, ny]; }
      outline.push([x1, y1]);
      if (arc) for (let j = 1; j < 24; j++) outline.push(at(len * j / 24).slice(0, 2));
      segs.push({ k, i: wi, x1, y1, x2, y2, len, ch, nx, ny, at, arc, est: info ? info.estI.has(wi) : est, calc: info ? info.calc[wi] != null : false });
      const piece = (a, b) => [...at(a).slice(0, 2), ...at(b).slice(0, 2), k, arc ? { cx: arc.cx, cy: arc.cy, R: arc.R, aa: arc.a0 + arc.dir * arc.phi * a / len, ab: arc.a0 + arc.dir * arc.phi * b / len, dir: arc.dir } : null];
      const gaps = [];
      p.ouv.forEach((o, i) => {
        if (o.mur !== k) return;
        const a = Math.min(Math.max(o.dist || 0, 0), len), b = Math.min(a + (o.larg || 0.9), len);
        const [ax, ay] = at(a), [bx, by] = at(b), [, , onx, ony] = at((a + b) / 2), cut = !['R', 'T', 'O'].includes(o.type);
        ops.push({ o, i, x1: ax, y1: ay, x2: bx, y2: by, nx: onx, ny: ony, cut });
        if (cut) gaps.push([a, b]);
      });
      gaps.sort((g, h) => g[0] - h[0]);
      let s = 0;
      for (const [a, b] of gaps) { if (a > s) walls.push(piece(s, a)); s = Math.max(s, b); }
      if (s < len) walls.push(piece(s, len));
    });
    return { walls, ops, segs, outline, extra };
  };
  let B = build(P0);
  const minx = Math.min(...B.outline.map((q) => q[0])), miny = Math.min(...B.outline.map((q) => q[1]));
  const P = P0.map((q) => [q[0] - minx, q[1] - miny]);
  B = build(P);
  const { walls, ops, segs, outline } = B;
  const L = Math.max(...outline.map((q) => q[0])), W = Math.max(...outline.map((q) => q[1]));
  let a2 = 0, o2 = 0, cx = 0, cy = 0;
  P.forEach((q, i) => { const r = P[(i + 1) % P.length]; a2 += q[0] * r[1] - r[0] * q[1]; });
  outline.forEach((q, i) => { const r = outline[(i + 1) % outline.length], c = q[0] * r[1] - r[0] * q[1]; o2 += c; cx += (q[0] + r[0]) * c; cy += (q[1] + r[1]) * c; });
  const area = Math.abs(a2) / 2 + B.extra, centre = o2 ? [cx / (3 * o2), cy / (3 * o2)] : [L / 2, W / 2];
  // Équipements : le long d'un mur (distance depuis son coin gauche), ou au milieu de la pièce (plafond, sol)
  const eqs = (p.eq || []).map((e, i) => {
    const s = e.mur != null ? segs.find((q) => q.k === e.mur) : null;
    if (s) {
      const [x, y, nx, ny] = s.at(Math.min(Math.max(eqDist(e) || 0, 0), s.len));
      return { e, i, s, x: x + nx * 0.14, y: y + ny * 0.14 };
    }
    return { e, i, s: null, x: (e.fx ?? 0.5) * L, y: (e.fy ?? 0.5) * W };
  });
  return { L, W, P, outline, walls, ops, segs, eqs, est, info, area, perim: segs.reduce((s, q) => s + q.len, 0), centre };
}
// Point d'un mur le plus proche de (x, y) : distance le long du mur et écart
function nearOnSeg(s, x, y) {
  if (!s.arc) {
    const t = Math.max(0, Math.min(s.len, (x - s.x1) * (s.x2 - s.x1) / s.len + (y - s.y1) * (s.y2 - s.y1) / s.len));
    return { t, d: Math.hypot(x - s.x1 - (s.x2 - s.x1) * t / s.len, y - s.y1 - (s.y2 - s.y1) * t / s.len) };
  }
  let best = { t: 0, d: Infinity };
  for (let j = 0; j <= 96; j++) { const t = s.len * j / 96, [px, py] = s.at(t), d = Math.hypot(x - px, y - py); if (d < best.d) best = { t, d }; }
  return best;
}
// Mur découpé en petits segments droits (pour les calculs de place libre)
const segLines = (s) => {
  if (!s.arc) return [[s.x1, s.y1, s.x2, s.y2]];
  const o = [];
  for (let j = 0; j < 16; j++) o.push([...s.at(s.len * j / 16).slice(0, 2), ...s.at(s.len * (j + 1) / 16).slice(0, 2)]);
  return o;
};
const aire = (p) => { const g = geom(p); return g.est ? null : g.area; };
function dimsTxt(p) {
  if (!isLibre(p)) return p.L && p.l ? `${fmt(p.L)} × ${fmt(p.l)} m · ${fmt2(p.L * p.l)} m²` : 'Dimensions à prendre';
  if (!p.sk) return 'Croquis à dessiner';
  const s = aire(p);
  return `Forme libre, ${p.sk.pts.length} murs · ` + (s == null ? 'murs à mesurer' : fmt2(s) + ' m²');
}
const eqDist = (e) => e.dm ?? e.d;
const eqCount = (p) => Object.entries(EQ).map(([k, [nom]]) => [nom, p.eq.filter((e) => e.t === k).length]).filter(([, n]) => n).map(([nom, n]) => n + ' × ' + nom.toLowerCase()).join(' · ');
function eqLabel(p, e) {
  const n = p.eq.slice(0, p.eq.indexOf(e) + 1).filter((x) => x.t === e.t).length;
  return EQ[e.t][1] + n;
}
function label(p, o, i) {
  const n = p.ouv.slice(0, i + 1).filter((x) => x.type === o.type).length;
  return o.type + n;
}
function oDesc(o) {
  return [o.larg && 'l ' + fmt(o.larg), o.haut && 'h ' + fmt(o.haut), o.all && 'all. ' + fmt(o.all)].filter(Boolean).join(' ');
}
// Angle d'un texte posé le long d'un mur, toujours lisible (jamais à l'envers)
const upright = (deg) => (deg > 90 ? deg - 180 : deg <= -90 ? deg + 180 : deg);

function sketch(p) {
  if (!p) return '';
  const g = geom(p), sc = 420 / Math.max(g.L, g.W, 0.5), m = 64, libre = isLibre(p);
  const X = (x) => m + x * sc, Y = (y) => m + (g.W - y) * sc;
  const out = [`<polygon points="${g.outline.map((q) => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="var(--card)" opacity=".7"/>`];
  for (const w of g.walls) {
    const s = g.segs.find((q) => q.k === w[4]), dash = s.est || s.arc?.est ? ' stroke-dasharray="10 8"' : '';
    if (w[5]) { // arc : dans le dessin, y est retourné, donc le sens trigonométrique devient le sens horaire
      const a = w[5], large = Math.abs(a.ab - a.aa) > Math.PI ? 1 : 0;
      out.push(`<path class="w" data-w="${w[4]}" d="M${X(w[0])} ${Y(w[1])}A${a.R * sc} ${a.R * sc} 0 ${large} ${a.dir > 0 ? 0 : 1} ${X(w[2])} ${Y(w[3])}"${dash}/>`);
    } else out.push(`<line class="w" data-w="${w[4]}" x1="${X(w[0])}" y1="${Y(w[1])}" x2="${X(w[2])}" y2="${Y(w[3])}"${dash}/>`);
  }
  for (const q of g.ops) {
    const off = 14 / sc;
    if (q.cut) {
      out.push(`<line class="o" x1="${X(q.x1)}" y1="${Y(q.y1)}" x2="${X(q.x2)}" y2="${Y(q.y2)}"/>`);
      if (q.o.type === 'P' || q.o.type === 'PF') { // battant de porte
        const len = Math.hypot(q.x2 - q.x1, q.y2 - q.y1);
        out.push(`<line class="od" x1="${X(q.x1)}" y1="${Y(q.y1)}" x2="${X(q.x1 + q.nx * len)}" y2="${Y(q.y1 + q.ny * len)}"/>`);
      }
    } else out.push(`<line class="o" stroke-dasharray="3 3" x1="${X(q.x1 + q.nx * off)}" y1="${Y(q.y1 + q.ny * off)}" x2="${X(q.x2 + q.nx * off)}" y2="${Y(q.y2 + q.ny * off)}"/>`);
    const lx = (q.x1 + q.x2) / 2 + q.nx * 34 / sc, ly = (q.y1 + q.y2) / 2 + q.ny * 34 / sc;
    out.push(`<text class="ot" x="${X(lx)}" y="${Y(ly) + 4}" text-anchor="middle">${esc(label(p, q.o, q.i))}</text>`);
  }
  for (const s of g.segs) {
    const [mx, my, snx, sny] = s.at(s.len / 2), cx = X(mx - snx * 20 / sc), cy = Y(my - sny * 20 / sc);
    out.push(`<g class="wlg" data-w="${s.k}"><circle class="wlb" cx="${cx}" cy="${cy}" r="11"/><text class="wl" x="${cx}" y="${cy + 4}" text-anchor="middle">${s.k}</text></g>`);
    const v = libre ? p.murs?.[s.i] ?? g.info.len[s.i] : (s.k === 'A' ? p.L : s.k === 'B' ? p.l : null);
    if (v == null || (!libre && s.est)) continue;
    const tx = X(mx - snx * 44 / sc), ty = Y(my - sny * 44 / sc), ang = upright(Math.atan2(-(s.y2 - s.y1), s.x2 - s.x1) * 180 / Math.PI);
    const txt = (s.est ? '≈ ' : s.calc ? '= ' : '') + fmt(s.est || s.calc ? +v.toFixed(2) : v) + (s.arc ? (s.arc.est ? ' · flèche ?' : ' · f ' + fmt(Math.abs(s.arc.f))) : '');
    out.push(`<text class="${s.est ? 'dm es' : s.calc ? 'dm cl' : 'dm'}" x="${tx}" y="${ty + 4}" text-anchor="middle" transform="rotate(${ang.toFixed(1)} ${tx} ${ty})">${txt}</text>`);
  }
  for (const q of g.eqs) {
    const [, code, col] = EQ[q.e.t] || EQ.AU, x = X(q.x), y = Y(q.y);
    out.push(`<g class="eq" data-eq="${q.e.id}"><circle cx="${x}" cy="${y}" r="18" fill="transparent"/><circle cx="${x}" cy="${y}" r="12" fill="${col}" stroke="#fff" stroke-width="2"/><text class="eqt" x="${x}" y="${y + 3.5}" text-anchor="middle">${code}</text></g>`);
  }
  const t = g.est ? (libre ? 'Mesure les murs' : 'Mesure la longueur et la largeur') : libre ? fmt2(g.area) + ' m²' : `${fmt(p.L)} × ${fmt(p.l)} m`;
  const [tx0, ty0] = freeSpot(g, t.length * 7.5 / sc, sc);
  out.push(`<text class="ct" x="${X(tx0)}" y="${Y(ty0) + 5}" text-anchor="middle">${esc(t)}</text>`);
  return `<svg class="sk" viewBox="0 0 ${g.L * sc + 2 * m} ${g.W * sc + 2 * m}" data-m="${m}" data-sc="${sc}" data-h="${g.W}" role="img" aria-label="Croquis de ${esc(p.nom)}">${out.join('')}</svg>`;
}

function inPoly(P, x, y) {
  let r = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
  }
  return r;
}
// Place un texte dans la zone la plus dégagée de la pièce : loin des murs, des battants de porte et des repères.
function freeSpot(g, tw, sc) {
  const segs = g.segs.flatMap(segLines);
  for (const q of g.ops) {
    const lx = (q.x1 + q.x2) / 2 + q.nx * 34 / sc, ly = (q.y1 + q.y2) / 2 + q.ny * 34 / sc;
    segs.push([lx - 12 / sc, ly, lx + 12 / sc, ly]);
    if (q.cut && (q.o.type === 'P' || q.o.type === 'PF')) {
      const len = Math.hypot(q.x2 - q.x1, q.y2 - q.y1);
      segs.push([q.x1, q.y1, q.x1 + q.nx * len, q.y1 + q.ny * len]);
    }
  }
  for (const q of g.eqs) segs.push([q.x - 8 / sc, q.y, q.x + 8 / sc, q.y]);
  const dSeg = (x, y, [x1, y1, x2, y2]) => {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2)) : 0;
    return Math.hypot(x - x1 - t * dx, y - y1 - t * dy);
  };
  const inside = (x, y) => inPoly(g.outline, x, y);
  const [cx, cy] = g.centre, size = Math.max(g.L, g.W);
  let best = [cx, cy], bs = -Infinity;
  for (let i = 0; i <= 16; i++) for (let j = 0; j <= 16; j++) {
    const x = g.L * i / 16, y = g.W * j / 16;
    if (!inside(x, y)) continue;
    // le texte occupe une largeur tw : on teste son milieu et ses deux bouts
    const clear = Math.min(...[-tw / 2, 0, tw / 2].flatMap((dx) => segs.map((s) => dSeg(x + dx, y, s))));
    const score = Math.min(clear, 40 / sc) - 0.08 * Math.hypot(x - cx, y - cy) / size * (40 / sc);
    if (score > bs) { bs = score; best = [x, y]; }
  }
  return best;
}

// ---------- Éditeur de croquis (au doigt ou au stylet) ----------
// Un trait continu = le tour de la pièce, redressé tout seul. Une touche = un coin.
const ED_W = 400, ED_H = 300;
let ed = { pid: null, pts: [], stroke: null };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const a = pts[0], b = pts[pts.length - 1], L = dist(a, b);
  let dmax = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const q = pts[i], d = L < 1e-6 ? dist(q, a) : Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / L;
    if (d > dmax) { dmax = d; idx = i; }
  }
  return dmax > eps ? rdp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(pts.slice(idx), eps)) : [a, b];
}
function straighten(pts, ortho) {
  const P = pts.map((q) => [...q]);
  const clean = () => {
    for (let again = true; again && P.length > 3;) {
      again = false;
      for (let i = 0; i < P.length; i++) {
        const a = P[(i - 1 + P.length) % P.length], b = P[i], c = P[(i + 1) % P.length], ab = dist(a, b), bc = dist(b, c);
        const sin = Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / ((ab * bc) || 1);
        if (ab < 8 || sin < 0.17) { P.splice(i, 1); again = true; break; }
      }
    }
  };
  clean();
  if (ortho) for (let it = 0; it < 20; it++) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], ang = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0])) * 180 / Math.PI;
    if (ang < 20 || ang > 160) { const y = (a[1] + b[1]) / 2; a[1] = y; b[1] = y; }
    else if (Math.abs(ang - 90) < 20) { const x = (a[0] + b[0]) / 2; a[0] = x; b[0] = x; }
  }
  clean();
  // Sens des aiguilles d'une montre à l'écran, et mur 1 qui part du coin en haut à gauche
  let a2 = 0;
  P.forEach((q, i) => { const r = P[(i + 1) % P.length]; a2 += q[0] * r[1] - r[0] * q[1]; });
  if (a2 < 0) P.reverse();
  let s = 0;
  P.forEach((q, i) => { if (q[1] < P[s][1] - 4 || (Math.abs(q[1] - P[s][1]) <= 4 && q[0] < P[s][0])) s = i; });
  return P.slice(s).concat(P.slice(0, s)).map((q) => [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10]);
}
function edDraw() {
  const svg = $('#ed'); if (!svg) return;
  const pts = ed.pts, o = [];
  if (pts.length > 1) o.push(`<polyline class="edl" points="${pts.map((q) => q.join(',')).join(' ')}"/>`);
  if (ed.stroke?.length > 1) o.push(`<polyline class="eds" points="${ed.stroke.map((q) => q.join(',')).join(' ')}"/>`);
  pts.forEach((q, i) => o.push(`<circle class="${i ? 'edp' : 'edp first'}" cx="${q[0]}" cy="${q[1]}" r="${i ? 5 : 9}"/>`));
  $('#edLayer').innerHTML = o.join('');
  const b = $('#edCloseBtn'); if (b) b.disabled = pts.length < 3;
}
function edFinish(p, pts) {
  const P = straighten(pts, $('#edOrtho')?.checked !== false);
  if (P.length < 3) { toast('Il faut au moins 3 murs : redessine la pièce'); ed.pts = []; return edDraw(); }
  p.sk = { pts: P }; p.murs = P.map(() => null); p.arcs = {}; ed.pts = [];
  touch(); render();
  toast(P.length + ' murs. Mesure-les dans l\'ordre : le mur à mesurer s\'allume.', 4500);
  $('[data-wl="0"]')?.focus();
}
function edBind() {
  const svg = $('#ed'), p = pc(); if (!svg || !p) return;
  if (ed.pid !== p.id) ed = { pid: p.id, pts: [], stroke: null };
  edDraw();
  const pt = (e) => { const m = svg.getScreenCTM().inverse(), r = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [Math.max(0, Math.min(ED_W, r.x)), Math.max(0, Math.min(ED_H, r.y))]; };
  svg.addEventListener('pointerdown', (e) => { e.preventDefault(); svg.setPointerCapture(e.pointerId); ed.stroke = [pt(e)]; });
  svg.addEventListener('pointermove', (e) => {
    if (!ed.stroke) return;
    const q = pt(e); if (dist(q, ed.stroke[ed.stroke.length - 1]) > 2) { ed.stroke.push(q); edDraw(); }
  });
  const up = (e) => {
    const s = ed.stroke; ed.stroke = null; if (!s) return;
    let len = 0; for (let i = 1; i < s.length; i++) len += dist(s[i - 1], s[i]);
    const ortho = $('#edOrtho')?.checked !== false;
    if (len < 10) { // une touche : un coin
      let q = s[0];
      if (ed.pts.length >= 3 && dist(q, ed.pts[0]) < 18) return edFinish(p, ed.pts);
      const last = ed.pts[ed.pts.length - 1];
      if (last && ortho) {
        const ang = Math.abs(Math.atan2(q[1] - last[1], q[0] - last[0])) * 180 / Math.PI;
        if (ang < 20 || ang > 160) q = [q[0], last[1]]; else if (Math.abs(ang - 90) < 20) q = [last[0], q[1]];
      }
      ed.pts.push(q); return edDraw();
    }
    // un trait : on garde les coins
    const closed = dist(s[0], s[s.length - 1]) < 40;
    let c = rdp(s, 12);
    if (closed) c = c.slice(0, -1);
    if (ed.pts.length && dist(c[0], ed.pts[ed.pts.length - 1]) < 25) c = c.slice(1);
    const all = ed.pts.concat(c);
    if ((closed && !ed.pts.length) || (ed.pts.length >= 1 && all.length >= 3 && dist(all[all.length - 1], all[0]) < 25)) {
      return edFinish(p, closed && !ed.pts.length ? c : all.slice(0, dist(all[all.length - 1], all[0]) < 25 && all.length > 3 ? -1 : undefined));
    }
    ed.pts = all; edDraw();
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', () => { ed.stroke = null; edDraw(); });
}
function editorHtml() {
  const dots = [];
  for (let x = 20; x < ED_W; x += 20) for (let y = 20; y < ED_H; y += 20) dots.push(`M${x} ${y}h.01`);
  return `<div class="edw"><svg id="ed" viewBox="0 0 ${ED_W} ${ED_H}" aria-label="Zone de dessin du croquis"><path class="edg" d="${dots.join('')}"/><g id="edLayer"></g></svg></div>
    <div class="row" style="margin-top:10px"><button class="btn sm" data-a="edUndo">Annuler le dernier coin</button><button class="btn sm" data-a="edClear">Effacer</button>
    <button class="btn sm p" data-a="edClose" id="edCloseBtn" disabled>Fermer la pièce</button>
    <label class="tg"><input type="checkbox" id="edOrtho" checked> Angles droits</label></div>
    <p class="hint">Dessine le tour de la pièce d'un seul trait avec le doigt : les murs sont redressés tout seuls. Ou touche chaque coin l'un après l'autre, puis touche le premier coin (en orange) pour fermer. Les murs en biais restent possibles si tu décoches « Angles droits ».</p>`;
}
function libreHtml(p) {
  if (!p.sk) return editorHtml();
  const g = geom(p);
  return `<div class="skw"></div><div id="eqw">${eqBar(p)}</div>
    <div class="walls">${g.segs.map((s) => {
      const v = p.murs?.[s.i], ph = s.calc ? '= ' + fmt(+g.info.len[s.i].toFixed(3)) : 'à mesurer';
      return `<label class="f unit">Mur ${s.k}${p.arcs[s.i] ? ' (corde)' : ''}<input class="m lz" data-wl="${s.i}" inputmode="decimal" value="${fmt(v)}" placeholder="${ph}"></label>`;
    }).join('')}${g.segs.filter((s) => p.arcs[s.i]).map((s) => `<label class="f unit arcf">Flèche mur ${s.k}<input class="m lz" data-af="${s.i}" inputmode="decimal" value="${fmt(p.arcs[s.i].f)}" placeholder="à mesurer"></label>
      <label class="f arcf">Mur ${s.k} bombé<select data-ae="${s.i}"><option value="ext"${p.arcs[s.i].ext !== false ? ' selected' : ''}>vers l'extérieur</option><option value="int"${p.arcs[s.i].ext === false ? ' selected' : ''}>vers l'intérieur</option></select></label>`).join('')}<label class="f unit">Hauteur sous plafond<input class="m lz" data-pk="h" inputmode="decimal" value="${fmt(p.h)}"></label></div>
    <div class="arcs"><b>Mur arrondi :</b>${g.segs.map((s) => `<button class="btn sm${p.arcs[s.i] ? ' on' : ''}" data-a="arc" data-i="${s.i}" aria-pressed="${!!p.arcs[s.i]}">⌒ ${s.k}</button>`).join('')}</div>
    <p class="hint">Pour un mur courbe ou un angle arrondi, touche son numéro. Mesure au laser la <b>corde</b> (d'un coin à l'autre, en ligne droite) dans « Mur », puis la <b>flèche</b> : l'écart entre la corde et le mur, au milieu. Pour un angle arrondi, dessine un petit mur coupant l'angle, puis arrondis-le.</p>
    <div class="row" style="margin-top:8px"><button class="btn sm" data-a="redraw">Redessiner le croquis</button></div>
    <p class="hint">Mur 1 en haut à gauche, puis dans le sens des aiguilles d'une montre. Un mur sans mesure est calculé si c'est possible (« = »), sinon estimé d'après ton dessin (« ≈ », en pointillés). Les ouvertures se placent depuis le coin gauche du mur, vu de l'intérieur.</p>`;
}
function refreshLibre(p) {
  const g = geom(p);
  $('.skw').innerHTML = sketch(p); $('#surf').innerHTML = surf(p);
  for (const s of g.segs) { const el = $(`[data-wl="${s.i}"]`); if (el) el.placeholder = s.calc ? '= ' + fmt(+g.info.len[s.i].toFixed(3)) : 'à mesurer'; }
  hlWall(document.activeElement);
}
// Équipements : on choisit un type, puis on touche le croquis à l'endroit voulu (près d'un mur, ou au milieu pour un plafonnier)
let place = null;
function eqBar(p) {
  const n = {};
  for (const e of p.eq) n[e.t] = (n[e.t] || 0) + 1;
  const list = p.eq.map((e) => `<button class="btn sm eqc" data-a="eqE" data-id="${e.id}"><i style="background:${EQ[e.t][2]}">${EQ[e.t][1]}</i>${esc(eqLabel(p, e))}${e.mur != null ? ' · mur ' + esc(e.mur) : ''}${e.h != null ? ' · h ' + fmt(e.h) : ''}</button>`).join('');
  return `<div class="eqbar"><b>Équipements</b>${Object.entries(EQ).map(([k, [nom, code, col]]) => `<button class="btn sm eqb${place === k ? ' on' : ''}" data-a="eqT" data-t="${k}" aria-pressed="${place === k}"><i style="background:${col}">${code}</i>${esc(nom)}${n[k] ? ` <span class="n">${n[k]}</span>` : ''}</button>`).join('')}</div>
    <p class="hint">${place ? `<b>Touche le croquis</b> pour placer : ${esc(EQ[place][0].toLowerCase())}. Près d'un mur, il se colle au mur ; au milieu, c'est au plafond ou au sol. Touche encore le bouton pour arrêter.` : 'Choisis un équipement, puis touche le croquis à l\'endroit où il se trouve. Touche un repère pour noter sa hauteur, sa distance exacte ou le supprimer.'}</p>
    ${list ? `<div class="eql">${list}</div>` : ''}`;
}
function refreshEq(p) {
  for (const el of $$('.skw')) { el.innerHTML = sketch(p); el.classList.toggle('placing', !!place); }
  if ($('#eqw')) $('#eqw').innerHTML = eqBar(p);
}
// Touche sur le croquis : repère du plan (x vers la droite, y vers le haut, en mètres)
function eqTap(e, svg, p) {
  const r = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  const m = +svg.dataset.m, sc = +svg.dataset.sc, x = (r.x - m) / sc, y = +svg.dataset.h - (r.y - m) / sc, g = geom(p);
  let best = null;
  for (const s of g.segs) {
    const { t, d } = nearOnSeg(s, x, y);
    if (!best || d < best.d) best = { s, t, d };
  }
  const eq = { id: uid(), t: place, h: null, note: '' };
  if (best && best.d < Math.max(0.3, 30 / sc)) Object.assign(eq, { mur: best.s.k, d: Math.round(best.t * 100) / 100, dm: null });
  else if (inPoly(g.outline, x, y)) Object.assign(eq, { fx: Math.round(x / (g.L || 1) * 1000) / 1000, fy: Math.round(y / (g.W || 1) * 1000) / 1000 });
  else return toast('Touche à l\'intérieur de la pièce');
  p.eq.push(eq); touch(); refreshEq(p);
  toast(eqLabel(p, eq) + ' placé' + (eq.mur != null ? ' sur le mur ' + eq.mur : ' au milieu de la pièce'));
}
function eqDialog(p, id) {
  const e = p.eq.find((x) => x.id === id); if (!e) return;
  const g = geom(p), q = g.eqs.find((z) => z.e === e);
  dialog(`<h2>${esc(eqLabel(p, e))} · ${esc(EQ[e.t][0])}</h2>
    <div class="fields">
      <label class="f">Type<select id="eqT">${Object.entries(EQ).map(([k, [nom]]) => `<option value="${k}"${e.t === k ? ' selected' : ''}>${esc(nom)}</option>`).join('')}</select></label>
      <label class="f unit">Hauteur depuis le sol<input id="eqH" class="m" inputmode="decimal" value="${fmt(e.h)}" placeholder="Ex. 0,30"></label>
      ${e.mur != null ? `<label class="f unit">Distance depuis le coin gauche du mur ${esc(e.mur)}<input id="eqD" class="m" inputmode="decimal" value="${fmt(e.dm)}" placeholder="≈ ${fmt(+(q?.s ? Math.min(e.d, q.s.len) : e.d).toFixed(2))} (d'après le croquis)"></label>` : '<p class="hint">Placé au milieu de la pièce (plafond ou sol). Pour le coller à un mur, supprime-le et touche le croquis près du mur.</p>'}
    </div>
    <label class="f" style="margin-top:10px">Note<input id="eqN" value="${esc(e.note)}" placeholder="Ex. double, 16 A, à déplacer…"></label>
    <div class="row" style="margin-top:14px"><button class="btn p" data-d="ok">Enregistrer</button><button class="btn del" data-d="del">Supprimer</button><button class="btn" data-d="x">Fermer</button></div>`, (b) => {
    b.addEventListener('focusin', (ev) => { if (ev.target.classList.contains('m')) try { ev.target.select(); } catch (er) { /* */ } });
    b.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); b.querySelector('[data-d="ok"]').click(); } });
    b.onclick = (ev) => {
      const d = ev.target.closest('[data-d]')?.dataset.d; if (!d) return;
      if (d === 'ok') { e.t = $('#eqT').value; e.h = num($('#eqH').value); e.note = $('#eqN').value.trim(); if ($('#eqD')) e.dm = num($('#eqD').value); }
      if (d === 'del') p.eq = p.eq.filter((x) => x !== e);
      closeDialog();
      if (d !== 'x') { touch(); refreshEq(p); }
    };
  });
  setTimeout(() => $('#eqH')?.focus(), 50);
}
function hlWall(el) {
  const i = el?.dataset?.wl ?? el?.dataset?.af ?? el?.dataset?.ae, k = i != null ? String(+i + 1) : null;
  for (const n of $$('.sk [data-w]')) n.classList.toggle('hl', n.dataset.w === k);
}

// ---------- Feuilles blanches : dessin libre (détail, coupe, façade, schéma…) ----------
// f = { id, nom, p: pièce ou null, t, s: [{ c: couleur, w: épaisseur, d: [x, y, x, y…] }] } ; feuille A4 paysage 1400 × 990
const FW = 1400, FH = 990;
const COULEURS = [['#15191c', 'Noir'], ['#d62d20', 'Rouge'], ['#1d4fc4', 'Bleu'], ['#14875a', 'Vert'], ['#e8a200', 'Jaune']];
const EPAIS = [[3, 'Fin'], [6, 'Moyen'], [14, 'Épais']];
function strokePath(st) {
  const d = st.d, n = d.length / 2;
  if (n === 1) return `M${d[0]} ${d[1]}l.01 0`;
  let o = `M${d[0]} ${d[1]}`;
  for (let i = 1; i < n - 1; i++) o += `Q${d[2 * i]} ${d[2 * i + 1]} ${(d[2 * i] + d[2 * i + 2]) / 2} ${(d[2 * i + 1] + d[2 * i + 3]) / 2}`;
  return o + `L${d[2 * n - 2]} ${d[2 * n - 1]}`;
}
function feuilleSvg(f, cls = '', standalone = false) {
  return `<svg ${standalone ? 'xmlns="http://www.w3.org/2000/svg" ' : ''}${cls ? `class="${cls}" ` : ''}viewBox="0 0 ${FW} ${FH}"${standalone ? ` width="${FW}" height="${FH}"` : ''} role="img" aria-label="${esc(f.nom)}"><rect width="${FW}" height="${FH}" fill="#fff"/>${f.s.map((st) => `<path d="${strokePath(st)}" fill="none" stroke="${st.c}" stroke-width="${st.w}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}</svg>`;
}
function feuillesCard(c, p) {
  const list = c.feuilles.filter((f) => (p ? f.p === p.id : true));
  return `<div class="card"><h2>Dessins libres <span class="n">${list.length}</span></h2>
    <p class="hint">Une feuille blanche pour dessiner ce que tu veux : détail, coupe, façade, escalier, schéma électrique, plan de masse… Au doigt ou au stylet.</p>
    ${list.length ? `<div class="fl">${list.map((f) => `<button class="fth" data-a="openF" data-id="${f.id}">${feuilleSvg(f)}<span>${esc(f.nom)}${!p && f.p ? ' · ' + esc(c.pieces.find((x) => x.id === f.p)?.nom || '') : ''}</span></button>`).join('')}</div>` : ''}
    <button class="btn b" data-a="newF" style="margin-top:10px">Nouvelle feuille</button></div>`;
}
function openFeuille(cid, fid) {
  const F = () => S.chantiers.find((c) => c.id === cid)?.feuilles.find((f) => f.id === fid); // relu à chaque fois (la synchro peut remplacer l'objet)
  if (!F()) return;
  let col = S.fcol || COULEURS[0][0], w = S.fw || 6, tool = 'pen', droit = false, cur = null, penSeen = false;
  const hist = [];
  const el = document.createElement('div');
  el.id = 'sheet'; el.className = 'sheet';
  el.innerHTML = `<div class="shbar">
      <input id="shNom" value="${esc(F().nom)}" aria-label="Nom de la feuille">
      <div class="shg">${COULEURS.map(([c, n]) => `<button class="shc" data-c="${c}" style="background:${c}" aria-label="${n}"></button>`).join('')}</div>
      <div class="shg">${EPAIS.map(([v, n]) => `<button class="btn sm" data-w="${v}">${n}</button>`).join('')}</div>
      <div class="shg"><button class="btn sm" data-t="pen">Crayon</button><button class="btn sm" data-t="gom">Gomme</button><button class="btn sm" data-t="droit">Trait droit</button></div>
      <div class="shg"><button class="btn sm" data-x="undo">Annuler</button><button class="btn sm" data-x="clear">Tout effacer</button><button class="btn sm ghost del" data-x="del">Supprimer</button><button class="btn sm p" data-x="ok">Terminé</button></div>
    </div><div class="shpad"><svg id="shsvg" viewBox="0 0 ${FW} ${FH}"><rect width="${FW}" height="${FH}" fill="#fff"/><g id="shl"></g><path id="shcur" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg></div>`;
  document.body.append(el); document.body.classList.add('noscroll');
  const svg = $('#shsvg', el), layer = $('#shl', el), curP = $('#shcur', el);
  const draw = () => { layer.innerHTML = F().s.map((st) => `<path d="${strokePath(st)}" fill="none" stroke="${st.c}" stroke-width="${st.w}" stroke-linecap="round" stroke-linejoin="round"/>`).join(''); };
  const ui = () => {
    for (const b of $$('[data-c]', el)) b.classList.toggle('on', b.dataset.c === col && tool !== 'gom');
    for (const b of $$('[data-w]', el)) b.classList.toggle('on', +b.dataset.w === w);
    for (const b of $$('[data-t]', el)) b.classList.toggle('on', b.dataset.t === 'droit' ? droit : b.dataset.t === tool);
    svg.style.cursor = tool === 'gom' ? 'cell' : 'crosshair';
  };
  const snap = () => { hist.push(F().s.slice()); if (hist.length > 60) hist.shift(); };
  const pt = (e) => { const r = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [Math.round(Math.max(0, Math.min(FW, r.x))), Math.round(Math.max(0, Math.min(FH, r.y)))]; };
  const erase = (q) => {
    const near = (st) => {
      const d = st.d, r = 18 + st.w / 2;
      if (d.length === 2) return Math.hypot(d[0] - q[0], d[1] - q[1]) < r;
      for (let i = 0; i + 3 < d.length; i += 2) {
        const x1 = d[i], y1 = d[i + 1], dx = d[i + 2] - x1, dy = d[i + 3] - y1, l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, ((q[0] - x1) * dx + (q[1] - y1) * dy) / l2)) : 0;
        if (Math.hypot(q[0] - x1 - t * dx, q[1] - y1 - t * dy) < r) return true;
      }
      return false;
    };
    const f = F(), keep = f.s.filter((st) => !near(st));
    if (keep.length !== f.s.length) { f.s = keep; draw(); }
  };
  draw(); ui();
  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    else if (e.pointerType === 'touch' && penSeen) return; // stylet utilisé : la paume posée sur l'écran ne dessine pas
    if (cur) return;
    e.preventDefault(); svg.setPointerCapture(e.pointerId);
    const q = pt(e);
    if (tool === 'gom') { snap(); cur = { gom: true, id: e.pointerId }; return erase(q); }
    cur = { id: e.pointerId, c: col, w, d: [...q] };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!cur || e.pointerId !== cur.id) return;
    const evs = e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]; // tous les points d'un geste rapide
    if (cur.gom) { for (const v of evs) erase(pt(v)); return; }
    if (droit) cur.d = [cur.d[0], cur.d[1], ...pt(e)];
    else for (const v of evs) { const q = pt(v), n = cur.d.length; if (Math.hypot(q[0] - cur.d[n - 2], q[1] - cur.d[n - 1]) >= 2) cur.d.push(...q); }
    curP.setAttribute('d', strokePath(cur)); curP.setAttribute('stroke', cur.c); curP.setAttribute('stroke-width', cur.w);
  });
  const end = (e) => {
    if (!cur || e.pointerId !== cur.id) return;
    const st = cur; cur = null; curP.removeAttribute('d');
    if (st.gom) return touch();
    snap(); F().s.push({ c: st.c, w: st.w, d: st.d }); draw(); touch();
  };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  const close = () => { el.remove(); document.body.classList.remove('noscroll'); pendingRender = false; render(); };
  $('#shNom', el).addEventListener('change', (e) => { F().nom = e.target.value.trim() || 'Dessin'; touch(); });
  $('.shbar', el).addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { col = S.fcol = b.dataset.c; if (tool === 'gom') tool = 'pen'; }
    if (b.dataset.w) { w = S.fw = +b.dataset.w; if (tool === 'gom') tool = 'pen'; }
    if (b.dataset.t === 'droit') { droit = !droit; tool = 'pen'; }
    else if (b.dataset.t) tool = b.dataset.t;
    const x = b.dataset.x;
    if (x === 'undo') { if (hist.length) { F().s = hist.pop(); draw(); touch(); } else toast('Rien à annuler'); }
    if (x === 'clear' && F().s.length && await ask('Effacer tout le dessin ?', 'Tout effacer')) { snap(); F().s = []; draw(); touch(); }
    if (x === 'del' && await ask(`Supprimer la feuille « ${F().nom} » ?`, 'Supprimer')) { const c = S.chantiers.find((z) => z.id === cid); c.feuilles = c.feuilles.filter((f) => f.id !== fid); touch(); return close(); }
    if (x === 'ok') { F().nom = $('#shNom', el).value.trim() || 'Dessin'; touch(); return close(); }
    ui();
  });
}

// ---------- Exports ----------
function dxf(c, unit) {
  const f = { m: 1, cm: 100, mm: 1000 }[unit];
  const e = [];
  const n = (v) => (Math.round(v * f * 1000) / 1000).toString();
  const enc = (s) => String(s).replace(/[^\x20-\x7e]/g, (ch) => '\\U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
  const line = (x1, y1, x2, y2, ly) => e.push('0', 'LINE', '8', ly, '10', n(x1), '20', n(y1), '30', '0', '11', n(x2), '21', n(y2), '31', '0');
  // TEXT centré sur (x, y) ; left = true pour un texte aligné à gauche
  const text = (x, y, h, s, ly, rot = 0, left = false) => e.push('0', 'TEXT', '8', ly, '10', n(x), '20', n(y), '30', '0', '40', n(h), '1', enc(s), '50', String(rot),
    ...(left ? [] : ['72', '1', '11', n(x), '21', n(y), '31', '0']));
  let ox = 0, maxW = 0;
  for (const p of c.pieces) {
    const g = geom(p);
    if (isLibre(p) ? !p.sk : g.est) { text(ox, 1, 0.2, p.nom + ' : dimensions non prises', 'TEXTES', 0, true); ox += 6; continue; }
    for (const w of g.walls) {
      if (!w[5]) { line(ox + w[0], w[1], ox + w[2], w[3], 'MURS'); continue; }
      const a = w[5], deg = (r) => ((r * 180 / Math.PI) % 360 + 360) % 360, [s0, s1] = a.dir > 0 ? [a.aa, a.ab] : [a.ab, a.aa];
      e.push('0', 'ARC', '8', 'MURS', '10', n(ox + a.cx), '20', n(a.cy), '30', '0', '40', n(a.R), '50', deg(s0).toFixed(4), '51', deg(s1).toFixed(4));
    }
    for (const q of g.ops) {
      const lay = q.cut ? 'OUVERTURES' : 'EQUIPEMENTS', d = q.cut ? 0 : 0.05;
      line(ox + q.x1 + q.nx * d, q.y1 + q.ny * d, ox + q.x2 + q.nx * d, q.y2 + q.ny * d, lay);
      if (q.cut) { // jambages
        line(ox + q.x1, q.y1, ox + q.x1 + q.nx * 0.1, q.y1 + q.ny * 0.1, lay);
        line(ox + q.x2, q.y2, ox + q.x2 + q.nx * 0.1, q.y2 + q.ny * 0.1, lay);
      }
      const lx = (q.x1 + q.x2) / 2 + q.nx * 0.3, ly = (q.y1 + q.y2) / 2 + q.ny * 0.3;
      text(ox + lx, ly, 0.08, label(p, q.o, q.i) + ' ' + oDesc(q.o), 'TEXTES');
    }
    for (const q of g.eqs) {
      e.push('0', 'CIRCLE', '8', 'EQUIPEMENTS', '10', n(ox + q.x), '20', n(q.y), '30', '0', '40', n(0.08));
      text(ox + q.x, q.y - 0.02, 0.06, EQ[q.e.t][1], 'EQUIPEMENTS');
      text(ox + q.x + 0.11, q.y - 0.03, 0.06, eqLabel(p, q.e) + (q.e.h != null ? ' h ' + fmt(q.e.h) : ''), 'EQUIPEMENTS', 0, true);
    }
    const [cx, cy] = g.centre;
    text(ox + cx, cy + 0.1, 0.18, p.nom, 'TEXTES');
    text(ox + cx, cy - 0.15, 0.11, (g.est ? 'env. ' : '') + fmt2(g.area) + ' m2' + (p.h ? ' - HSP ' + fmt(p.h) : ''), 'TEXTES');
    for (const s of g.segs) {
      if (!isLibre(p) && s.k !== 'A' && s.k !== 'B') continue;
      const ang = upright(Math.atan2(s.y2 - s.y1, s.x2 - s.x1) * 180 / Math.PI);
      const [mx, my, snx, sny] = s.at(s.len / 2);
      text(ox + mx - snx * 0.25, my - sny * 0.25, 0.12, (s.est ? 'env. ' : '') + fmt(+s.ch.toFixed(3)) + (s.arc ? ' (corde) f ' + (s.arc.est ? '?' : fmt(Math.abs(s.arc.f))) : ''), 'COTES', +ang.toFixed(2));
    }
    ox += g.L + 1.5; maxW = Math.max(maxW, g.W);
  }
  text(0, maxW + 1, 0.3, c.nom + (c.adresse ? ' - ' + c.adresse : ''), 'TEXTES', 0, true);
  text(0, maxW + 0.6, 0.12, 'Relevé du ' + (c.date || today()) + ' - unité : ' + unit + ' - à vérifier sur place', 'TEXTES', 0, true);
  const head = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', '5',
    ...[['MURS', 7], ['OUVERTURES', 5], ['EQUIPEMENTS', 3], ['COTES', 1], ['TEXTES', 8]].flatMap(([nm, col]) => ['0', 'LAYER', '2', nm, '70', '0', '62', String(col), '6', 'CONTINUOUS']),
    '0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'];
  return [...head, ...e, '0', 'ENDSEC', '0', 'EOF'].join('\r\n') + '\r\n';
}

function csv(c) {
  const r = [['Chantier', 'Pièce', 'Niveau', 'Élément', 'Mur', 'Depuis coin gauche (m)', 'Largeur (m)', 'Hauteur (m)', 'Allège (m)', 'Valeur (m)']];
  for (const p of c.pieces) {
    if (isLibre(p) && p.sk) {
      const g = geom(p);
      g.segs.forEach((s) => {
        r.push([c.nom, p.nom, p.niveau, 'Mur ' + s.k + (s.arc ? ' arrondi, corde' : '') + (s.calc ? ' (calculé)' : s.est ? ' (non mesuré, estimé)' : ''), s.k, '', '', '', '', fmt(+g.info.len[s.i].toFixed(3))]);
        if (s.arc) r.push([c.nom, p.nom, p.niveau, `Mur ${s.k} flèche (bombé vers l'${s.arc.f > 0 ? 'extérieur' : 'intérieur'})${s.arc.est ? ' non mesurée' : ''}`, s.k, '', '', '', '', s.arc.est ? '' : fmt(Math.abs(s.arc.f))]);
      });
    } else {
      r.push([c.nom, p.nom, p.niveau, 'Longueur', 'A/C', '', '', '', '', fmt(p.L)]);
      r.push([c.nom, p.nom, p.niveau, 'Largeur', 'B/D', '', '', '', '', fmt(p.l)]);
    }
    r.push([c.nom, p.nom, p.niveau, 'Hauteur sous plafond', '', '', '', '', '', fmt(p.h)]);
    p.ouv.forEach((o, i) => r.push([c.nom, p.nom, p.niveau, label(p, o, i) + ' ' + TYPES[o.type], o.mur, fmt(o.dist), fmt(o.larg), fmt(o.haut), fmt(o.all), '']));
    p.eq.forEach((e) => r.push([c.nom, p.nom, p.niveau, eqLabel(p, e) + ' ' + EQ[e.t][0] + (e.note ? ' (' + e.note + ')' : ''), e.mur ?? 'milieu', e.mur != null ? (e.dm != null ? fmt(e.dm) : '≈ ' + fmt(e.d)) : '', '', fmt(e.h), '', '']));
    p.mes.forEach((m) => r.push([c.nom, p.nom, p.niveau, m.lib || 'Mesure', '', '', '', '', '', fmt(m.val)]));
  }
  return '﻿' + r.map((l) => l.map((v) => /[;"\n]/.test(v ?? '') ? '"' + String(v).replace(/"/g, '""') + '"' : (v ?? '')).join(';')).join('\r\n');
}

const fname = (c, ext) => (c.nom || 'chantier').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').slice(0, 50) + '_' + (c.date || today()) + '.' + ext;
async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  dialog(`<h2>${esc(name)}</h2><p class="hint">Enregistre le fichier sur la tablette, ou envoie-le directement (mail, WhatsApp, Drive…).</p>
    <div class="row"><button class="btn p" data-d="dl">Enregistrer</button>${navigator.canShare && navigator.canShare({ files: [file] }) ? '<button class="btn b" data-d="sh">Envoyer</button>' : ''}<button class="btn" data-d="x">Fermer</button></div>`, (b) => {
    b.onclick = async (ev) => {
      const d = ev.target.closest('[data-d]')?.dataset.d;
      if (d === 'dl') { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); closeDialog(); }
      else if (d === 'sh') { try { await navigator.share({ files: [file], title: name }); closeDialog(); } catch (e) { if (e.name !== 'AbortError') toast('Envoi impossible : ' + e.message); } }
      else if (d === 'x') closeDialog();
    };
  });
}

// paths : chemins des fichiers dans le dossier pour le bureau ; sans paths, les images sont chargées depuis l'appli
function reportHtml(c, paths) {
  const parts = [`<h1>${c.num ? esc(c.num) + ' · ' : ''}${esc(c.nom)}</h1><p>${esc(c.adresse)}${c.client ? ' · Client : ' + esc(c.client) : ''}${c.tel ? ' · ' + esc(c.tel) : ''}<br>Visite du ${esc(c.date ? dateFr(c.date + 'T12:00') : dateFr(Date.now()))}${c.travaux ? ' · ' + esc(c.travaux) : ''}</p>`];
  if (c.notes) parts.push(`<p><b>Notes :</b> ${esc(c.notes).replace(/\n/g, '<br>')}</p>`);
  const ckTodo = CK_CHANTIER.filter((_, i) => !(c.checks || {})[i]);
  if (ckTodo.length) parts.push(`<p class="todo">Points du chantier non vérifiés : ${ckTodo.map(esc).join(' ; ')}</p>`);
  const tot = c.pieces.reduce((s, p) => s + (aire(p) || 0), 0);
  parts.push(`<table><tr><th>Pièce</th><th>Niveau</th><th>Longueur</th><th>Largeur</th><th>HSP</th><th>Surface</th></tr>${c.pieces.map((p) => `<tr><td>${esc(p.nom)}</td><td>${esc(p.niveau)}</td>${isLibre(p) ? `<td colspan="2">Forme libre${p.sk ? ', ' + p.sk.pts.length + ' murs' : ''}</td>` : `<td class="r">${fmt(p.L)}</td><td class="r">${fmt(p.l)}</td>`}<td class="r">${fmt(p.h)}</td><td class="r">${aire(p) != null ? fmt2(aire(p)) + ' m²' : ''}</td></tr>`).join('')}<tr><th colspan="5">Total</th><th class="r">${fmt2(tot)} m²</th></tr></table>`);
  const fg = c.feuilles.filter((f) => !f.p || !c.pieces.some((p) => p.id === f.p));
  if (fg.length) parts.push(`<h2>Dessins</h2>${fg.map((f) => `<p><b>${esc(f.nom)}</b></p>${feuilleSvg(f, 'fe')}`).join('')}`);
  parts.push(`<h2>Métré</h2>${metreTable(c)}<p style="font-size:12px">Murs nets = périmètre × hauteur sous plafond − portes et fenêtres. Plinthes = périmètre − largeur des portes et passages. À vérifier avant un devis.</p>`);
  for (const p of c.pieces) {
    const todo = CK_PIECE.filter((_, i) => !(p.checks || {})[i]);
    const ph = c.medias.filter((m) => m.p === p.id && m.k === 'image').sort((a, b) => a.t - b.t);
    const others = c.medias.filter((m) => m.p === p.id && m.k !== 'image').sort((a, b) => a.t - b.t);
    const img = (m) => paths ? (paths[m.id] ? `<a href="${esc(paths[m.id])}"><img src="${esc(paths[m.id])}" alt="Photo ${hhmm(m.t)}" loading="lazy"></a>` : '') : `<img data-src="${m.id}" alt="">`;
    parts.push(`<div class="pc"><h2>${esc(p.nom)} · ${esc(p.niveau)}</h2><p>${surf(p).replace(/<\/?(b|span)(\s[^>]*)?>/g, '')}</p>${sketch(p)}
      ${p.ouv.length ? `<table><tr><th>Repère</th><th>Type</th><th>Mur</th><th>Depuis coin gauche</th><th>Largeur</th><th>Hauteur</th><th>Allège</th></tr>${p.ouv.map((o, i) => `<tr><td>${label(p, o, i)}</td><td>${TYPES[o.type]}</td><td>${esc(o.mur)}</td><td class="r">${fmt(o.dist)}</td><td class="r">${fmt(o.larg)}</td><td class="r">${fmt(o.haut)}</td><td class="r">${fmt(o.all)}</td></tr>`).join('')}</table>` : ''}
      ${p.eq.length ? `<table><tr><th>Repère</th><th>Équipement</th><th>Mur</th><th>Depuis coin gauche</th><th>Hauteur</th><th>Note</th></tr>${p.eq.map((e) => `<tr><td>${esc(eqLabel(p, e))}</td><td>${esc(EQ[e.t][0])}</td><td>${e.mur != null ? esc(e.mur) : 'milieu de la pièce'}</td><td class="r">${e.mur == null ? '' : e.dm != null ? fmt(e.dm) : '≈ ' + fmt(e.d)}</td><td class="r">${fmt(e.h)}</td><td>${esc(e.note)}</td></tr>`).join('')}</table><p style="font-size:12px">${eqCount(p)}</p>` : ''}
      ${p.mes.length ? `<table><tr><th>Mesure</th><th>Valeur (m)</th></tr>${p.mes.map((m) => `<tr><td>${esc(m.lib)}</td><td class="r">${fmt(m.val)}</td></tr>`).join('')}</table>` : ''}
      ${p.notes.length ? '<p><b>Notes :</b></p><ul>' + p.notes.slice().sort((x, y) => x.t - y.t).map((n) => `<li>${esc(n.txt)}</li>`).join('') + '</ul>' : ''}
      ${todo.length ? `<p class="todo">Non vérifié : ${todo.map(esc).join(' ; ')}</p>` : ''}
      ${c.feuilles.filter((f) => f.p === p.id).map((f) => `<p><b>${esc(f.nom)}</b></p>${feuilleSvg(f, 'fe')}`).join('')}
      ${ph.length ? `<div class="ph">${ph.map(img).join('')}</div>` : ''}
      ${others.length ? (paths ? `<p>${others.map((m) => paths[m.id] ? `<a href="${esc(paths[m.id])}">${m.k === 'video' ? 'Vidéo' : 'Note vocale'} de ${hhmm(m.t)}</a>` : '').filter(Boolean).join(' · ')}</p>` : `<p>+ ${others.length} vidéo(s) / note(s) vocale(s) dans l'appli.</p>`) : ''}</div>`);
  }
  return parts.join('');
}
async function report(c) {
  const box = $('#print');
  box.innerHTML = reportHtml(c);
  await Promise.allSettled($$('img[data-src]', box).map(async (im) => { im.src = await mediaUrl(im.dataset.src) || ''; await im.decode(); }));
  window.print();
}

// ---------- Métré (base d'un devis) ----------
// Murs nets = périmètre × hauteur − portes et fenêtres. Plinthes = périmètre − largeur des portes et passages.
const BAIES = ['P', 'F', 'PF', 'B'], PASSAGES = ['P', 'PF', 'B'];
function metre(p) {
  const g = geom(p); if (g.est || (isLibre(p) && !p.sk)) return null;
  let ouv = 0, pass = 0;
  const nb = {};
  for (const o of p.ouv) {
    nb[o.type] = (nb[o.type] || 0) + 1;
    if (BAIES.includes(o.type) && o.larg && o.haut) ouv += o.larg * o.haut;
    if (PASSAGES.includes(o.type) && o.larg) pass += o.larg;
  }
  const mb = p.h ? g.perim * p.h : null;
  return { sol: g.area, plafond: g.area, perim: g.perim, mursB: mb, ouv, mursN: mb == null ? null : Math.max(0, mb - ouv), plinthes: Math.max(0, g.perim - pass), portes: nb.P || 0, fenetres: (nb.F || 0) + (nb.PF || 0), radiateurs: nb.R || 0 };
}
const METRE_COLS = [['sol', 'Sol (m²)'], ['plafond', 'Plafond (m²)'], ['mursN', 'Murs nets (m²)'], ['plinthes', 'Plinthes (ml)'], ['portes', 'Portes'], ['fenetres', 'Fenêtres'], ['radiateurs', 'Radiateurs']];
const mfmt = (k, v) => (v == null ? '' : ['portes', 'fenetres', 'radiateurs'].includes(k) ? String(v) : fmt2(v));
function metreRows(c) {
  const rows = c.pieces.map((p) => ({ p, m: metre(p) })), tot = {};
  for (const [k] of METRE_COLS) tot[k] = rows.reduce((s, r) => s + (r.m?.[k] || 0), 0);
  return { rows, tot };
}
function metreTable(c) {
  const { rows, tot } = metreRows(c);
  return `<table class="mt"><thead><tr><th>Pièce</th>${METRE_COLS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${rows.map(({ p, m }) =>
    `<tr><td>${esc(p.nom)}</td>${m ? METRE_COLS.map(([k]) => `<td class="r">${mfmt(k, m[k]) || (k === 'mursN' ? 'HSP ?' : '')}</td>`).join('') : `<td colspan="${METRE_COLS.length}">Dimensions à prendre</td>`}</tr>`).join('')}
    <tr class="tot"><th>Total</th>${METRE_COLS.map(([k]) => `<th class="r">${mfmt(k, tot[k])}</th>`).join('')}</tr></tbody></table>`;
}
function metreCsv(c) {
  const { rows, tot } = metreRows(c);
  const r = [['Pièce', 'Niveau', ...METRE_COLS.map(([, l]) => l), 'Périmètre (ml)', 'Hauteur (m)', 'Murs bruts (m²)', 'Portes et fenêtres (m²)']];
  for (const { p, m } of rows) r.push([p.nom, p.niveau, ...(m ? METRE_COLS.map(([k]) => mfmt(k, m[k])) : METRE_COLS.map(() => '')), m ? fmt2(m.perim) : '', fmt(p.h), m?.mursB != null ? fmt2(m.mursB) : '', m ? fmt2(m.ouv) : '']);
  r.push(['Total', '', ...METRE_COLS.map(([k]) => mfmt(k, tot[k]))]);
  return toCsv(r);
}
const toCsv = (r) => '\ufeff' + r.map((l) => l.map((v) => /[;"\n]/.test(v ?? '') ? '"' + String(v).replace(/"/g, '""') + '"' : (v ?? '')).join(';')).join('\r\n');

// ---------- Fichier ZIP (sans compression : photos et vidéos le sont déjà) ----------
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
async function crc32(blob) {
  let c = 0xffffffff;
  for (let o = 0; o < blob.size; o += 8 << 20) {
    const u = new Uint8Array(await blob.slice(o, o + (8 << 20)).arrayBuffer());
    for (let i = 0; i < u.length; i++) c = CRC_T[(c ^ u[i]) & 255] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
async function zip(files, onProg) {
  const enc = new TextEncoder(), parts = [], central = [], d = new Date();
  const dt = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dd = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let off = 0;
  for (const [i, f] of files.entries()) {
    const blob = f.data instanceof Blob ? f.data : new Blob([f.data]), name = enc.encode(f.name), crc = await crc32(blob), size = blob.size;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true);
    h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true); h.setUint16(26, name.length, true);
    const ce = new DataView(new ArrayBuffer(46));
    ce.setUint32(0, 0x02014b50, true); ce.setUint16(4, 20, true); ce.setUint16(6, 20, true); ce.setUint16(8, 0x0800, true); ce.setUint16(12, dt, true); ce.setUint16(14, dd, true);
    ce.setUint32(16, crc, true); ce.setUint32(20, size, true); ce.setUint32(24, size, true); ce.setUint16(28, name.length, true); ce.setUint32(42, off, true);
    if (f.name.endsWith('/')) ce.setUint32(38, 0x10, true); // dossier (vide)
    parts.push(h.buffer, name, blob); central.push(ce.buffer, name);
    off += 30 + name.length + size;
    onProg?.(i + 1, files.length);
  }
  const cs = central.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}

// ---------- Dossier pour le bureau ----------
const RCSS = `:root{--card:#fff;--ink:#15191c;--plan:#1d4fc4;--plan-soft:#e3eafb;--acc:#f2651b;--mute:#5d666d}
body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#15191c;max-width:980px;margin:0 auto;padding:24px}
h1{font-size:28px;margin:0 0 4px}h2{font-size:20px;margin:30px 0 8px;padding-bottom:4px;border-bottom:3px solid #f2651b}
table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid #c8ced2;padding:4px 8px;text-align:left;font-size:14px}td.r,th.r{text-align:right;font-variant-numeric:tabular-nums}
.todo{color:#b3261e;font-weight:700}.ph{display:flex;flex-wrap:wrap;gap:6px}.ph img{width:220px;height:165px;object-fit:cover;border-radius:6px}
.sk{max-width:560px;width:100%;height:auto;background:#e3eafb;border-radius:10px;display:block;margin:8px 0}
.sk .w{stroke:#15191c;stroke-width:6;stroke-linecap:square;fill:none}.sk .o{stroke:#1d4fc4;stroke-width:4;fill:none}.sk .od{stroke:#1d4fc4;stroke-width:1.5;fill:none;stroke-dasharray:4 3}
.sk text{font:700 13px system-ui,sans-serif;fill:#15191c;paint-order:stroke;stroke:#e3eafb;stroke-width:4px;stroke-linejoin:round}.sk .ct{font-size:15px;stroke:#fff}
.fe{width:100%;max-width:760px;display:block;border:1px solid #c8ced2;border-radius:8px;margin:6px 0}.sk .wl{fill:#fff;font-size:12px;stroke:none}.sk .eqt{fill:#fff;font-size:10px;stroke:none}.sk .wlb{fill:#f2651b}.sk .ot{fill:#1d4fc4;font-size:11px}.sk .dm.cl{fill:#1d4fc4}.sk .dm.es{fill:#5d666d;font-style:italic}
.pc{break-inside:avoid-page}a{color:#1d4fc4}@media print{body{padding:0}}`;
const slug = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'piece';
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav' };
const extOf = (m, b) => (/\.(\w{2,4})$/.exec(m.nom || '')?.[1] || EXT[(b.type || '').split(';')[0]] || 'bin').toLowerCase();

// Classement du bureau Lefort : un chantier = un n° = un dossier « N°_CLIENT_Commune » avec toujours les mêmes sous-dossiers
// (mêmes noms que scripts/build_bureau.py). L'appli remplit 01_Releve_Etat_des_lieux ; les autres sont créés vides.
const SOUS_DOSSIERS = [
  ['01_Releve_Etat_des_lieux', 'Relevé (rapport, plan, métré, cotes), photos avant travaux'],
  ['02_Plans_Permis_Etudes', 'Plans, permis, études'], ['03_Devis', 'Devis V1, V2… et devis signé'],
  ['04_Commandes_Fournisseurs', 'Commandes, livraisons, locations'], ['05_Sous-traitants', 'Contrats, factures, attestations'],
  ['06_Suivi_Chantier', 'Planning, photos pendant, comptes rendus, avenants'], ['07_Factures_Paiements', 'Acomptes, situations, facture finale'],
  ['08_Reception_Garanties', 'PV de réception, photos après, fiches techniques'], ['09_Client_Admin_Aides', 'Échanges client, TVA réduite, aides'],
];
function nextNum() {
  const y = String(new Date().getFullYear()), re = new RegExp('^' + y + '-(\\d+)');
  const n = Math.max(0, ...S.chantiers.map((c) => +(re.exec(c.num || '') || [])[1] || 0));
  return y + '-' + String(n + 1).padStart(3, '0');
}
const dossierNom = (c) => Cloud.dossierNom(c);
function ficheHtml(c) {
  const { tot } = metreRows(c), R = '01_Releve_Etat_des_lieux/';
  const info = [['N° de chantier', c.num || 'à demander au bureau'], ['Client', c.client], ['Téléphone', c.tel], ['Adresse', c.adresse], ['Commune', c.commune],
    ['Travaux', c.travaux], ['Visite', c.date ? dateFr(c.date + 'T12:00') : ''], ['Pièces relevées', String(c.pieces.length)],
    ['Surface au sol', fmt2(tot.sol || 0) + ' m²'], ['Murs nets', fmt2(tot.mursN || 0) + ' m²']].filter(([, v]) => v);
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(dossierNom(c))}</title><style>${RCSS}.box{background:#fff4cc;border-radius:10px;padding:10px 14px}</style></head><body>
<h1>${esc(c.nom)}</h1><p>${esc(dossierNom(c))}</p>
<table>${info.map(([k, v]) => `<tr><th style="width:200px">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
${c.notes ? `<p><b>Notes :</b> ${esc(c.notes).replace(/\n/g, '<br>')}</p>` : ''}
<h2>Relevé</h2><ul><li><a href="${R}rapport.html">Rapport complet (croquis, cotes, photos, métré)</a></li><li><a href="${R}metre.csv">Métré (Excel)</a> · <a href="${R}cotes.csv">Cotes (Excel)</a> · <a href="${R}plan_mm.dxf">Plan DXF</a></li><li><a href="${R}medias/">Photos et vidéos par pièce</a></li></ul>
<h2>Dossiers du chantier</h2><ul>${SOUS_DOSSIERS.map(([d, t]) => `<li><a href="${d}/">${d.replace(/_/g, ' ')}</a> : ${esc(t)}</li>`).join('')}</ul>
<p class="box">Registre du bureau : ligne <b>${esc(c.num || '?')}</b>, statut « 2-Visite faite », visite le ${esc(c.date || today())}.</p></body></html>`;
}

async function dossierFiles(c) {
  const base = dossierNom(c), R = `${base}/${SOUS_DOSSIERS[0][0]}`, files = [], paths = {};
  const dirs = c.pieces.map((p, i) => [p.id, pad(i + 1) + '_' + slug(p.nom)]).concat([[null, '00_Non_classes']]);
  for (const [pid, dir] of dirs) {
    let n = 0;
    for (const m of c.medias.filter((x) => (x.p || null) === pid).sort((a, b) => a.t - b.t)) {
      const b = await DB.mget(m.id); if (!b) continue;
      const nm = `${dir.slice(3)}_${pad(++n)}_${hhmm(m.t).replace(':', 'h')}.${extOf(m, b)}`;
      paths[m.id] = `medias/${dir}/${nm}`;
      files.push({ name: `${R}/medias/${dir}/${nm}`, data: b, mid: m.id });
    }
  }
  const tr = c.medias.filter((m) => m.tr?.text).sort((a, b) => a.t - b.t)
    .map((m) => `${paths[m.id] || m.nom} (${c.pieces.find((p) => p.id === m.p)?.nom || 'non classé'}, ${hhmm(m.t)})\r\n${m.tr.text}\r\n`);
  files.unshift(
    { name: `${base}/00_FICHE_CHANTIER.html`, data: ficheHtml(c) },
    ...SOUS_DOSSIERS.slice(1).map(([d]) => ({ name: `${base}/${d}/`, data: '' })),
    { name: `${R}/LISEZ-MOI.txt`, data: [
      `Relevé de chantier : ${c.nom}`, c.num ? `N° de chantier : ${c.num}` : null, c.adresse ? `Adresse : ${c.adresse}` : null, c.client ? `Client : ${c.client}${c.tel ? ' (' + c.tel + ')' : ''}` : null, `Visite du ${c.date || today()}`, '',
      '../00_FICHE_CHANTIER.html  La fiche du chantier, avec les liens vers tous ses dossiers.',
      'rapport.html            Le relevé complet (croquis, cotes, notes, photos, métré). S\'ouvre dans un navigateur ; Ctrl+P pour un PDF.',
      'plan_mm.dxf             Les pièces dessinées et cotées, en millimètres (AutoCAD, ArchiCAD, Revit, SketchUp, DraftSight, LibreCAD…).',
      'metre.csv               Surfaces de sol, plafond, murs nets, plinthes, nombre d\'ouvertures (Excel).',
      'cotes.csv               Toutes les cotes prises sur place (Excel).',
      tr.length ? 'transcriptions.txt      Ce qui a été dit dans les vidéos et les notes vocales.' : null,
      c.feuilles.length ? 'dessins/                Les feuilles dessinées à main levée (s\'ouvrent dans un navigateur ou Inkscape, s\'importent dans la plupart des logiciels de plan).' : null,
      'medias/                 Photos, vidéos et vocaux, un dossier par pièce, dans l\'ordre de la visite.',
      'donnees_chantier.json   Les données brutes du relevé (sans les fichiers).',
    ].filter((x) => x != null).join('\r\n') + '\r\n' },
    { name: `${R}/rapport.html`, data: `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.nom)} – relevé</title><style>${RCSS}</style></head><body>${reportHtml(c, paths)}</body></html>` },
    { name: `${R}/plan_mm.dxf`, data: dxf(c, 'mm') },
    { name: `${R}/metre.csv`, data: metreCsv(c) },
    { name: `${R}/cotes.csv`, data: csv(c) },
    ...(tr.length ? [{ name: `${R}/transcriptions.txt`, data: '﻿' + tr.join('\r\n') }] : []),
    ...c.feuilles.map((f, i) => ({ name: `${R}/dessins/${pad(i + 1)}_${slug(f.nom)}.svg`, data: feuilleSvg(f, '', true) })),
    { name: `${R}/donnees_chantier.json`, data: JSON.stringify({ app: 'releve-chantier', v: 1, chantier: c }, null, 1) },
  );
  return files;
}
async function dossier(c) {
  return zip(await dossierFiles(c), (i, n) => job(`Préparation du dossier : ${i} fichier${i > 1 ? 's' : ''} sur ${n}`));
}

// ---------- Synchronisation Dropbox (commun/cloud.js) ----------
const MEDIA_DIR = () => `${Cloud.cfg().root}/${Cloud.APPDIR}/releve/medias`;
// Deux versions d'un chantier : la plus récente gagne, mais les pièces, photos et vidéos ajoutées
// sur l'autre appareil sont gardées (sauf celles supprimées exprès)
function mergeChantier(n, o) {
  const union = (k, dk) => {
    const del = new Set([...(n[dk] || []), ...(o[dk] || [])]), have = new Set((n[k] || []).map((x) => x.id));
    const plus = (o[k] || []).filter((x) => !have.has(x.id) && !del.has(x.id));
    const gone = (n[k] || []).filter((x) => del.has(x.id));
    return { list: [...(n[k] || []), ...plus].filter((x) => !del.has(x.id)), del: [...del], changed: plus.length > 0 || gone.length > 0 || del.size > (n[dk] || []).length };
  };
  const P = union('pieces', 'delPieces'), Me = union('medias', 'delMedias');
  if (!P.changed && !Me.changed) return n;
  const ids = new Set(P.list.map((p) => p.id));
  return { ...n, pieces: P.list, delPieces: P.del, medias: Me.list.map((m) => (m.p && !ids.has(m.p) ? { ...m, p: null } : m)), delMedias: Me.del, maj: Date.now() };
}
async function syncRun(say) {
  say('Chantiers…');
  const changed = await Cloud.syncRecords('releve', {
    records: () => [...S.chantiers, ...(S.tomb || [])],
    apply: (r, old) => {
      if (r.del) {
        const c = S.chantiers.find((x) => x.id === r.id);
        if (c) for (const m of c.medias) DB.mdel(m.id).catch(() => {});
        S.chantiers = S.chantiers.filter((x) => x.id !== r.id);
        if (!(S.tomb ||= []).some((t) => t.id === r.id)) S.tomb.push(r);
        return;
      }
      const i = S.chantiers.findIndex((x) => x.id === r.id);
      if (i >= 0) S.chantiers[i] = norm(r); else S.chantiers.push(norm(r));
    },
    merge: mergeChantier,
  });
  if (changed) { await DB.set('state', S); refresh(); }
  // Photos, vidéos, vocaux : chacun une fois dans Dropbox (nommé par son identifiant)
  const dir = MEDIA_DIR(), remote = new Map((await Cloud.list(dir)).filter((e) => e['.tag'] === 'file').map((e) => [e.name, e]));
  for (const id of S.delMedias || []) if (remote.has(id)) await Cloud.del(dir + '/' + id);
  if ((S.delMedias || []).length) { S.delMedias = []; await DB.set('state', S); }
  const keys = new Set(await DB.mkeys()), all = S.chantiers.flatMap((c) => c.medias);
  const up = all.filter((m) => keys.has(m.id) && !remote.has(m.id));
  for (const [i, m] of up.entries()) {
    say(`Envoi des photos et vidéos : ${i + 1} sur ${up.length}`);
    const b = await DB.mget(m.id); if (b) await Cloud.upload(dir + '/' + m.id, b);
  }
  const vids = Cloud.cfg().videos, down = all.filter((m) => !keys.has(m.id) && remote.has(m.id) && (vids || m.k !== 'video'));
  for (const [i, m] of down.entries()) {
    say(`Réception des photos et vidéos : ${i + 1} sur ${down.length}`);
    const b = await Cloud.download(dir + '/' + m.id); if (b) await DB.mput(m.id, b);
  }
  if (down.length) refresh();
}
// Redessine sans gêner une saisie en cours (on attend que la case soit quittée)
let pendingRender = false;
function refresh() {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || !$('#ov').hidden || $('#sheet')) { pendingRender = true; return; }
  route();
}
document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') && $('#ov').hidden) { pendingRender = false; route(); } }, 200));
const openCloud = () => Cloud.panel({ dialog, closeDialog, toast });

// « Envoyer au bureau » directement dans Dropbox : LEFORT/01_CHANTIERS/<année>/<N°_CLIENT_Commune>/
async function envoiCloud(c) {
  job('Synchronisation…'); await Cloud.sync();
  if (Cloud.ui.state !== 'idle') throw new Error(Cloud.ui.msg || 'pas de connexion');
  const files = await dossierFiles(c), year = Cloud.dossierChemin(c).split('/').slice(0, -1).join('/');
  const exist = new Map((await Cloud.list(Cloud.dossierChemin(c), true)).filter((e) => e['.tag'] === 'file').map((e) => [e.path_lower, e.size]));
  for (const [i, f] of files.entries()) {
    job(`Envoi au bureau : ${i + 1} sur ${files.length}`);
    const path = `${year}/${f.name}`;
    if (f.name.endsWith('/')) { await Cloud.mkdir(path.slice(0, -1)); continue; }
    if (f.mid) {
      if (exist.get(path.toLowerCase()) === f.data.size) continue;
      if (exist.has(path.toLowerCase())) await Cloud.del(path);
      if (await Cloud.copy(`${MEDIA_DIR()}/${f.mid}`, path)) continue; // copie dans Dropbox : rien à renvoyer depuis l'appareil
    }
    await Cloud.upload(path, f.data instanceof Blob ? f.data : new Blob([f.data]));
  }
  c.envoi = Date.now(); touch();
}

async function backup(c) {
  const toData = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
  const media = {};
  for (const m of c.medias) { const b = await DB.mget(m.id); if (b) media[m.id] = await toData(b); }
  return new Blob([JSON.stringify({ app: 'releve-chantier', v: 1, chantier: c, media })], { type: 'application/json' });
}
async function restore(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'releve-chantier' || !d.chantier) throw new Error('ce fichier n\'est pas une sauvegarde de l\'appli');
    const c = d.chantier;
    if (S.chantiers.some((x) => x.id === c.id)) { // déjà là : on importe une copie, avec de nouveaux identifiants de médias
      c.id = uid(); c.nom += ' (copie)';
      const map = {};
      for (const m of c.medias) { map[m.id] = uid(); m.id = map[m.id]; }
      d.media = Object.fromEntries(Object.entries(d.media).map(([k, v]) => [map[k] || k, v]));
    }
    for (const [id, url] of Object.entries(d.media || {})) await DB.mput(id, await (await fetch(url)).blob());
    S.chantiers.push(norm(c)); save();
    toast('Chantier « ' + c.nom + ' » importé');
    go(c.id);
  } catch (e) { toast('Import impossible : ' + e.message, 5000); }
}

// ---------- Médias ----------
let filesTarget = null;
function autoPiece(c, t) {
  const ps = c.pieces.filter((p) => p.debut && p.debut <= t && t - p.debut < 10 * 3600e3).sort((a, b) => b.debut - a.debut);
  return ps[0]?.id || null;
}
async function addFiles(files, target) {
  const c = ch(); if (!c) return;
  const count = {};
  for (const f of files) {
    const k = f.type.startsWith('image') ? 'image' : f.type.startsWith('video') ? 'video' : f.type.startsWith('audio') ? 'audio' : null;
    if (!k) continue;
    const id = uid(), t = f.lastModified || Date.now();
    const p = target === 'auto' ? autoPiece(c, t) : target;
    try { await DB.mput(id, f); } catch (e) { toast('Fichier trop lourd ou stockage plein : ' + f.name, 5000); continue; }
    c.medias.push({ id, k, t, p, nom: f.name });
    const nm = c.pieces.find((x) => x.id === p)?.nom || 'Non classés';
    count[nm] = (count[nm] || 0) + 1;
  }
  touch(); render();
  const s = Object.entries(count).map(([k, v]) => `${k} (${v})`).join(', ');
  if (s) toast('Rangé : ' + s, 4500);
}
['fPhoto', 'fVideo', 'fFiles'].forEach((id) => $('#' + id).addEventListener('change', async (e) => {
  const fs = [...e.target.files]; e.target.value = '';
  if (fs.length) await addFiles(fs, id === 'fFiles' ? filesTarget : cur.p);
}));
$('#fBackup').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); });

async function openMedia(id) {
  const c = ch(), m = c.medias.find((x) => x.id === id); if (!m) return;
  const u = await mediaUrl(id);
  const el = m.k === 'image' ? `<img src="${u}" alt="">` : m.k === 'video' ? `<video src="${u}" controls playsinline></video>` : `<audio src="${u}" controls></audio>`;
  dialog(`${el}<p class="hint">${m.k === 'image' ? 'Photo' : m.k === 'video' ? 'Vidéo' : 'Note vocale'} du ${dateFr(m.t)} à ${hhmm(m.t)}${m.nom ? ' · ' + esc(m.nom) : ''}</p>
    ${m.k === 'image' ? '' : m.tr ? `<div class="note"><small>Transcription</small><p>${esc(m.tr.text || '(rien entendu)')}</p></div>` : '<div class="row" style="margin-bottom:12px"><button class="btn b" data-d="tr">Transcrire la parole</button></div>'}
    <label class="f">Ranger dans<select id="mvP"><option value="">Non classé</option>${c.pieces.map((p) => `<option value="${p.id}"${m.p === p.id ? ' selected' : ''}>${esc(p.nom)}</option>`).join('')}</select></label>
    <div class="row" style="margin-top:12px"><button class="btn" data-d="x">Fermer</button><button class="btn del" data-d="del">Supprimer</button></div>`, (b) => {
    $('#mvP', b).onchange = (e) => { m.p = e.target.value || null; touch(); render(); toast('Rangé'); };
    b.onclick = async (ev) => {
      const d = ev.target.closest('[data-d]')?.dataset.d;
      if (d === 'x') closeDialog();
      if (d === 'tr') { closeDialog(); if (await transcribe([id])) openMedia(id); }
      if (d === 'del' && await ask('Supprimer ce fichier ?', 'Supprimer')) {
        c.medias = c.medias.filter((x) => x.id !== id); await DB.mdel(id);
        (c.delMedias ||= []).push(id); (S.delMedias ||= []).push(id);
        if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
        touch(); render();
      }
    };
  });
}

// Note vocale (micro de la tablette)
let rec = null;
async function toggleRec() {
  if (rec) return stopRec();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const r = new MediaRecorder(stream), chunks = [], pid = cur.p, cid = cur.c, t0 = Date.now();
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' }), id = uid(), c = S.chantiers.find((x) => x.id === cid);
      if (!c || !blob.size) return;
      await DB.mput(id, blob);
      c.medias.push({ id, k: 'audio', t: t0, p: pid, nom: 'Note vocale' });
      touch(); if (cur.p === pid) render();
      toast('Note vocale enregistrée');
    };
    r.start(); rec = r;
    const b = $('#recBtn'); if (b) { b.textContent = '■ Arrêter'; b.classList.add('rec'); }
  } catch (e) { toast('Micro indisponible : ' + e.message, 5000); }
}
function stopRec() { if (rec) { rec.state !== 'inactive' && rec.stop(); rec = null; } }

// Dictée : la voix devient du texte dans la note
let dict = null;
function toggleDict() {
  if (dict) return stopDict();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ta = $('#noteTxt'), base = ta.value ? ta.value.trimEnd() + ' ' : '';
  const r = new SR(); r.lang = 'fr-FR'; r.continuous = true; r.interimResults = true;
  r.onresult = (e) => { ta.value = base + [...e.results].map((x) => x[0].transcript).join(' '); };
  r.onend = () => { if (dict === r) stopDict(); };
  r.onerror = (e) => { if (e.error !== 'no-speech') toast('Dictée : ' + e.error); };
  r.start(); dict = r;
  const b = $('#dictBtn'); b.textContent = '■ Arrêter la dictée'; b.classList.add('rec');
}
function stopDict() {
  if (!dict) return;
  const r = dict; dict = null; try { r.stop(); } catch (e) { /* déjà arrêtée */ }
  const b = $('#dictBtn'); if (b) { b.textContent = 'Dicter'; b.classList.remove('rec'); }
}

// ---------- Transcription de la parole (Whisper, dans le navigateur) ----------
const MODELE = 'onnx-community/whisper-base';
const MODELES = { 'onnx-community/whisper-base': 'Transcription rapide (modèle de 210 Mo)', 'onnx-community/whisper-small': 'Transcription précise (modèle plus lourd, plus lente)' };
const aTranscrire = (list) => list.filter((m) => m.k !== 'image' && !m.tr);
let worker = null, busy = false;

function job(msg) { const j = $('#job'); j.hidden = msg == null; if (msg != null) j.textContent = msg; }

// Son de la vidéo ou du vocal → 16 kHz mono, le format attendu par Whisper
async function pcm16k(blob) {
  const AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
  let dec;
  try { dec = await ac.decodeAudioData(await blob.arrayBuffer()); } finally { ac.close?.(); }
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(dec.duration * 16000)), 16000);
  const src = off.createBufferSource(); src.buffer = dec; src.connect(off.destination); src.start();
  return new Float32Array((await off.startRendering()).getChannelData(0));
}

function runWorker(audio, model, onMsg) {
  if (!worker) {
    worker = new Worker('transcribe-worker.js', { type: 'module' });
    worker.onerror = (e) => { worker.failed = e.message || 'module de transcription introuvable (internet nécessaire la première fois)'; };
  }
  const id = uid();
  return new Promise((res, rej) => {
    const h = ({ data }) => {
      if (data.id !== id) return;
      if (data.type === 'done' || data.type === 'error') {
        worker.removeEventListener('message', h); clearInterval(watch);
        return data.type === 'done' ? res(data) : rej(new Error(data.msg));
      }
      onMsg(data);
    };
    const watch = setInterval(() => { if (worker.failed) { clearInterval(watch); worker.removeEventListener('message', h); const m = worker.failed; worker = null; rej(new Error(m)); } }, 500);
    worker.addEventListener('message', h);
    worker.postMessage({ id, audio, model }, [audio.buffer]);
  });
}

const normTxt = (s) => (' ' + String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ') + ' ')
  .replace(/ (un|une|premiere?) /g, ' 1 ').replace(/ deux /g, ' 2 ').replace(/ trois /g, ' 3 ').replace(/ quatre /g, ' 4 ').replace(/ cinq /g, ' 5 ').trim();

// Petits mots admis avant le nom de la pièce : « maintenant la chambre 2 », « on passe à la cuisine »…
const LIANTS = 'bon|alors|donc|et|puis|ensuite|maintenant|ici|voila|on|je|suis|entre|rentre|passe|passons|va|vais|dans|a|au|la|le|les|l|d|de|du|piece|direction|c|est';
// Range le texte dans les pièces : un nom de pièce dit en début de phrase fait passer la suite dans cette pièce.
function dispatch(c, m) {
  const pats = c.pieces.map((p) => ({ p, re: new RegExp('^(?:(?:' + LIANTS + ') ){0,6}' + normTxt(p.nom).split(' ').map((w) => w + 's?').join(' ') + '(?: |$)') }))
    .sort((x, y) => y.p.nom.length - x.p.nom.length);
  for (const p of c.pieces) p.notes = p.notes.filter((n) => n.src !== m.id);
  let room = m.p, first = null;
  const parts = new Map();
  const chunks = m.tr.chunks?.length ? m.tr.chunks : [{ text: m.tr.text }];
  for (const k of chunks) {
    const hit = pats.find((x) => x.re.test(normTxt(k.text)));
    if (hit) { room = hit.p.id; first ??= room; }
    if (!parts.has(room)) parts.set(room, []);
    parts.get(room).push(String(k.text).trim());
  }
  if (!m.p && first) m.p = first;
  const lab = (m.k === 'video' ? 'Vidéo ' : 'Vocal ') + hhmm(m.t) + ' : ';
  for (const [pid, arr] of parts) {
    const txt = arr.join(' ').replace(/\s+/g, ' ').trim();
    if (!txt) continue;
    const p = c.pieces.find((x) => x.id === pid);
    if (p) p.notes.push({ id: uid(), t: m.t, txt: lab + txt, src: m.id });
    else c.notes = (c.notes ? c.notes + '\n' : '') + lab + txt;
  }
}

async function transcribe(ids) {
  if (busy) { toast('Une transcription est déjà en cours'); return false; }
  const c = ch(), model = S.model || MODELE, dl = {};
  let ok = 0; busy = true;
  try {
    for (const [i, id] of ids.entries()) {
      const m = c.medias.find((x) => x.id === id); if (!m) continue;
      const tag = ids.length > 1 ? ` (${i + 1} sur ${ids.length})` : '';
      job('Lecture du son' + tag + '…');
      let audio;
      try { audio = await pcm16k(await DB.mget(id)); } catch (e) { toast('Son illisible : ' + (m.nom || hhmm(m.t)), 4000); continue; }
      const r = await runWorker(audio, model, (d) => {
        if (d.type === 'dl') {
          dl[d.file] = [d.loaded || 0, d.total || 0];
          const v = Object.values(dl), a = v.reduce((s, x) => s + x[0], 0), t = v.reduce((s, x) => s + x[1], 0);
          job(`Téléchargement du modèle (une seule fois) : ${(a / 1e6).toFixed(0)} sur ${(t / 1e6).toFixed(0)} Mo`);
        } else if (d.type === 'run') job('Transcription' + tag + '… Garde l\'appli ouverte.');
      });
      m.tr = { text: (r.text || '').trim(), chunks: r.chunks, model };
      dispatch(c, m); ok++; touch();
    }
  } catch (e) { toast('Transcription impossible : ' + e.message, 7000); }
  finally { busy = false; job(null); render(); }
  if (ok) toast(ok > 1 ? ok + ' fichiers transcrits et rangés dans les notes' : 'Transcrit et rangé dans les notes', 4500);
  return ok > 0;
}

// ---------- Modifications ----------
function touch() { const c = ch(); if (c) c.maj = Date.now(); save(); }
function norm(c) {
  c.pieces ||= []; c.medias ||= []; c.feuilles ||= []; c.checks ||= {}; c.maj ||= Date.now();
  for (const k of ['nom', 'adresse', 'client', 'tel', 'date', 'travaux', 'notes', 'num', 'commune']) c[k] ??= '';
  for (const p of c.pieces) { p.ouv ||= []; p.mes ||= []; p.notes ||= []; p.checks ||= {}; p.niveau ||= 'RDC'; p.forme ||= 'rect'; p.murs ||= []; p.eq ||= []; p.arcs ||= {}; }
  return c;
}
function newPiece(c, nom) {
  let n = nom.trim() || 'Pièce';
  if (c.pieces.some((p) => p.nom === n)) { let i = 2; while (c.pieces.some((p) => p.nom === n + ' ' + i)) i++; n += ' ' + i; }
  const prev = c.pieces[c.pieces.length - 1];
  const p = { id: uid(), nom: n, niveau: prev?.niveau || 'RDC', forme: 'rect', murs: [], arcs: {}, sk: null, L: null, l: null, h: prev?.h ?? null, ouv: [], mes: [], notes: [], eq: [], checks: {}, debut: Date.now() };
  c.pieces.push(p); touch(); go(c.id, p.id);
}

const main = $('#main');
main.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, id = b.dataset.id, c = ch(), p = pc();
  switch (a) {
    case 'newC': {
      const nom = $('#nNom').value.trim();
      if (!nom) { $('#nNom').focus(); return toast('Donne un nom au chantier'); }
      const nc = norm({ id: uid(), nom, adresse: $('#nAdr').value.trim(), client: $('#nCli').value.trim(), commune: $('#nCom').value.trim(), num: $('#nNum').value.trim(), date: today() });
      S.chantiers.push(nc); save();
      try { navigator.storage?.persist?.(); } catch (er) { /* facultatif */ }
      return go(nc.id);
    }
    case 'openC': return go(id);
    case 'openP': return go(c.id, id);
    case 'import': return $('#fBackup').click();
    case 'addP': return newPiece(c, b.dataset.n || $('#pNom').value);
    case 'nextP': return go(c.id);
    case 'importAuto': filesTarget = 'auto'; return $('#fFiles').click();
    case 'files': filesTarget = p.id; return $('#fFiles').click();
    case 'photo': return $('#fPhoto').click();
    case 'video': return $('#fVideo').click();
    case 'rec': return toggleRec();
    case 'dict': return toggleDict();
    case 'media': return openMedia(id);
    case 'arc': {
      const i = b.dataset.i;
      if (p.arcs[i]) { if (p.arcs[i].f != null && !await ask(`Remettre le mur ${+i + 1} droit ? Sa flèche sera effacée.`, 'Mur droit')) return; delete p.arcs[i]; touch(); return render(); }
      p.arcs[i] = { f: null, ext: true }; touch(); render();
      return $(`[data-af="${i}"]`)?.focus();
    }
    case 'newF': {
      const f = { id: uid(), nom: 'Dessin ' + (c.feuilles.length + 1), p: p?.id || null, t: Date.now(), s: [] };
      c.feuilles.push(f); touch(); return openFeuille(c.id, f.id);
    }
    case 'openF': return openFeuille(c.id, id);
    case 'eqT': place = place === b.dataset.t ? null : b.dataset.t; return refreshEq(p);
    case 'eqE': return eqDialog(p, id);
    case 'fini': return finiVisite(c);
    case 'forme': {
      if (p.forme === b.dataset.f) return;
      p.forme = b.dataset.f; touch(); render(); return;
    }
    case 'edUndo': ed.pts.pop(); return edDraw();
    case 'edClear': ed.pts = []; return edDraw();
    case 'edClose': return ed.pts.length >= 3 ? edFinish(p, ed.pts) : toast('Place au moins 3 coins');
    case 'redraw':
      if (!p.murs.some((v) => v != null) || await ask('Redessiner le croquis ? Les cotes des murs seront effacées.', 'Redessiner')) { p.sk = null; p.murs = []; p.arcs = {}; touch(); render(); }
      return;
    case 'trAll': return transcribe(aTranscrire(c.medias).map((m) => m.id));
    case 'trP': return transcribe(aTranscrire(c.medias.filter((m) => m.p === p.id)).map((m) => m.id));
    case 'here': p.debut = Date.now(); touch(); render(); return toast('Heure d\'entrée : ' + hhmm(p.debut));
    case 'addO': {
      const o = { id: uid(), type: b.dataset.t, mur: p.ouv[p.ouv.length - 1]?.mur || wallKeys(p)[0] || 'A', dist: null, larg: null, haut: null, all: null };
      p.ouv.push(o); touch(); render();
      return $(`tr[data-o="${o.id}"] [data-of="dist"]`)?.focus();
    }
    case 'delO': p.ouv = p.ouv.filter((o) => o.id !== id); touch(); return render();
    case 'addM': return addMesure();
    case 'delM': p.mes = p.mes.filter((m) => m.id !== id); touch(); return render();
    case 'addN': {
      stopDict();
      const txt = $('#noteTxt').value.trim(); if (!txt) return;
      p.notes.push({ id: uid(), t: Date.now(), txt }); touch(); return render();
    }
    case 'delN': p.notes = p.notes.filter((n) => n.id !== id); touch(); return render();
    case 'delP':
      if (await ask(`Supprimer la pièce « ${p.nom} » ? Ses photos et vidéos passent dans « Non classés ».`, 'Supprimer')) {
        c.pieces = c.pieces.filter((x) => x.id !== p.id); (c.delPieces ||= []).push(p.id);
        c.medias.forEach((m) => { if (m.p === p.id) m.p = null; });
        c.feuilles.forEach((f) => { if (f.p === p.id) f.p = null; });
        touch(); go(c.id);
      }
      return;
    case 'delC':
      if (await ask(`Supprimer définitivement le chantier « ${c.nom} » et tous ses fichiers ?`, 'Supprimer')) {
        for (const m of c.medias) await DB.mdel(m.id).catch(() => {});
        (S.delMedias ||= []).push(...c.medias.map((m) => m.id));
        (S.tomb ||= []).push({ id: c.id, maj: Date.now(), del: true });
        S.chantiers = S.chantiers.filter((x) => x.id !== c.id); save(); go(null);
      }
      return;
    case 'dxf': { const u = $('#unit').value; return deliver(new Blob([dxf(c, u)], { type: 'application/dxf' }), fname(c, 'dxf').replace('.dxf', '_' + u + '.dxf')); }
    case 'csv': return deliver(new Blob([csv(c)], { type: 'text/csv' }), fname(c, 'csv'));
    case 'pdf': return report(c);
    case 'metreCsv': return deliver(new Blob([metreCsv(c)], { type: 'text/csv' }), fname(c, 'csv').replace('.csv', '_metre.csv'));
    case 'cloud': return openCloud();
    case 'envoi': {
      if (busy) return toast('Attends la fin de la transcription');
      try { await envoiCloud(c); job(null); toast('Dossier envoyé au bureau ✓ ' + dossierNom(c), 5000); render(); }
      catch (er) { job(null); toast('Envoi impossible : ' + er.message + '. Réessaie avec internet, ou utilise le fichier ZIP.', 7000); }
      return;
    }
    case 'dossier': {
      if (busy) return toast('Attends la fin de la transcription');
      let z;
      try { z = await dossier(c); } catch (er) { job(null); return toast('Dossier impossible : ' + er.message, 6000); }
      job(null);
      return deliver(z, dossierNom(c) + '.zip');
    }
    case 'devis': {
      const { rows, tot } = metreRows(c), pick = (m) => Object.fromEntries(METRE_COLS.map(([k]) => [k, m?.[k] ? Math.round(m[k] * 100) / 100 : 0]));
      localStorage.setItem('devis-import', JSON.stringify({ num: c.num, client: c.client, tel: c.tel, adresse: c.adresse, commune: c.commune, nom: c.nom, travaux: c.travaux,
        metre: { tot: pick(tot), pieces: rows.filter((r) => r.m).map(({ p, m }) => ({ nom: p.nom, ...pick(m) })) } }));
      location.href = '../devis/#import'; return;
    }
    case 'backup': toast('Préparation de la sauvegarde…'); return deliver(await backup(c), fname(c, 'json'));
  }
});

function addMesure() {
  const p = pc(), lib = $('#qLib'), val = $('#qVal'), v = num(val.value);
  if (v == null) { val.focus(); return toast('Mesure vide'); }
  p.mes.push({ id: uid(), lib: lib.value.trim() || 'Mesure ' + (p.mes.length + 1), val: v });
  touch(); render();
  $('#qLib').focus();
}

main.addEventListener('change', (e) => {
  const el = e.target, c = ch(), p = pc();
  if (el.id === 'model') { S.model = el.value; save(); return; }
  if (el.dataset.ck !== undefined) { c[el.dataset.ck] = el.value; touch(); $('#title').textContent = c.nom; return; }
  if (el.dataset.ckx !== undefined) {
    const st = p ? p.checks : c.checks;
    st[el.dataset.ckx] = el.checked; el.closest('.ck').classList.toggle('done', el.checked); touch();
    const n = el.closest('.card').querySelector('.n'), all = $$('[data-ckx]', el.closest('.card'));
    n.textContent = all.filter((x) => x.checked).length + '/' + all.length;
    return;
  }
  if (el.id === 'debut' && el.value) {
    const [h, m] = el.value.split(':').map(Number), d = new Date(p.debut || Date.now());
    d.setHours(h, m, 0, 0); p.debut = d.getTime(); touch(); return;
  }
  if (el.dataset.pk) {
    const k = el.dataset.pk;
    if (['L', 'l', 'h'].includes(k)) { p[k] = num(el.value); el.value = fmt(p[k]); }
    else { p[k] = el.value; if (k === 'nom') $('#title').textContent = p.nom; }
    touch(); $('#surf').innerHTML = surf(p); if ($('.skw')) $('.skw').innerHTML = sketch(p); return;
  }
  if (el.dataset.af != null) { const a = p.arcs[el.dataset.af]; a.f = num(el.value); el.value = fmt(a.f); touch(); return refreshLibre(p); }
  if (el.dataset.ae != null) { p.arcs[el.dataset.ae].ext = el.value !== 'int'; touch(); return refreshLibre(p); }
  if (el.dataset.wl != null) {
    const i = +el.dataset.wl; p.murs[i] = num(el.value); el.value = fmt(p.murs[i]);
    touch(); return refreshLibre(p);
  }
  const tr = el.closest('tr');
  if (tr?.dataset.o) {
    const o = p.ouv.find((x) => x.id === tr.dataset.o), k = el.dataset.of;
    if (['dist', 'larg', 'haut', 'all'].includes(k)) { o[k] = num(el.value); el.value = fmt(o[k]); } else o[k] = el.value;
    touch(); if ($('.skw')) { $('.skw').innerHTML = sketch(p); hlWall(document.activeElement); } return;
  }
  if (tr?.dataset.mm) {
    const m = p.mes.find((x) => x.id === tr.dataset.mm), k = el.dataset.mf;
    m[k] = k === 'val' ? num(el.value) : el.value; if (k === 'val') el.value = fmt(m.val);
    touch();
  }
});

// Un laser en mode clavier tape la valeur puis « Entrée » : on passe au champ de mesure suivant.
// Une case de mesure déjà remplie est sélectionnée : la nouvelle mesure du laser remplace l'ancienne au lieu de s'y ajouter.
main.addEventListener('focusin', (e) => {
  hlWall(e.target);
  if (e.target.classList?.contains('m')) try { e.target.select(); } catch (er) { /* champ non sélectionnable */ }
});
// Un toucher place le curseur après la sélection : on resélectionne (le laser n'écrit qu'après).
// Croquis : toucher un repère l'ouvre ; en mode placement, toucher ailleurs pose l'équipement choisi
main.addEventListener('click', (e) => {
  const svg = e.target.closest?.('.skw svg.sk'), p = pc(); if (!svg || !p) return;
  const q = e.target.closest('[data-eq]');
  if (q) return eqDialog(p, q.dataset.eq);
  if (place) eqTap(e, svg, p);
  else if (e.target.closest('[data-w]') == null) toast('Pour placer une prise, un interrupteur… choisis-le d\'abord sous le croquis');
});
main.addEventListener('click', (e) => { if (e.target.classList?.contains('m') && e.target.selectionStart === e.target.selectionEnd) try { e.target.select(); } catch (er) { /* idem */ } });

main.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const el = e.target;
  if (el.id === 'qVal') { e.preventDefault(); return addMesure(); }
  if (el.id === 'qLib') { e.preventDefault(); return $('#qVal').focus(); }
  if (el.id === 'pNom') { e.preventDefault(); return newPiece(ch(), el.value); }
  if (el.classList.contains('lz')) {
    e.preventDefault();
    const all = $$('.lz'), i = all.indexOf(el);
    el.dispatchEvent(new Event('change', { bubbles: true }));
    (all[i + 1] || $('#qLib'))?.focus();
  }
});

// ---------- Démarrage ----------
(async () => {
  try { const d = await DB.get('state'); if (d && d.chantiers) S = d; }
  catch (e) { toast('Stockage indisponible sur ce navigateur : les données ne seront pas gardées.', 6000); }
  S.chantiers.forEach(norm);
  route();
  try {
    const q = await navigator.storage?.estimate?.();
    if (q && $('#quota')) $('#quota').textContent = `Espace utilisé : ${(q.usage / 1e6).toFixed(0)} Mo sur ${(q.quota / 1e9).toFixed(1)} Go disponibles`;
  } catch (e) { /* facultatif */ }
  Cloud.auto(syncRun, $('#cloud'), openCloud);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
