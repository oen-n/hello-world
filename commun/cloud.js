// Synchronisation des applis Lefort par Dropbox : tablette, téléphone et ordinateur du bureau partagent
// les mêmes chantiers, photos, devis et tarifs. Chaque appareil se connecte une fois (connexion/),
// ensuite tout se fait seul dès qu'il y a internet. Sans internet, les applis marchent comme avant.
//
// Dans le Dropbox (dossier racine réglable, /LEFORT par défaut) :
//   01_CHANTIERS/<année>/<N°_CLIENT_Commune>/…   les dossiers du bureau (envoyés par « Envoyer au bureau »)
//   _APPLI_ne_pas_toucher/<appli>/…               les données des applis (un fichier par chantier, par devis…)
// Règle en cas de modification sur deux appareils : la plus récente gagne, fiche par fiche
// (les photos ajoutées des deux côtés sont toutes gardées).
(() => {
'use strict';
const LS = localStorage;
const K_CFG = 'lefort-cloud-cfg', K_TOK = 'lefort-cloud-tok', K_PKCE = 'lefort-cloud-pkce';
const mock = LS.getItem('lefort-cloud-mock'); // serveur Dropbox simulé, pour les tests
const URLS = mock ? { api: mock, content: mock, www: mock } : { api: 'https://api.dropboxapi.com', content: 'https://content.dropboxapi.com', www: 'https://www.dropbox.com' };
const SITE = new URL('../', document.currentScript.src).href;
const REDIRECT = SITE + 'connexion/';
const APPDIR = '_APPLI_ne_pas_toucher';

const jget = (k, d) => { try { return JSON.parse(LS.getItem(k)) ?? d; } catch (e) { return d; } };
const jset = (k, v) => LS.setItem(k, JSON.stringify(v));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

class CloudError extends Error {
  constructor(msg, kind, summary = '') { super(msg); this.kind = kind; this.summary = summary; }
}

function cfg() {
  const c = jget(K_CFG, {});
  return { appKey: c.appKey || window.LEFORT_DROPBOX_KEY || '', root: (c.root ?? '/LEFORT').trim().replace(/\/+$/, ''), videos: c.videos !== false, account: c.account || '' };
}
const setCfg = (o) => jset(K_CFG, { ...jget(K_CFG, {}), ...o });
const tok = () => jget(K_TOK, null);
const connected = () => !!tok()?.refresh;

// ---------- Connexion (OAuth 2 avec PKCE : pas de secret dans l'appli) ----------
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function authUrl(withRedirect, back) {
  const { appKey } = cfg();
  if (!appKey) throw new CloudError('Il manque la clé de l\'appli Dropbox', 'cfg');
  const v = b64u(crypto.getRandomValues(new Uint8Array(48)));
  const ch = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  jset(K_PKCE, { v, back: back || '', redirect: withRedirect });
  const q = new URLSearchParams({ client_id: appKey, response_type: 'code', code_challenge: ch, code_challenge_method: 'S256', token_access_type: 'offline' });
  if (withRedirect) q.set('redirect_uri', REDIRECT);
  return URLS.www + '/oauth2/authorize?' + q;
}
async function finish(code) {
  const p = jget(K_PKCE, null);
  if (!p) throw new CloudError('Connexion à recommencer', 'auth');
  const body = new URLSearchParams({ code: code.trim(), grant_type: 'authorization_code', code_verifier: p.v, client_id: cfg().appKey });
  if (p.redirect) body.set('redirect_uri', REDIRECT);
  let r;
  try { r = await fetch(URLS.api + '/oauth2/token', { method: 'POST', body }); } catch (e) { throw new CloudError('Pas de connexion internet', 'net'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new CloudError(j.error_description || j.error || 'Code refusé par Dropbox', 'auth');
  jset(K_TOK, { access: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000, refresh: j.refresh_token, account: j.account_id || '' });
  LS.removeItem(K_PKCE);
  try { const a = await rpc('users/get_current_account', null); setCfg({ account: a.name?.display_name || a.email || '' }); } catch (e) { /* facultatif */ }
  return p.back;
}
async function disconnect() {
  try { if (connected()) await call('api', 'auth/token/revoke', { body: null }); } catch (e) { /* hors ligne : on oublie quand même */ }
  LS.removeItem(K_TOK); setCfg({ account: '' });
}

let refreshing = null;
async function access(force) {
  const t = tok();
  if (!t?.refresh) throw new CloudError('Appareil non connecté à Dropbox', 'auth');
  if (!force && t.access && t.exp > Date.now()) return t.access;
  refreshing ||= (async () => {
    let r;
    try { r = await fetch(URLS.api + '/oauth2/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: cfg().appKey }) }); }
    catch (e) { throw new CloudError('Pas de connexion internet', 'net'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status === 400 || r.status === 401) { LS.removeItem(K_TOK); throw new CloudError('Connexion Dropbox expirée : reconnecte cet appareil', 'auth'); }
      throw new CloudError('Dropbox indisponible', 'net');
    }
    jset(K_TOK, { ...t, access: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 });
    return j.access_token;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

// ---------- API Dropbox ----------
// L'en-tête Dropbox-API-Arg n'accepte que l'ASCII : accents échappés en \uXXXX
const argHdr = (o) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
async function call(host, ep, { arg, body, content = false, dl = false } = {}) {
  let renew = false;
  for (let i = 0; i < 6; i++) {
    const headers = { Authorization: 'Bearer ' + await access(renew) };
    let b;
    if (arg !== undefined) headers['Dropbox-API-Arg'] = argHdr(arg);
    if (content) { headers['Content-Type'] = 'application/octet-stream'; b = body ?? new Blob([]); }
    else if (!dl) { headers['Content-Type'] = 'application/json'; b = JSON.stringify(body ?? null); }
    let r;
    try { r = await fetch(URLS[host] + '/2/' + ep, { method: 'POST', headers, body: b }); }
    catch (e) { if (i < 2) { await wait(1500 * (i + 1)); continue; } throw new CloudError('Pas de connexion internet', 'net'); }
    if (r.ok) return r;
    if (r.status === 401 && !renew) { renew = true; continue; }
    if (r.status === 429 || r.status >= 500) { await wait(Math.min(30, +r.headers.get('Retry-After') || 2 ** i) * 1000); continue; }
    const t = await r.text();
    let j = {}; try { j = JSON.parse(t); } catch (e) { /* texte brut */ }
    if (r.status === 401) { LS.removeItem(K_TOK); throw new CloudError('Connexion Dropbox expirée : reconnecte cet appareil', 'auth'); }
    if (/insufficient_space/.test(j.error_summary || '')) throw new CloudError('Dropbox est plein', 'space', j.error_summary);
    throw new CloudError(j.error_summary || t || 'Erreur Dropbox ' + r.status, 'api', j.error_summary || '');
  }
  throw new CloudError('Dropbox ne répond pas, réessaie plus tard', 'net');
}
const rpc = async (ep, body) => (await call('api', ep, { body })).json();
const errIs = (e, s) => e instanceof CloudError && e.summary.includes(s);

async function list(path, recursive = false) {
  const out = [];
  let j;
  try { j = await rpc('files/list_folder', { path, recursive, limit: 2000 }); }
  catch (e) { if (errIs(e, 'not_found')) return out; throw e; }
  out.push(...j.entries);
  while (j.has_more) { j = await rpc('files/list_folder/continue', { cursor: j.cursor }); out.push(...j.entries); }
  return out.filter((e) => e['.tag'] === 'file' || e['.tag'] === 'folder');
}
async function download(path) {
  try { return await (await call('content', 'files/download', { arg: { path }, dl: true })).blob(); }
  catch (e) { if (errIs(e, 'not_found')) return null; throw e; }
}
const CHUNK = 8 << 20;
async function upload(path, data) {
  const blob = data instanceof Blob ? data : new Blob([data]);
  const commit = { path, mode: 'overwrite', mute: true };
  if (blob.size <= 2 * CHUNK) return (await call('content', 'files/upload', { arg: commit, body: blob, content: true })).json();
  // Gros fichier (vidéo) : envoi par morceaux, chaque morceau est réessayé seul si le réseau coupe
  const { session_id } = await (await call('content', 'files/upload_session/start', { arg: { close: false }, body: blob.slice(0, CHUNK), content: true })).json();
  let off = CHUNK;
  while (blob.size - off > CHUNK) {
    await call('content', 'files/upload_session/append_v2', { arg: { cursor: { session_id, offset: off }, close: false }, body: blob.slice(off, off + CHUNK), content: true });
    off += CHUNK;
  }
  return (await call('content', 'files/upload_session/finish', { arg: { cursor: { session_id, offset: off }, commit }, body: blob.slice(off), content: true })).json();
}
async function mkdir(path) { try { await rpc('files/create_folder_v2', { path, autorename: false }); } catch (e) { if (!errIs(e, 'conflict')) throw e; } }
async function del(path) { try { await rpc('files/delete_v2', { path }); } catch (e) { if (!errIs(e, 'not_found')) throw e; } }
async function copy(from, to) {
  try { await rpc('files/copy_v2', { from_path: from, to_path: to, autorename: false }); return true; }
  catch (e) { if (errIs(e, 'from_lookup/not_found')) return false; throw e; }
}

// ---------- Synchronisation de fiches (un fichier JSON par fiche : { id, maj, … } ; { id, maj, del: true } = supprimée) ----------
// records() : les fiches locales ; apply(rec, ancienne) : remplacer ou supprimer en local ; merge(récente, ancienne) : fusion facultative.
async function syncRecords(app, { records, apply, merge }) {
  const dir = `${cfg().root}/${APPDIR}/${app}/fiches`;
  const sk = `lefort-sync|${app}|${tok()?.account || ''}|${cfg().root}`;
  const st = jget(sk, { revs: {}, sent: {} });
  const remote = (await list(dir)).filter((e) => e['.tag'] === 'file' && e.name.endsWith('.json'));
  const loc = new Map(records().map((r) => [r.id, r]));
  let changed = false;
  for (const e of remote) {
    const id = e.name.slice(0, -5);
    if (st.revs[id] === e.rev) continue;
    const b = await download(e.path_lower); if (!b) continue;
    let r; try { r = JSON.parse(await b.text()); } catch (er) { continue; }
    st.revs[id] = e.rev;
    const l = loc.get(id);
    if (!l || (r.maj || 0) > (l.maj || 0)) {
      const m = l && merge && !r.del && !l.del ? merge(r, l) : r;
      apply(m, l); loc.set(id, m); changed = true;
      st.sent[id] = m === r ? r.maj : -1; // fusion : à renvoyer
    } else if ((r.maj || 0) === (l.maj || 0)) st.sent[id] = l.maj;
    else if (merge && !r.del && !l.del) { const m = merge(l, r); if (m !== l) { apply(m, l); loc.set(id, m); changed = true; } }
  }
  const have = new Set(remote.map((e) => e.name.slice(0, -5)));
  for (const [id, r] of loc) {
    if (have.has(id) && st.sent[id] === r.maj) continue;
    const res = await upload(`${dir}/${id}.json`, JSON.stringify(r));
    st.revs[id] = res.rev; st.sent[id] = r.maj;
  }
  jset(sk, st);
  return changed;
}

// ---------- Nom du dossier d'un chantier : N°_CLIENT_Commune (le même partout : relevé, devis, registre) ----------
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '');
function dossierNom(c) {
  const parts = [c.num ? slug(c.num) : (c.date || new Date().toISOString().slice(0, 10)) + '_SANS-NUMERO',
    c.client ? slug(c.client).toUpperCase() : (c.nom ? slug(c.nom).toUpperCase() : 'CLIENT'), c.commune ? slug(c.commune).replace(/_/g, '-') : null];
  return parts.filter(Boolean).join('_').slice(0, 80);
}
const dossierChemin = (c) => `${cfg().root}/01_CHANTIERS/${(c.num || c.date || new Date().toISOString()).slice(0, 4)}/${dossierNom(c)}`;

// ---------- Synchronisation automatique et pastille d'état ----------
const ui = { state: connected() ? 'idle' : 'off', msg: '', last: +LS.getItem('lefort-cloud-last') || 0 };
let runner = null, running = null, again = false, soonT = null, badge = null, onPanel = null;
const hm = (t) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
function paint() {
  if (!badge) return;
  const s = !cfg().appKey && !connected() ? 'off' : ui.state;
  const T = { off: ['☁ Connecter', 'Synchronisation non activée sur cet appareil'], idle: ['☁ ✓', ui.last ? 'Synchronisé à ' + hm(ui.last) : 'Synchronisé'],
    busy: ['☁ …', ui.msg || 'Synchronisation…'], wait: ['☁ hors ligne', 'Pas d\'internet : ce sera envoyé plus tard'], err: ['☁ ⚠', ui.msg] }[connected() ? s : 'off'];
  badge.textContent = T[0]; badge.title = T[1]; badge.dataset.s = connected() ? s : 'off';
  if (onPanel) onPanel();
}
function setState(state, msg = '') { ui.state = state; ui.msg = msg; paint(); }
async function sync() {
  if (!runner || !connected()) { paint(); return; }
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      setState('busy');
      try {
        await runner((m) => setState('busy', m));
        ui.last = Date.now(); LS.setItem('lefort-cloud-last', ui.last); setState('idle');
      } catch (e) {
        console.warn('Synchronisation', e);
        setState(e.kind === 'net' || !navigator.onLine ? 'wait' : 'err', e.message);
        again = false;
      }
    } while (again);
  })().finally(() => { running = null; });
  return running;
}
function soon(ms = 4000) { clearTimeout(soonT); if (connected()) soonT = setTimeout(sync, ms); }
function auto(run, badgeEl, openPanel) {
  runner = run; badge = badgeEl;
  if (badge) badge.onclick = openPanel;
  paint();
  if (connected()) { setState('busy', 'Recherche des nouveautés…'); setTimeout(sync, 300); }
  addEventListener('online', () => soon(1000));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(500); });
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 120000); // les changements des autres appareils
  addEventListener('storage', (e) => { if (e.key === K_TOK) { paint(); soon(500); } }); // connecté depuis un autre onglet
}

// Fenêtre « Synchronisation » : la même dans les deux applis (dialog/closeDialog fournis par l'appli)
function panel({ dialog, closeDialog, toast, extra = '' }) {
  const draw = () => {
    const c = cfg(), on = connected();
    const st = { idle: `<p class="okc">✓ À jour${ui.last ? ' (' + hm(ui.last) + ')' : ''}</p>`, busy: `<p>${esc(ui.msg || 'Synchronisation en cours…')}</p>`,
      wait: '<p class="midc">Pas d\'internet : tout est gardé sur l\'appareil et partira tout seul au retour du réseau.</p>', err: `<p class="badc">${esc(ui.msg)}</p>`, off: '' }[ui.state] || '';
    return `<h2>Synchronisation Dropbox</h2>
      ${on ? `<p>Cet appareil est relié à Dropbox${c.account ? ' (<b>' + esc(c.account) + '</b>)' : ''}, dossier <code>${esc(c.root || '/')}</code>.</p>${st}
        <p class="hint">Chantiers, photos, vidéos, devis et tarifs se partagent tout seuls entre la tablette, le téléphone et l'ordinateur dès qu'il y a internet.</p>${extra}
        <div class="row" style="margin-top:12px"><button class="btn p" data-cl="now">Synchroniser maintenant</button><a class="btn" href="${SITE}connexion/">Réglages</a><button class="btn" data-cl="x">Fermer</button></div>`
      : `<p>Cet appareil n'est pas relié : ses chantiers et devis restent seulement ici.</p>
        <p class="hint">En le reliant à Dropbox, la tablette, le téléphone et l'ordinateur du bureau ont les mêmes chantiers et devis, et les dossiers arrivent directement au bureau.</p>
        <div class="row" style="margin-top:12px"><a class="btn p" href="${SITE}connexion/?retour=${encodeURIComponent(location.href)}">Relier cet appareil</a><button class="btn" data-cl="x">Fermer</button></div>`}`;
  };
  dialog(draw(), (box) => {
    onPanel = () => { if (document.body.contains(box)) { box.innerHTML = draw(); } else onPanel = null; };
    box.onclick = async (e) => {
      const b = e.target.closest('[data-cl]'); if (!b) return;
      if (b.dataset.cl === 'x') { onPanel = null; closeDialog(); }
      if (b.dataset.cl === 'now') { await sync(); if (ui.state === 'idle') toast('Synchronisé ✓'); }
    };
  });
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

window.Cloud = {
  CloudError, cfg, setCfg, connected, authUrl, finish, disconnect, REDIRECT, SITE, APPDIR,
  list, download, upload, mkdir, del, copy, syncRecords, dossierNom, dossierChemin,
  auto, soon, sync, panel, ui,
};
})();
