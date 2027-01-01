"use strict";
/* Cache-cache en ville.
   Pas de serveur à nous : les téléphones échangent de petits messages CHIFFRÉS par des relais MQTT publics.
   - `g`      : l'état de la partie, écrit par l'organisateur seulement ;
   - `p-<id>` : l'état d'un joueur, écrit par lui-même seulement.
   Chaque message est « retenu » par le relais : un téléphone qui revient en ligne retrouve tout.
   Entre deux versions, la plus récente (champ t) gagne.
   Un caché n'envoie sa position qu'au moment des signaux (ou hors zone / SOS) : impossible de tricher avant. */
const RELAIS = ["wss://broker.hivemq.com:8884/mqtt", "wss://broker.emqx.io:8084/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
const ATTENDUS = 11;
const MIN = 60000;
const CFG = { nc: 3, cache: 10, duree: 60, signal: 5, cont: true, retrecit: false, atouts: true, r: 800 };
const REGLAGES = [
  ["nc", "Chercheurs au départ", "", 1, 9, 1], ["cache", "Temps pour se cacher", "min", 1, 45, 1],
  ["duree", "Durée de la chasse", "min", 10, 240, 10], ["signal", "Un signal toutes les", "min", 1, 30, 1],
  ["r", "Rayon de la zone", "m", 200, 5000, 100]];
const OPTIONS = [
  ["cont", "Trouvé = devient chercheur", "Sinon, il est éliminé"],
  ["retrecit", "La zone rétrécit", "Jusqu'à la moitié du rayon à la fin"],
  ["atouts", "Atouts des cachés", "Un brouillage et un leurre chacun"]];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const now = () => Date.now();
const duree = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), d = (n) => String(n).padStart(2, "0"); return (h ? h + ":" + d(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ":" + d(s % 60); };
const ilya = (t) => { const s = Math.round((now() - t) / 1000); return s < 10 ? "à l'instant" : s < 60 ? `il y a ${s} s` : `il y a ${Math.round(s / 60)} min`; };
const metres = (m) => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
const dist = (a, b) => L.latLng(a.la, a.lo).distanceTo([b.la, b.lo]);
const lire = (k) => { try { return JSON.parse(localStorage.getItem("cc-" + k)); } catch { return null; } };
const ecrire = (k, v) => { try { v == null ? localStorage.removeItem("cc-" + k) : localStorage.setItem("cc-" + k, JSON.stringify(v)); } catch { /* navigation privée */ } };

let code = "", g = null, me = null, joueurs = {}, fix = null, gps = "attente", arrive = 0;

/* ---------- réseau ---------- */
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const hasard = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => ALPHA[x % 32]).join("");
const normal = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const joli = (c) => c.slice(0, 5) + "-" + c.slice(5);
let cle = null, base = "", clients = [];
const enc = new TextEncoder(), dec = new TextDecoder();

async function ouvrir(c) {
  fermer();
  const k = await crypto.subtle.importKey("raw", enc.encode(c), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("cache-cache-ville-1"), iterations: 200000 }, k, 384));
  cle = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-GCM", false, ["encrypt", "decrypt"]);
  base = "ccv1/" + Array.from(bits.slice(32), (x) => x.toString(16).padStart(2, "0")).join("") + "/";
  const b = base;
  clients = RELAIS.map((url) => {
    const cl = mqtt.connect(url, { protocolVersion: 5, clean: true, keepalive: 25, reconnectPeriod: 3000, connectTimeout: 10000, queueQoSZero: false, resubscribe: false });
    cl.on("connect", () => { cl.subscribe(b + "+", { qos: 0 }, () => { publierMoi(); if (organise()) publierG(); }); });
    cl.on("message", (sujet, octets) => { if (b === base) recevoir(sujet.slice(b.length), octets); });
    cl.on("error", () => { /* la reconnexion est automatique */ });
    return cl;
  });
}
function fermer() { for (const c of clients) c.end(true); clients = []; base = ""; }
const enLigne = () => clients.some((c) => c.connected);

async function envoyer(sujet, objet) {
  if (!base) return;
  const b = base, cibles = clients;
  let corps = "";
  if (objet) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const x = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(sujet) }, cle, enc.encode(JSON.stringify(objet))));
    corps = new Uint8Array(12 + x.length); corps.set(iv); corps.set(x, 12);
  }
  for (const c of cibles) if (c.connected) c.publish(b + sujet, corps, { qos: 0, retain: true, properties: { messageExpiryInterval: 43200 } });
}
async function recevoir(sujet, octets) {
  const id = sujet.startsWith("p-") ? sujet.slice(2) : null;
  if (!octets.length) { if (id && id !== me?.id) { delete joueurs[id]; rendre(); } return; }
  let m;
  try { m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: octets.slice(0, 12), additionalData: enc.encode(sujet) }, cle, octets.slice(12)))); } catch { return; }
  if (!me) return;
  if (sujet === "g") { if (!g || m.t > g.t) { g = m; ecrire("g-" + code, g); tic(); } }
  else if (id && id !== me.id && m.id === id && (!joueurs[id] || m.t > joueurs[id].t)) { joueurs[id] = m; rendre(); }
}
let dernierMoi = 0, dernierG = 0;
function publierMoi() { if (!me) return; me.t = Math.max(now(), (me.t || 0) + 1); joueurs[me.id] = me; dernierMoi = now(); ecrire("moi-" + code, me); envoyer("p-" + me.id, me); }
function publierG() { dernierG = now(); envoyer("g", g); }
function majG(f) { if (!organise()) return; f(g); g.t = Math.max(now(), g.t + 1); ecrire("g-" + code, g); publierG(); tic(); }

/* ---------- règles ---------- */
const organise = () => !!(g && me && g.host === me.id);
const nom = (id) => joueurs[id]?.n || g?.noms?.[id] || "?";
const trouve = (id) => g.trouves?.[id] || (joueurs[id]?.rd === g.rd && joueurs[id].trouve) || null;
/* rôle : c = chercheur, h = caché, o = hors jeu (éliminé ou arrivé après le départ) */
function role(id) { const r = g?.roles?.[id]; if (!r) return "o"; if (r === "h" && trouve(id)) return g.cfg.cont && !trouve(id).abandon ? "c" : "o"; return r; }
const caches0 = () => Object.keys(g.roles || {}).filter((id) => g.roles[id] === "h");
const restants = () => caches0().filter((id) => !trouve(id));
const debutChasse = () => g.debut + g.cfg.cache * MIN;
const finPrevue = () => debutChasse() + g.cfg.duree * MIN;
function phase() {
  if (!g) return "attente";
  if (!g.debut) return "salon";
  if (g.stop || now() >= finPrevue()) return "fin";
  if (!restants().length) return "fin";
  return now() < debutChasse() ? "cache" : "chasse";
}
function rayon() {
  const c = g.cfg; if (!c.retrecit || !g.debut) return c.r;
  return c.r * (1 - 0.5 * Math.min(1, Math.max(0, (now() - debutChasse()) / (c.duree * MIN))));
}
const nSignal = () => Math.floor((now() - debutChasse()) / (g.cfg.signal * MIN));
const prochain = () => debutChasse() + (Math.max(0, nSignal()) + 1) * g.cfg.signal * MIN;

/* ---------- position ---------- */
let veille = null, demande = 0;
const recu = (p) => { fix = { la: +p.coords.latitude.toFixed(6), lo: +p.coords.longitude.toFixed(6), a: Math.round(p.coords.accuracy), t: now() }; if (gps !== "ok") { gps = "ok"; if (me) { me.gps = "ok"; publierMoi(); } } tic(); };
const rate = (e) => { if (e.code === 1 || !fix) { const v = e.code === 1 ? "refus" : "attente"; if (v !== gps) { gps = v; if (me) { me.gps = v; publierMoi(); } rendre(); } } };
function suivre() {
  if (!navigator.geolocation) { gps = "refus"; return; }
  if (veille != null) navigator.geolocation.clearWatch(veille);
  veille = navigator.geolocation.watchPosition(recu, rate, { enableHighAccuracy: true, maximumAge: 5000 });
}
function rafraichir() { // un téléphone immobile n'envoie parfois plus rien : on redemande
  if (now() - demande < 20000 || !navigator.geolocation || document.hidden) return;
  demande = now();
  navigator.geolocation.getCurrentPosition((p) => { demande = 0; recu(p); }, (e) => { demande = 0; rate(e); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
}
function leurre() { // faux point à 250–500 m, ramené dans la zone
  const a = Math.random() * 2 * Math.PI, d = 250 + Math.random() * 250, k = Math.cos(fix.la * Math.PI / 180);
  let p = { la: fix.la + d * Math.cos(a) / 111320, lo: fix.lo + d * Math.sin(a) / (111320 * k) };
  const e = dist(p, g.centre), r = rayon() * 0.95;
  if (e > r) p = { la: g.centre.la + (p.la - g.centre.la) * r / e, lo: g.centre.lo + (p.lo - g.centre.lo) * r / e };
  return { la: +p.la.toFixed(6), lo: +p.lo.toFixed(6) };
}

/* ---------- battement (chaque seconde) ---------- */
let wake = null, dehors = 0, sonSos = new Set();
async function ecranAllume() { try { if (!wake && !document.hidden && navigator.wakeLock) { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch { wake = null; } }
function tic() {
  if (!me) return;
  if (!g) { rendre(); return; }
  if (g.exclus?.includes(me.id)) { quitter(true); toast("L'organisateur t'a retiré de la partie."); return; }
  let pub = false;
  if (me.rd !== g.rd) { Object.assign(me, { rd: g.rd, trouve: null, ping: null, pos: null, sortie: null, jb: 0, jl: 0, arme: null }); dehors = 0; pub = true; }
  const ph = phase(), r = role(me.id), frais = fix && now() - fix.t < 45000;
  if (!fix || now() - fix.t > 20000) rafraichir();
  if ((ph === "cache" || ph === "chasse") && r !== "o" || me.sos) ecranAllume();

  if (r === "c" && (ph === "cache" || ph === "chasse")) {
    if (frais && (!me.pos || (now() - me.pos.t > 5000 && dist(me.pos, fix) > 5) || now() - me.pos.t > 25000)) { me.pos = { ...fix }; pub = true; }
  } else if (me.pos) { me.pos = null; pub = true; }

  if (r === "h" && ph === "chasse") {
    const k = nSignal();
    if (k >= 1 && k > (me.ping?.i || 0)) {
      const p = { i: k, t: now() };
      if (me.arme === "b") { me.ping = { ...p, brouille: true }; }
      else if (frais || fix && now() - debutChasse() - k * g.cfg.signal * MIN > 30000) me.ping = { // GPS muet depuis 30 s : dernière position connue
        ...(frais ? {} : { vieux: fix.t }), ...p, a: fix.a, ...(me.arme === "l" ? leurre() : { la: fix.la, lo: fix.lo }) };
      if (me.ping?.i === k) { bip(1); toast(me.arme === "b" ? "Signal brouillé." : me.arme === "l" ? "Leurre envoyé : ils te croient ailleurs." : "Ta position vient d'être montrée. Bouge !"); me.arme = null; pub = true; }
    }
    if (frais) {
      const hors = dist(fix, g.centre) > rayon() + Math.min(40, fix.a);
      if (!hors) { dehors = 0; if (me.sortie) { me.sortie = null; pub = true; } }
      else {
        if (!dehors) { dehors = now(); bip(3); }
        if (now() - dehors > 30000 && (!me.sortie || now() - me.sortie.t > 10000)) { me.sortie = { ...fix }; pub = true; }
      }
    }
  } else if (me.sortie || me.ping) { me.sortie = null; me.ping = null; pub = true; }

  if (me.sos && frais && (me.sos.la == null || now() - me.sos.t > 10000)) { me.sos = { ...fix }; pub = true; }
  if (pub || now() - dernierMoi > 30000) publierMoi();
  if (organise() && now() - dernierG > 30000) publierG();
  evenements(ph, r);
  rendre();
}
setInterval(tic, 1000);

/* ---------- annonces ---------- */
let vu = null;
function evenements(ph, r) {
  const e = { ph, r, rd: g.rd, tr: caches0().filter(trouve), sig: ph === "chasse" ? nSignal() : 0 };
  const a = vu; vu = e;
  const jeu = ph === "cache" || ph === "chasse";
  for (const [id, j] of Object.entries(joueurs)) {
    if (!j.sos) sonSos.delete(id);
    else if (!sonSos.has(id)) { sonSos.add(id); if (id !== me.id) { bip(5); toast(`${j.n} a besoin d'aide !`); } }
  }
  if (!a || a.rd !== e.rd || (a.ph === "salon" && jeu)) { if (jeu && (a || r !== "o")) annonceRole(r); return; }
  if (jeu && a.r === "h" && r === "c") { annonceRole("c", true); return; }
  for (const id of e.tr) if (!a.tr.includes(id)) { bip(2); toast(`${nom(id)} ${trouve(id).abandon ? "abandonne" : "a été trouvé"} — ${restants().length} encore caché${restants().length > 1 ? "s" : ""}`); }
  if (a.ph !== ph && ph === "chasse") { bip(3); toast(r === "c" ? "C'est parti, trouvez-les !" : "La chasse commence !"); }
  if (a.ph !== ph && ph === "fin") { bip(4); if ($("dlg").open) $("dlg").close(); }
  if (ph === "chasse" && e.sig > a.sig && r === "c") { bip(1); toast("Nouveau signal : regarde la carte."); }
}
function annonceRole(r, change) {
  bip(3);
  const t = { c: ["Tu cherches", change ? "On t'a trouvé : tu passes du côté des chercheurs." : `Attends ${g.cfg.cache} min que tout le monde se cache, puis suivez les signaux sur la carte.`], h: ["Tu te caches", `Tu as ${g.cfg.cache} min pour disparaître sans sortir de la zone. Garde l'appli ouverte, écran allumé.`], o: ["Tu observes", "Tu ne joues pas cette manche."] }[r];
  document.body.dataset.role = r;
  dialogue(`<h2>${t[0]}</h2><p>${esc(t[1])}</p><button class="gros" data-a="fermer">Compris</button>`, "role");
}
let son = null;
addEventListener("pointerdown", () => { try { son ||= new (window.AudioContext || window.webkitAudioContext)(); if (son.state !== "running") son.resume(); } catch { /* pas de son */ } });
function bip(n) {
  try { navigator.vibrate?.(Array(n).fill([250, 120]).flat()); } catch { /* iPhone */ }
  if (son?.state !== "running") return;
  for (let i = 0; i < n; i++) { const o = son.createOscillator(), v = son.createGain(), t = son.currentTime + i * 0.28; o.frequency.value = 780; v.gain.setValueAtTime(0.3, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.22); o.connect(v).connect(son.destination); o.start(t); o.stop(t + 0.24); }
}
let tt; function toast(m) { const e = $("toast"); e.textContent = m; e.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => e.classList.remove("on"), 4500); }

/* ---------- dialogues ---------- */
let suite = null;
function dialogue(html, cls = "") { const d = $("dlg"); d.className = cls; d.innerHTML = html; listeOuverte = false; suite = null; if (!d.open) d.showModal(); }
function demander(titre, texte, oui, f) { dialogue(`<h2>${esc(titre)}</h2><p>${esc(texte)}</p><button class="gros" data-a="oui">${esc(oui)}</button><button class="lien" data-a="fermer">Annuler</button>`); suite = f; }
let listeOuverte = false;

/* ---------- carte ---------- */
let carte = null, cercle = null, cercleFin = null, marques = {}, cadree = "";
function initCarte() {
  if (carte) return;
  carte = L.map("carte", { zoomControl: false, attributionControl: true }).setView([46.6, 2.4], 5);
  carte.attributionControl.setPrefix("");
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(carte);
  carte.on("click", (e) => { if (organise() && phase() === "salon") majG((x) => { x.centre = { la: +e.latlng.lat.toFixed(6), lo: +e.latlng.lng.toFixed(6) }; }); });
  new ResizeObserver(() => carte.invalidateSize()).observe($("carte"));
}
function cadrer() { if (!carte) return; if (g?.centre) carte.fitBounds(L.latLng(g.centre.la, g.centre.lo).toBounds(rayon() * 2.1)); else if (fix) carte.setView([fix.la, fix.lo], 15); }
function dessiner(ph, r) {
  initCarte();
  if (g?.centre) {
    const c = [g.centre.la, g.centre.lo];
    cercle ||= L.circle(c, { radius: 1, color: "#17398a", weight: 4, fillOpacity: 0.06, interactive: false }).addTo(carte);
    cercle.setLatLng(c).setRadius(rayon());
    if (g.cfg.retrecit) { cercleFin ||= L.circle(c, { radius: 1, color: "#c8202b", weight: 2, dashArray: "6 8", fill: false, interactive: false }).addTo(carte); cercleFin.setLatLng(c).setRadius(g.cfg.r / 2); }
    else if (cercleFin) { cercleFin.remove(); cercleFin = null; }
  }
  const voulu = {}, jeu = ph === "cache" || ph === "chasse";
  const pt = (k, p, cls, n, txt) => { voulu[k] = { p, cls, n, txt: txt + (fix && k !== "moi" ? ` · ${metres(dist(fix, p))}` : "") }; };
  if (fix) pt("moi", fix, "moi", me.n, "Toi");
  for (const [id, j] of Object.entries(joueurs)) {
    if (id === me.id) continue;
    if (j.sos?.la != null) { pt(id, j.sos, "sos", j.n, `SOS ${j.n}`); continue; }
    if (!jeu || r === "h" || j.rd !== g.rd) continue; // un caché ne voit jamais les chercheurs
    const rj = role(id);
    if (rj === "c" && j.pos) pt(id, j.pos, "c", j.n, j.n);
    else if (rj === "h" && ph === "chasse") {
      if (j.sortie) pt(id, j.sortie, "fuite", j.n, `${j.n} hors zone`);
      else if (j.ping?.la != null) pt(id, j.ping, "h", j.n, j.n + (j.ping.vieux ? " (ancienne)" : ""));
    }
  }
  for (const k in marques) if (!voulu[k]) { marques[k].remove(); delete marques[k]; }
  for (const [k, v] of Object.entries(voulu)) {
    let m = marques[k];
    if (!m) { m = marques[k] = L.marker([v.p.la, v.p.lo], { interactive: false, zIndexOffset: k === "moi" ? -100 : 0 }).addTo(carte); m.bindTooltip("", { permanent: true, direction: "bottom", offset: [0, 16] }); }
    if (m.cls !== v.cls + v.n) { m.cls = v.cls + v.n; m.setIcon(L.divIcon({ className: "m " + v.cls, html: `<i>${esc([...v.n][0]?.toUpperCase())}</i>`, iconSize: [34, 34] })); }
    m.setLatLng([v.p.la, v.p.lo]);
    if (m.txt !== v.txt) { m.txt = v.txt; m.setTooltipContent(esc(v.txt)); }
  }
  const cad = g?.centre ? `${g.centre.la},${g.centre.lo},${g.cfg.r},${document.body.dataset.vue}` : fix ? "moi" : "";
  if (cad && cad !== cadree) { cadree = cad; requestAnimationFrame(() => { carte.invalidateSize(); cadrer(); }); }
}

/* ---------- affichage ---------- */
function mettre(id, html) { const e = $(id); if (e._h !== html) { const f = document.activeElement, k = e.contains(f) && f.dataset.a && [f.dataset.a, f.dataset.k, f.dataset.d]; e._h = html; e.innerHTML = html; if (k) [...e.querySelectorAll("[data-a]")].find((b) => b.dataset.a === k[0] && b.dataset.k === k[1] && b.dataset.d === k[2])?.focus({ preventScroll: true }); } }
function rendre() {
  if (!me) { document.body.dataset.vue = "accueil"; document.body.dataset.role = ""; return; }
  const ph = phase(), r = g?.debut ? role(me.id) : "";
  document.body.dataset.vue = ph === "fin" ? "fin" : ph === "cache" || ph === "chasse" ? "jeu" : "salon";
  document.body.dataset.role = ph === "fin" ? "" : r;
  const al = [];
  for (const j of Object.values(joueurs)) if (j.sos) al.push(`<div class="sos">${j.id === me.id ? "Ton SOS est envoyé à tous." : `SOS : ${esc(j.n)} a besoin d'aide.`} ${j.sos.la != null && j.id !== me.id ? `<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${+j.sos.la},${+j.sos.lo}">Itinéraire</a>` : ""}</div>`);
  if (gps === "refus") al.push(`<div>Position bloquée : sans elle tu ne peux pas jouer. Autorise la localisation pour ce site dans les réglages du navigateur, puis recharge la page.</div>`);
  else if (!fix || now() - fix.t > 60000) al.push(`<div>Recherche de ta position GPS…</div>`);
  if (!enLigne() && now() - arrive > 6000) al.push(`<div>Pas de connexion au jeu, nouvelle tentative…</div>`);
  if (ph === "chasse" && r === "h" && dehors) al.push(`<div class="sos">Tu es hors de la zone ! ${me.sortie ? "Les chercheurs te voient en direct." : `Reviens vite : ${Math.max(0, 30 - Math.round((now() - dehors) / 1000))} s avant d'être visible.`}</div>`);
  mettre("alerte", al.join(""));
  if (ph === "fin") fin(); else if (ph === "attente" || ph === "salon") salon(ph); else jeu(ph, r);
  if (ph !== "fin") dessiner(ph, r);
  if (listeOuverte && $("dlg").open) mettre("liste", liste());
}
function salon(ph) {
  mettre("haut", `<div class="l"><div><h2>${ph === "attente" ? "Connexion à la partie…" : "Salon de la partie"}</h2><p>${Object.keys(joueurs).length} joueurs sur ${ATTENDUS} attendus</p></div><button data-a="quitter">Quitter</button></div>`);
  let h = `<div class="codeb"><b>${esc(joli(code))}</b><button data-a="inviter">Inviter</button></div>`;
  if (ph === "attente") { mettre("bas", h + (now() - arrive > 9000 ? "<p>Aucune partie trouvée avec ce code pour l'instant. Vérifie-le avec l'organisateur, et qu'il a bien l'appli ouverte.</p>" : "<p>Un instant…</p>")); return; }
  const o = organise(), c = g.cfg;
  h += `<p>${o ? (g.centre ? "Touche la carte pour déplacer le centre de la zone." : "Touche la carte pour placer la zone de jeu.") : `<b>${esc(nom(g.host))}</b> organise et lancera la partie.`}</p>`;
  h += `<h3>Joueurs</h3><ul class="js">` + Object.values(joueurs).sort((a, b) => a.n.localeCompare(b.n)).map((j) => {
    const ch = g.choisis?.includes(j.id);
    return `<li><span class="pt ${ch ? "c" : ""}">${esc([...j.n][0]?.toUpperCase())}</span><span class="n">${esc(j.n)}${j.id === me.id ? " (toi)" : ""}<small>${j.id === g.host ? "Organise · " : ""}${now() - j.t > 75000 ? "appli fermée" : j.gps === "ok" ? "prêt" : j.gps === "refus" ? "position bloquée" : "cherche sa position"}</small></span>${o ? `<button data-a="choisir" data-k="${esc(j.id)}" aria-pressed="${!!ch}">Chercheur</button>${j.id !== me.id ? `<button data-a="exclure" data-k="${esc(j.id)}" aria-label="Retirer ${esc(j.n)}">✕</button>` : ""}` : ch ? "<b>Chercheur</b>" : ""}</li>`;
  }).join("") + `</ul>`;
  if (o) h += `<p class="note">Les chercheurs non choisis sont tirés au sort au départ.</p>`;
  h += `<h3>Règles</h3>` + REGLAGES.map(([k, t, u, , ,]) => `<div class="reg"><span>${t}</span>${o ? `<button data-a="regler" data-k="${k}" data-d="-1" aria-label="Moins">−</button>` : ""}<output>${c[k]} ${u}</output>${o ? `<button data-a="regler" data-k="${k}" data-d="1" aria-label="Plus">+</button>` : ""}</div>`).join("")
    + OPTIONS.map(([k, t, d]) => `<div class="reg"><span>${t}<small>${d}</small></span>${o ? `<button class="on" data-a="option" data-k="${k}" aria-pressed="${!!c[k]}">${c[k] ? "Oui" : "Non"}</button>` : `<output>${c[k] ? "Oui" : "Non"}</output>`}</div>`).join("");
  h += `<p class="note">On reste dans les lieux publics : ni propriété privée, ni chantier, ni voie ferrée. Regardez la route avant l'écran, et prenez une batterie : la partie consomme.</p>`;
  h += o ? `<button class="gros" data-a="lancer">Lancer la partie</button>` : `<button class="lien" data-a="reprendre">L'organisateur est parti ? Prendre sa place</button>`;
  mettre("bas", h);
}
function jeu(ph, r) {
  const n = restants().length, titre = { c: "Chercheur", h: "Caché", o: "Hors jeu" }[r];
  const sous = ph === "cache" ? (r === "h" ? "Va te cacher, vite !" : "Ils se cachent, patience") : `${n} caché${n > 1 ? "s" : ""} encore en jeu`;
  mettre("haut", `<div class="l"><div><h2>${titre}</h2><p>${sous}</p></div><div class="chrono">${duree((ph === "cache" ? debutChasse() : finPrevue()) - now())}</div></div>`);
  let h = "";
  if (ph === "chasse") {
    const p = prochain(), att = r === "h" && nSignal() >= 1 && nSignal() > (me.ping?.i || 0);
    h += `<p class="info"><span>${r === "h" ? (att ? "Signal en attente du GPS" : "Ta position sera montrée dans") : "Prochain signal dans"}</span><b>${p < finPrevue() ? duree(p - now()) : "aucun"}</b></p>`;
  }
  h += `<div class="acts">`;
  if (r === "h" && ph === "chasse") {
    h += `<button class="act plein" data-a="trouve" style="grid-column:1/-1">On m'a trouvé</button>`;
    if (g.cfg.atouts) for (const [k, t, d] of [["b", "Brouiller", "Cache le prochain signal"], ["l", "Leurre", "Fausse position au prochain"]]) {
      const use = me["j" + k], arme = me.arme === k;
      h += `<button class="act ${arme ? "plein" : ""}" data-a="atout" data-k="${k}" ${use && !arme || me.arme && !arme ? "disabled" : ""}>${t}<small>${arme ? "Prêt pour le prochain signal" : use ? "Déjà utilisé" : d}</small></button>`;
    }
  }
  if (r !== "h" && erreurPossible()) h += `<button class="act" data-a="erreur" style="grid-column:1/-1">Erreur, on ne m'a pas trouvé</button>`;
  h += `<button class="act" data-a="liste">Joueurs</button><button class="act sos" data-a="sos">${me.sos ? "Arrêter le SOS" : "SOS"}</button></div>`;
  mettre("bas", h);
}
const erreurPossible = () => me.trouve && !me.trouve.abandon && now() - me.trouve.t < MIN && !g.stop && now() < finPrevue();
function liste() {
  const o = organise(), ids = Object.keys({ ...g.roles, ...joueurs });
  return ids.map((id) => {
    const r = role(id), j = joueurs[id], t = trouve(id);
    let s = { c: "Chercheur", h: "Caché", o: t ? (t.abandon ? "A abandonné" : "Trouvé") : "Ne joue pas" }[r];
    if (r === "c" && t) s += t.par ? `, trouvé par ${nom(t.par)}` : ", trouvé";
    if (r === "h" && role(me.id) !== "h" && j?.ping?.brouille) s += ", dernier signal brouillé";
    else if (r === "h" && role(me.id) !== "h" && j?.ping) s += `, vu ${ilya(j.ping.vieux || j.ping.t)}`;
    if (!j || now() - j.t > 75000) s += j ? `, sans nouvelles ${ilya(j.t)}` : ", parti";
    return `<li><span class="pt ${r}">${esc([...nom(id)][0]?.toUpperCase())}</span><span class="n">${esc(nom(id))}<small>${esc(s)}</small></span>${o && r === "h" && phase() === "chasse" ? `<button data-a="declarer" data-k="${esc(id)}">Trouvé</button>` : o && g.trouves?.[id] ? `<button data-a="annulerTrouve" data-k="${esc(id)}">Annuler</button>` : ""}</li>`;
  }).join("");
}
function fin() {
  const res = restants(), prenom = (l) => l.map((id) => esc(nom(id))).join(", ");
  const cach = caches0().sort((a, b) => (trouve(b)?.t || Infinity) - (trouve(a)?.t || Infinity) || 0);
  const pts = {}; for (const id of cach) { const p = trouve(id)?.par; if (p) pts[p] = (pts[p] || 0) + 1; }
  const gagne = res.length ? "Les cachés gagnent" : "Les chercheurs gagnent";
  mettre("haut", `<h2 style="font-size:34px">${g.stop && res.length ? "Partie arrêtée" : gagne}</h2><p>${res.length ? `Jamais trouvé${res.length > 1 ? "s" : ""} : ${prenom(res)}` : "Tout le monde a été trouvé."}</p>`);
  const tps = (id) => { const t = trouve(id); return t ? (t.abandon ? "Abandon" : `Trouvé après ${duree(Math.max(0, t.t - debutChasse()))}${t.par ? ` par ${esc(nom(t.par))}` : ""}`) : "Introuvable"; };
  mettre("bas", `<h3>Cachés, du meilleur au premier trouvé</h3><ul class="js">${cach.map((id, i) => `<li><span class="pt">${i + 1}</span><span class="n">${esc(nom(id))}<small>${tps(id)}</small></span></li>`).join("")}</ul>`
    + (Object.keys(pts).length ? `<h3>Chercheurs</h3><ul class="js">${Object.entries(pts).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<li><span class="pt c">${n}</span><span class="n">${esc(nom(id))}<small>${n} trouvé${n > 1 ? "s" : ""}</small></span></li>`).join("")}</ul>` : "")
    + (erreurPossible() ? `<button class="act" data-a="erreur" style="width:100%;margin-top:12px">Erreur, on ne m'a pas trouvé</button>` : "")
    + (organise() ? `<button class="gros" data-a="rejouer">Rejouer une manche</button>` : `<p>L'organisateur peut relancer une manche.</p><button class="lien" data-a="reprendre">L'organisateur est parti ? Prendre sa place</button>`)
    + `<button class="lien" data-a="quitter">Quitter la partie</button>`);
}

/* ---------- entrée / sortie ---------- */
async function entrer(c, n, cree) {
  if (!self.crypto?.subtle) { toast("Ouvre la page en https."); return; }
  code = c; joueurs = {}; vu = null; cadree = ""; arrive = now();
  g = lire("g-" + c);
  me = lire("moi-" + c) || { id: hasard(8) }; me.n = n; me.gps = gps;
  if (cree) g = { t: now(), rd: 1, host: me.id, cfg: { ...CFG }, centre: null, choisis: [] };
  joueurs[me.id] = me;
  ecrire("nom", n); ecrire("code", c);
  history.replaceState(null, "", "#" + c);
  suivre(); rafraichir(); rendre();
  await ouvrir(c);
}
function quitter(force) {
  const ph = phase();
  if (me && !force && (ph === "cache" || ph === "chasse")) return;
  if (!organise()) { envoyer("p-" + me.id, null); ecrire("moi-" + code, null); } // l'organisateur garde sa place s'il revient
  ecrire("code", null); ecrire("g-" + code, organise() ? g : null);
  me = null; g = null; joueurs = {}; code = "";
  for (const k in marques) marques[k].remove(); marques = {};
  cercle?.remove(); cercle = null; cercleFin?.remove(); cercleFin = null;
  if (veille != null) navigator.geolocation.clearWatch(veille); veille = null;
  wake?.release(); setTimeout(() => { if (!me) fermer(); }, 800);
  history.replaceState(null, "", location.pathname); invitation(); rendre();
}
const nomSaisi = () => { const n = $("nom").value.trim().slice(0, 16); if (!n) { toast("Écris d'abord ton prénom."); $("nom").focus(); } return n; };

const ACTIONS = {
  rejoindre() { const n = nomSaisi(), c = normal($("code").value); if (!n) return; if (c.length !== 10) { toast("Le code fait 10 caractères."); return; } entrer(c, n); },
  creer() { const n = nomSaisi(); if (n) entrer(hasard(10), n, true); },
  async inviter() {
    const url = location.origin + location.pathname + "#" + code, text = "Rejoins notre cache-cache en ville :";
    if (navigator.share) { try { await navigator.share({ title: "Cache-cache en ville", text, url }); return; } catch (e) { if (e.name === "AbortError") return; } }
    try { await navigator.clipboard.writeText(`${text} ${url}`); toast("Lien copié, colle-le dans votre groupe."); }
    catch { dialogue(`<h2>Lien à envoyer</h2><p style="overflow-wrap:anywhere;user-select:all">${esc(url)}</p><button class="gros" data-a="fermer">Fermer</button>`); }
  },
  quitter() { demander("Quitter la partie ?", "Tu pourras revenir avec le même lien.", "Quitter", () => quitter(true)); },
  centrer: cadrer,
  choisir(k) { majG((x) => { x.choisis ||= []; x.choisis = x.choisis.includes(k) ? x.choisis.filter((i) => i !== k) : [...x.choisis, k]; if (x.choisis.length > x.cfg.nc) x.cfg.nc = x.choisis.length; }); },
  exclure(k) { demander(`Retirer ${nom(k)} ?`, "Cette personne devra créer ou rejoindre une autre partie.", "Retirer", () => { majG((x) => { x.exclus = [...(x.exclus || []), k]; x.choisis = (x.choisis || []).filter((i) => i !== k); }); delete joueurs[k]; envoyer("p-" + k, null); rendre(); }); },
  regler(k, d) { const [, , , mi, ma, pas] = REGLAGES.find((r) => r[0] === k); majG((x) => { x.cfg[k] = Math.min(ma, Math.max(k === "nc" ? Math.max(mi, x.choisis?.length || 0) : mi, x.cfg[k] + d * pas)); }); },
  option(k) { majG((x) => { x.cfg[k] = !x.cfg[k]; }); },
  lancer() {
    const ids = Object.keys(joueurs).filter((id) => id === me.id || now() - joueurs[id].t < 75000);
    if (!g.centre) { toast("Place d'abord la zone : touche la carte."); return; }
    if (ids.length <= g.cfg.nc) { toast(`Il faut au moins ${g.cfg.nc + 1} joueurs présents pour ${g.cfg.nc} chercheur${g.cfg.nc > 1 ? "s" : ""}.`); return; }
    const sans = ids.filter((id) => joueurs[id].gps !== "ok").map(nom), abs = Object.keys(joueurs).length - ids.length;
    demander("Lancer la partie ?", `${ids.length} joueurs, ${g.cfg.nc} chercheur${g.cfg.nc > 1 ? "s" : ""}.` + (abs ? ` ${abs} absent${abs > 1 ? "s ne joueront" : " ne jouera"} pas (appli fermée).` : "") + (sans.length ? ` Sans position GPS : ${sans.join(", ")}.` : ""), "C'est parti", () => majG((x) => {
      const ch = (x.choisis || []).filter((i) => ids.includes(i)), reste = ids.filter((i) => !ch.includes(i));
      while (ch.length < x.cfg.nc) ch.push(reste.splice(crypto.getRandomValues(new Uint32Array(1))[0] % reste.length, 1)[0]);
      x.roles = Object.fromEntries(ids.map((i) => [i, ch.includes(i) ? "c" : "h"])); x.noms = Object.fromEntries(ids.map((i) => [i, nom(i)]));
      x.trouves = {}; x.stop = 0; x.debut = now();
    }));
  },
  trouve() {
    dialogue(`<h2>Qui t'a trouvé ?</h2><ul class="js">${Object.keys(g.roles).filter((id) => role(id) === "c").map((id) => `<li><span class="pt c">${esc([...nom(id)][0]?.toUpperCase())}</span><span class="n">${esc(nom(id))}</span><button data-a="trouvePar" data-k="${esc(id)}">Choisir</button></li>`).join("")}</ul><button class="lien" data-a="fermer">Annuler</button>`);
  },
  trouvePar(k) { $("dlg").close(); if (phase() !== "chasse" || role(me.id) !== "h") return; me.trouve = { t: now(), par: k }; publierMoi(); tic(); },
  erreur() { if (erreurPossible()) { me.trouve = null; publierMoi(); tic(); } },
  atout(k) { if (me.arme === k) { me.arme = null; me["j" + k] = 0; } else if (!me.arme && !me["j" + k]) { me.arme = k; me["j" + k] = 1; } ecrire("moi-" + code, me); rendre(); },
  liste() {
    dialogue(`<h2>Joueurs</h2><ul class="js" id="liste"></ul>${organise() ? `<button class="lien" data-a="arreter">Arrêter la partie pour tous</button>` : `<button class="lien" data-a="reprendre">L'organisateur est parti ? Prendre sa place</button>`}<button class="lien" data-a="abandonner">Abandonner</button><button class="gros" data-a="fermer">Fermer</button>`);
    listeOuverte = true; rendre();
  },
  declarer(k) { majG((x) => { (x.trouves ||= {})[k] = { t: now() }; }); },
  annulerTrouve(k) { majG((x) => { delete x.trouves[k]; }); },
  arreter() { demander("Arrêter la partie ?", "Elle s'arrête tout de suite pour tout le monde.", "Arrêter", () => majG((x) => { x.stop = now(); })); },
  abandonner() { demander("Abandonner ?", "Tu ne joueras plus cette manche.", "Abandonner", () => { if (role(me.id) === "h") { me.trouve = { t: now(), abandon: true }; publierMoi(); } quitterVue(); }); },
  reprendre() { demander("Devenir organisateur ?", "À faire seulement si l'organisateur n'a plus son téléphone.", "Prendre sa place", () => { g.host = me.id; majG(() => {}); }); },
  rejouer() { majG((x) => { x.rd++; x.debut = 0; x.stop = 0; x.roles = null; x.trouves = {}; x.choisis = []; }); },
  sos() {
    if (me.sos) { me.sos = null; publierMoi(); rendre(); return; }
    demander("Envoyer un SOS ?", "Tous les joueurs verront ta position en direct. En cas de danger réel, appelle d'abord le 112.", "Envoyer le SOS", () => { me.sos = fix ? { ...fix } : { t: 0 }; publierMoi(); rendre(); });
  },
  fermer() { $("dlg").close(); },
  oui() { const f = suite; $("dlg").close(); f?.(); },
};
function quitterVue() { if (organise()) { toast("Tu restes organisateur : garde l'appli ouverte."); tic(); return; }
  /* on garde notre fiche « abandon » en ligne pour que la partie puisse se terminer */
  me.pos = null; me.sos = null; publierMoi(); setTimeout(() => location.reload(), 700); ecrire("code", null); history.replaceState(null, "", location.pathname); }
document.addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b && !b.disabled) ACTIONS[b.dataset.a]?.(b.dataset.k, +b.dataset.d); });
document.addEventListener("visibilitychange", () => { if (document.hidden || !me) return; suivre(); ecranAllume(); for (const c of clients) if (!c.connected) c.reconnect(); tic(); });
for (const i of ["nom", "code"]) $(i).addEventListener("keydown", (e) => { if (e.key === "Enter") ACTIONS[normal($("code").value) ? "rejoindre" : "creer"](); });

function invitation() { const h = normal(location.hash); $("nom").value = lire("nom") || ""; $("code").value = h.length === 10 ? joli(h) : ""; $("btnCreer").hidden = h.length === 10; $("accueil").querySelector("small").textContent = h.length === 10 ? "Tu es invité" : "Plan de jeu"; }
addEventListener("hashchange", () => { if (normal(location.hash) !== code) location.reload(); });
invitation();
{ const h = normal(location.hash), c = h.length === 10 ? h : lire("code"); if (c && lire("nom") && lire("moi-" + c)) entrer(c, lire("nom")); }
