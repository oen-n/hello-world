(function () {
  'use strict';
  const M = window.Moteur, R = window.Reseau;
  const $ = s => document.querySelector(s);
  const fmt = n => Math.round(n).toLocaleString('fr-FR');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  // Identifiant permanent du joueur (pour revenir dans la partie après un rechargement)
  // (en mode test « local », chaque onglet est un joueur différent)
  const cleId = R.LOCAL ? 'mlm-id-' + (sessionStorage.getItem('mlm-onglet') || (sessionStorage.setItem('mlm-onglet', Math.random().toString(36).slice(2, 7)), sessionStorage.getItem('mlm-onglet'))) : 'mlm-id';
  let monId = store.get(cleId);
  if (!monId) { monId = 'j' + Math.random().toString(36).slice(2, 10); store.set(cleId, monId); }

  let etat = null;            // dernier état connu de la partie
  let recuA = 0;              // performance.now() de réception (pour animer entre deux mises à jour)
  let hote = null, client = null, estHote = false;
  let onglet = 'ville';
  let cibleAttaque = null;
  let vue = 'ville', idVu = null, outil = null; // vue « Ma ville » (isométrique) ou carte de France
  const envoi = {};           // troupes choisies pour l'attaque
  let dernierChat = 0;

  // ---------- Photos des villes ----------
  // Elles ne voyagent pas avec l'état (trop lourd à envoyer 2 fois par seconde) :
  // l'hôte les garde à part et les envoie seulement quand elles changent.
  let photos = {}, photosModifiees = true;
  const photoValide = p => typeof p === 'string' && /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p) && p.length < 40000;
  const sansPhotos = st => ({ ...st, photos: undefined });
  const cachePhotos = {};
  window.photoImage = id => {
    const p = photos[id]; if (!p) return null;
    let c = cachePhotos[id];
    if (!c || c.src !== p) { c = new Image(); c.src = p; cachePhotos[id] = c; }
    return c.complete && c.naturalWidth ? c : null;
  };
  // Recadre au carré et réduit l'image choisie (96 × 96, JPEG léger)
  function preparerPhoto(fichier) {
    return new Promise((ok, ko) => {
      const url = URL.createObjectURL(fichier), img = new Image();
      img.onload = () => {
        const T = 96, c = document.createElement('canvas'); c.width = c.height = T;
        const cote = Math.min(img.naturalWidth, img.naturalHeight);
        c.getContext('2d').drawImage(img, (img.naturalWidth - cote) / 2, (img.naturalHeight - cote) / 2, cote, cote, 0, 0, T, T);
        URL.revokeObjectURL(url);
        let d = c.toDataURL('image/jpeg', 0.78);
        if (d.length > 38000) d = c.toDataURL('image/jpeg', 0.5);
        ok(d);
      };
      img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('image illisible')); };
      img.src = url;
    });
  }
  const COUL_CAMP = { gauche: '#e11d48', droite: '#1d4ed8' };
  const nomCamp = k => k === 'gauche' ? '🌹 Gauche' : '🔵 Droite';
  const avatar = (id, taille = 22) => photos[id] ? `<img class="avatar" src="${photos[id]}" width="${taille}" height="${taille}" alt="">` : '';

  // ---------- Saison : fin à la présidentielle ----------
  function compteARebours(fin) {
    const ms = Math.max(0, fin - Date.now()), j = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
    return j >= 1 ? `J-${j} 🗳️` : `${h}h${String(m).padStart(2, '0')} 🗳️`;
  }
  const saison = M.saisonActuelle();
  $('#saison').innerHTML = `🗳️ <b>Saison ${esc(saison.nom.replace('Présidentielle ', ''))}</b> : tout s’arrête et repart à zéro au <b>second tour de la présidentielle</b> (${esc(saison.date)}). <b>Encore ${Math.ceil((saison.fin - Date.now()) / 864e5)} jours</b> pour faire gagner ton camp !`;
  $('#f-duree option[value="saison"]').textContent = `🗳️ Jusqu’à la présidentielle (${saison.date})`;

  // ================= ACCUEIL =================
  const fVille = $('#f-ville');
  [...M.VILLES].sort((a, b) => a.nom.localeCompare(b.nom)).forEach(v => fVille.add(new Option(v.nom, v.nom)));
  $('#f-nom').value = store.get('mlm-nom') || '';
  const choix = Object.assign({ camp: null, lon: null, lat: null, couleur: M.COULEURS[Math.floor(Math.random() * M.COULEURS.length)], embleme: '🏛️' },
    (() => { try { return JSON.parse(store.get('mlm-choix')) || {}; } catch (e) { return {}; } })());
  $('#f-nomville').value = choix.nomVille || '';

  let maPhoto = store.get('mlm-photo') || '';
  // Camp
  function majCamp() { document.querySelectorAll('.camps button').forEach(b => b.classList.toggle('actif', b.dataset.camp === choix.camp)); }
  document.querySelectorAll('.camps button').forEach(b => b.onclick = () => { choix.camp = b.dataset.camp; majCamp(); });
  majCamp();
  // Couleur et emblème
  $('#f-couleurs').innerHTML = M.COULEURS.map(c => `<button type="button" data-c="${c}" style="background:${c}" aria-label="Couleur ${c}"></button>`).join('');
  $('#f-emblemes').innerHTML = M.EMBLEMES.map(e => `<button type="button" data-e="${e}">${e}</button>`).join('');
  function majPerso() {
    document.querySelectorAll('#f-couleurs button').forEach(b => b.classList.toggle('actif', b.dataset.c === choix.couleur));
    document.querySelectorAll('#f-emblemes button').forEach(b => b.classList.toggle('actif', b.dataset.e === choix.embleme));
    dessinerMini();
  }
  $('#f-couleurs').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { choix.couleur = b.dataset.c; majPerso(); } };
  $('#f-emblemes').onclick = e => { const b = e.target.closest('[data-e]'); if (b) { choix.embleme = b.dataset.e; majPerso(); } };
  // Mini-carte pour placer sa ville
  const ptsGeo = l => l.map(([a, b]) => M.proj(a, b).map(n => n.toFixed(1)).join(',')).join(' ');
  function dessinerMini() {
    let h = `<polygon points="${ptsGeo(M.GEO.FRANCE)}" class="terre" stroke="#7d8a5a" stroke-width="4"/><polygon points="${ptsGeo(M.GEO.CORSE)}" class="terre" stroke="#7d8a5a" stroke-width="3"/>
      ${M.GEO.FLEUVES.map(f => `<polyline points="${ptsGeo(f)}" fill="none" stroke="#7fb9e0" stroke-width="5"/>`).join('')}`;
    for (const v of M.VILLES) { const [x, y] = M.proj(v.lon, v.lat); h += `<circle cx="${x}" cy="${y}" r="6" class="commune"/>`; }
    for (const [n, lo, la] of M.GEO.REGIONS) { const [x, y] = M.proj(lo, la); h += `<text x="${x}" y="${y}" font-size="22" font-weight="800" fill="#5f6f3a" opacity=".3" text-anchor="middle">${n}</text>`; }
    if (choix.lon !== null) {
      const [x, y] = M.proj(choix.lon, choix.lat);
      const nom = $('#f-nomville').value.trim() || 'Ma ville';
      h += `<g class="repere" transform="translate(${x},${y})"><circle r="30" fill="${choix.couleur}" fill-opacity=".35" stroke="${choix.couleur}" stroke-width="5"/>${maPhoto ? `<clipPath id="mini-clip"><circle r="26"/></clipPath><image href="${maPhoto}" x="-26" y="-26" width="52" height="52" clip-path="url(#mini-clip)"/>` : `<text y="12" style="stroke:none;font-size:34px">${choix.embleme}</text>`}<text y="-42">${esc(nom)}</text></g>`;
    }
    $('#mini-carte').innerHTML = h;
  }
  $('#mini-carte').addEventListener('click', e => {
    const m = $('#mini-carte').getScreenCTM().inverse();
    const [lon, lat] = M.projInverse(m.a * e.clientX + m.e, m.d * e.clientY + m.f);
    if (!M.dansRegion(lon, lat)) { $('#accueil-msg').textContent = 'Ta ville doit être en France (pas dans la mer !).'; return; }
    $('#accueil-msg').textContent = '';
    choix.lon = lon; choix.lat = lat; fVille.value = ''; dessinerMini();
  });
  fVille.onchange = () => {
    const v = M.VILLES.find(x => x.nom === fVille.value); if (!v) return;
    choix.lon = v.lon; choix.lat = v.lat; $('#f-nomville').value = v.nom; dessinerMini();
  };
  $('#f-nomville').oninput = dessinerMini;
  majPerso();
  function majPhotoAccueil() {
    $('#f-photo-apercu').innerHTML = maPhoto ? `<img src="${maPhoto}" alt="Photo de ta ville">` : '📷';
    $('#f-photo-retirer').hidden = !maPhoto;
  }
  $('#f-photo').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { maPhoto = await preparerPhoto(f); store.set('mlm-photo', maPhoto); majPhotoAccueil(); dessinerMini(); }
    catch (err) { $('#accueil-msg').textContent = 'Impossible de lire cette image, essaie une autre photo.'; }
  };
  $('#f-photo-retirer').onclick = () => { maPhoto = ''; store.del('mlm-photo'); majPhotoAccueil(); dessinerMini(); };
  majPhotoAccueil();
  const params = new URLSearchParams(location.search);
  if (params.get('code')) { choisirMode('rejoindre'); $('#f-code').value = params.get('code').toUpperCase(); }
  const sauvegarde = (() => { try { return JSON.parse(store.get('mlm-partie')); } catch (e) { return null; } })();
  if (sauvegarde && sauvegarde.s && (!sauvegarde.s.finSaison || M.saisonFinie(sauvegarde.s))) {
    // nouvelle saison (ou partie de l'ancienne carte) : on repart à zéro
    store.del('mlm-partie');
    $('#accueil-msg').textContent = sauvegarde.s.finSaison ? '🗳️ La présidentielle est passée : nouvelle saison, tout repart à zéro !' : '';
  } else if (sauvegarde && sauvegarde.s && !sauvegarde.s.fini) {
    $('#b-reprendre').hidden = false;
    $('#b-reprendre').textContent = `♻️ Reprendre ma partie ${sauvegarde.s.code} (${Math.floor(sauvegarde.s.t / 60)} min jouées)`;
  }

  document.querySelectorAll('.onglets-accueil button').forEach(b => b.onclick = () => choisirMode(b.dataset.mode));
  function choisirMode(m) {
    document.querySelectorAll('.onglets-accueil button').forEach(b => b.classList.toggle('actif', b.dataset.mode === m));
    $('#mode-creer').hidden = m !== 'creer'; $('#mode-rejoindre').hidden = m !== 'rejoindre';
  }
  function infosJoueur() {
    const msg = t => { $('#accueil-msg').textContent = t; return null; };
    const nom = $('#f-nom').value.trim();
    if (!nom) { $('#f-nom').focus(); return msg('Entre ton nom de maire.'); }
    const nomVille = $('#f-nomville').value.trim();
    if (!nomVille) { $('#f-nomville').focus(); return msg('Donne un nom à ta ville.'); }
    if (!choix.camp) return msg('Choisis ton camp : gauche ou droite.');
    if (choix.lon === null) return msg('Touche la carte pour placer ta ville (ou choisis une vraie commune).');
    choix.nomVille = nomVille;
    store.set('mlm-nom', nom); store.set('mlm-choix', JSON.stringify(choix));
    return { id: monId, nom, camp: choix.camp, couleur: choix.couleur, embleme: choix.embleme, photo: maPhoto || null, ville: { nom: nomVille, lon: choix.lon, lat: choix.lat } };
  }
  function nouveauCode() {
    const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = '';
    for (let i = 0; i < 5; i++) c += L[Math.floor(Math.random() * L.length)];
    return c;
  }

  $('#b-creer').onclick = () => {
    const moi = infosJoueur(); if (!moi) return;
    const s = M.nouvellePartie({ code: nouveauCode(), duree: $('#f-duree').value === 'saison' ? 0 : +$('#f-duree').value });
    M.ajouterJoueur(s, moi);
    s.photos = {}; if (photoValide(moi.photo)) s.photos[moi.id] = moi.photo;
    const robots = ['Bernard', 'Josiane', 'Gérard', 'Monique', 'Patrick', 'Sylvie'];
    for (let i = 0; i < +$('#f-bots').value; i++) M.ajouterJoueur(s, { id: 'bot' + i, nom: robots[i] + ' 🤖', bot: true });
    lancerHote(s);
  };
  $('#b-reprendre').onclick = () => { lancerHote(sauvegarde.s); };
  $('#b-rejoindre').onclick = () => {
    const moi = infosJoueur(); if (!moi) return;
    const code = $('#f-code').value.trim().toUpperCase();
    if (code.length !== 5) { $('#accueil-msg').textContent = 'Le code fait 5 caractères.'; return; }
    lancerClient(code, moi);
  };

  // ================= HÔTE =================
  function lancerHote(s) {
    estHote = true; etat = s; recuA = performance.now();
    s.photos = s.photos || {}; photos = s.photos;
    const envoyerPhotos = () => hote.diffuser({ t: 'photos', p: s.photos });
    const peers = new Map(); // peerId -> joueurId
    $('#accueil-msg').textContent = 'Ouverture de la partie…';
    hote = R.heberger(s.code, {
      onPret() { $('#accueil-msg').textContent = ''; afficherJeu(); },
      onErreur(err) { $('#accueil-msg').textContent = 'Impossible d’ouvrir la partie en ligne (' + err.type + '). Vérifie ta connexion internet.'; toast('⚠️ Problème réseau : ' + err.type); },
      onMessage(peer, m) {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'join') {
          const id = String(m.id || peer).slice(0, 20);
          if (s.joueurs[id] && [...peers.values()].includes(id)) {
            for (const [p, j] of peers) if (j === id) peers.delete(p); // reconnexion : remplace l'ancien lien
          }
          peers.set(peer, id);
          const nouveau = !s.joueurs[id];
          const j = M.ajouterJoueur(s, { id, nom: String(m.nom || ''), ville: m.ville, camp: m.camp, couleur: m.couleur, embleme: m.embleme });
          j.enLigne = true;
          if (photoValide(m.photo)) s.photos[id] = m.photo;
          envoyerPhotos();
          if (!nouveau) M.action(s, id, { type: 'chat', txt: '(est de retour)' });
          hote.envoyer(peer, { t: 'bienvenue', id });
          hote.envoyer(peer, { t: 'etat', s: sansPhotos(s) });
        } else if (m.t === 'act') {
          const id = peers.get(peer); if (!id) return;
          if (m.a && m.a.type === 'photo') { if (photoValide(m.a.data)) { s.photos[id] = m.a.data; envoyerPhotos(); hote.envoyer(peer, { t: 'res', r: { ok: true, msg: '📷 Nouvelle photo pour ta ville !' } }); } return; }
          if (m.a && m.a.type === 'demande') { const r = traiterDemande(id, m.a.txt); if (r) hote.envoyer(peer, { t: 'res', r }); return; }
          const r = M.action(s, id, m.a);
          if (r && r.msg) hote.envoyer(peer, { t: 'res', r });
        }
      },
      onDeconnexion(peer) {
        const id = peers.get(peer); peers.delete(peer);
        if (id && s.joueurs[id] && ![...peers.values()].includes(id)) s.joueurs[id].enLigne = false;
      },
    });
    let dernier = performance.now(), diff = 0, sauve = 0;
    setInterval(() => {
      const now = performance.now();
      M.tick(s, Math.min((now - dernier) / 1000, 5));
      dernier = now;
      recuA = now;
      if (++diff % 2 === 0) hote.diffuser({ t: 'etat', s: sansPhotos(s) });
      if (diff % 40 === 0) envoyerPhotos(); // de temps en temps, au cas où un message se serait perdu
      if (++sauve % 20 === 0 || s.fini) store.set('mlm-partie', JSON.stringify({ s }));
      rendre();
    }, 250);
  }

  // ================= CLIENT =================
  function lancerClient(code, moi) {
    $('#accueil-msg').textContent = 'Connexion à la partie ' + code + '…';
    let premiere = true;
    client = R.rejoindre(code, {
      onOuvert() { $('#connexion').hidden = true; client.envoyer({ t: 'join', ...moi }); },
      onFerme() { $('#connexion').hidden = false; },
      onErreur(err, dejaOuvert) {
        if (err.type === 'peer-unavailable') {
          if (premiere) $('#accueil-msg').textContent = `Partie ${code} introuvable : vérifie le code, et que l’hôte a bien la page ouverte. Nouvel essai…`;
          else $('#connexion').hidden = false;
        } else $('#accueil-msg').textContent = 'Problème réseau : ' + err.type;
      },
      onMessage(m) {
        if (!m) return;
        if (m.t === 'bienvenue') monId = m.id;
        else if (m.t === 'etat') { etat = m.s; M.appliquerMods(etat); recuA = performance.now(); if (premiere && etat.joueurs[monId]) { premiere = false; afficherJeu(); } rendre(); }
        else if (m.t === 'res') toast(m.r.msg, !m.r.ok);
        else if (m.t === 'photos' && m.p && typeof m.p === 'object') { photos = {}; for (const k in m.p) if (photoValide(m.p[k])) photos[k] = m.p[k]; photosModifiees = true; rendre(true); }
      },
    });
    setTimeout(() => { if (premiere && !R.LOCAL) $('#accueil-msg').textContent += ' (ça peut prendre quelques secondes)'; }, 4000);
  }

  // ---------- L'IA du jeu (chez l'hôte) ----------
  const dernieresDemandes = {};
  let fileIA = Promise.resolve();
  function traiterDemande(id, txt) {
    const s = etat, j = s && s.joueurs[id];
    txt = String(txt || '').replace(/^\s*@?ia\b[\s,:]*/i, '').trim().slice(0, 300);
    if (!j || !txt) return { ok: false, msg: 'Écris ce que tu veux ajouter.' };
    const attente = 25 - (performance.now() - (dernieresDemandes[id] || -1e9)) / 1000;
    if (attente > 0) return { ok: false, msg: `L’IA souffle un peu : réessaie dans ${Math.ceil(attente)} s.` };
    dernieresDemandes[id] = performance.now();
    const dire = t => { s.chat.push({ id: s.prochainId++, t: Math.round(s.t), de: '🤖 IA', couleur: '#7c3aed', txt: t }); if (s.chat.length > 80) s.chat.shift(); };
    s.chat.push({ id: s.prochainId++, t: Math.round(s.t), de: j.nom, couleur: j.couleur, txt: '🤖 ' + txt });
    dire('Je réfléchis à ta demande, ' + j.nom + '… 🤔');
    fileIA = fileIA.then(async () => {
      const r = await window.IA.demander(s, j, txt);
      const fait = M.ajouterContenu(s, r, id);
      dire((r.reponse || '').slice(0, 300) || (fait.length ? 'C’est ajouté !' : 'Je n’ai rien pu ajouter.'));
      if (fait.length) s.journal.push({ id: s.prochainId++, t: Math.round(s.t), txt: `🤖 Nouveauté demandée par ${j.nom} : ${fait.join(', ')}`, pour: null });
      if (r.erreur && estHote) toast(`⚠️ IA Claude : ${r.erreur}. L’IA simple a pris le relais.`, true);
      rendre(true);
    }).catch(e => { console.warn(e); dire('Oups, je n’ai pas réussi. Réessaie !'); });
    return { ok: true, msg: '🤖 Demande envoyée à l’IA !' };
  }

  function agir(a) {
    if (a.type === 'photo') { if (estHote) { if (photoValide(a.data)) { etat.photos[monId] = a.data; photos = etat.photos; photosModifiees = true; hote.diffuser({ t: 'photos', p: etat.photos }); toast('📷 Nouvelle photo pour ta ville !'); } } else client.envoyer({ t: 'act', a }); return; }
    if (a.type === 'demande') { if (estHote) { const r = traiterDemande(monId, a.txt); if (r) toast(r.msg, !r.ok); } else client.envoyer({ t: 'act', a }); return; }
    if (estHote) { const r = M.action(etat, monId, a); if (r && r.msg) toast(r.msg, !r.ok); rendre(); }
    else client.envoyer({ t: 'act', a });
  }

  // ================= JEU =================
  function afficherJeu() {
    $('#accueil').hidden = true; $('#jeu').hidden = false;
    $('#h-code').textContent = etat.code;
    history.replaceState(null, '', location.pathname + '?code=' + etat.code + (R.LOCAL ? '&local' : ''));
    dessinerFond();
    idVu = monId;
    window.Ville.init($('#vue-ville'), { onCase: toucherCase });
    choisirVue('ville');
    requestAnimationFrame(animer);
    const moi = etat.joueurs[monId];
    if (moi && !store.get('mlm-tuto-' + etat.code + '-' + monId)) {
      $('#tuto-camp').innerHTML = `Tu joues pour <b class="camp-tag ${moi.camp}">${nomCamp(moi.camp)}</b>. Ton équipe : ${etat.ordre.map(id => etat.joueurs[id]).filter(j => j.camp === moi.camp).map(j => esc(j.nom)).join(', ')}.`;
      $('#tuto').hidden = false;
    }
  }
  $('#tuto-ok').onclick = () => { $('#tuto').hidden = true; if (etat) store.set('mlm-tuto-' + etat.code + '-' + monId, '1'); };
  $('#front').onclick = () => { choisirOnglet('attaque'); if (etat && etat.pointChaud) cibleAttaque = 'c:' + etat.pointChaud.nom; rendre(true); };

  document.querySelectorAll('.onglets button').forEach(b => b.onclick = () => choisirOnglet(b.dataset.onglet));
  function choisirOnglet(o) {
    onglet = o;
    document.querySelectorAll('.onglets button').forEach(b => b.classList.toggle('actif', b.dataset.onglet === o));
    document.querySelectorAll('.onglet').forEach(d => d.hidden = d.id !== 'o-' + o);
    if (o === 'journal') { $('#badge-chat').hidden = true; dernierChat = etat.chat.length; }
    rendre(true);
  }

  $('#b-code').onclick = async () => {
    const url = location.origin + location.pathname + '?code=' + etat.code + (R.LOCAL ? '&local' : '');
    const moi = etat.joueurs[monId];
    const txt = `🌹🔵 Gauche contre Droite : viens m’aider à conquérir la France dans « Monsieur le Maire » !${moi ? ` Je joue ${moi.camp === 'gauche' ? 'à gauche 🌹' : 'à droite 🔵'}.` : ''} Code de la partie : ${etat.code}\n${url}`;
    try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(txt); toast('Lien copié ! Envoie-le à tes potes.'); }
    catch (e) { prompt('Copie ce message pour tes potes :', txt); }
  };

  $('#chat-form').onsubmit = e => {
    e.preventDefault();
    const t = $('#chat-txt').value.trim(); if (!t) return;
    agir(/^\s*@?ia\b/i.test(t) ? { type: 'demande', txt: t } : { type: 'chat', txt: t, camp: $('#chat-canal').value === 'camp' }); $('#chat-txt').value = '';
  };
  $('#ia-form').onsubmit = e => {
    e.preventDefault();
    const t = $('#ia-txt').value.trim(); if (!t) return;
    agir({ type: 'demande', txt: t }); $('#ia-txt').value = '';
  };

  $('#panneau').addEventListener('change', async e => {
    if (!e.target.matches('[data-photo-jeu]')) return;
    const f = e.target.files[0]; if (!f) return;
    try { const d = await preparerPhoto(f); store.set('mlm-photo', d); agir({ type: 'photo', data: d }); }
    catch (err) { toast('Impossible de lire cette image.', true); }
  });
  // Ne pas redessiner l'onglet Ville pendant qu'on choisit une photo
  let choixPhotoEnCours = false;
  $('#panneau').addEventListener('click', e => { if (e.target.closest('.bouton-photo')) { choixPhotoEnCours = true; setTimeout(() => { choixPhotoEnCours = false; }, 15000); } }, true);
  window.addEventListener('focus', () => setTimeout(() => { choixPhotoEnCours = false; }, 500));

  // Clics dans les panneaux (délégation, car le contenu est redessiné souvent)
  $('#panneau').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.act === 'construire') { if (d.bat === 'mairie') agir({ type: 'construire', bat: 'mairie' }); else { choisirOutil(d.bat); toast('Touche une case verte au bord d’une route pour construire.'); } }
    else if (d.act === 'voir') { idVu = d.id; choisirVue('ville'); }
    else if (d.act === 'al-inviter') agir({ type: 'allianceInviter', cible: d.id });
    else if (d.act === 'al-oui' || d.act === 'al-non') agir({ type: 'allianceRepondre', de: d.id, oui: d.act === 'al-oui' });
    else if (d.act === 'al-quitter') { if (confirm('Quitter ton alliance ?')) agir({ type: 'allianceQuitter' }); }
    else if (d.act === 'don') agir({ type: 'don', cible: d.id, montant: +d.n });
    else if (d.act === 'outil') choisirOutil(d.outil === outil ? null : d.outil || null);
    else if (d.act === 'cle-ia' && estHote) { const v = $('#cle-ia').value.trim(); if (!v) { toast('Colle d’abord ta clé.', true); return; } window.IA.enregistrerCle(v); toast('🧠 Claude est branché !'); rendre(true); }
    else if (d.act === 'cle-ia-off' && estHote) { window.IA.enregistrerCle(''); toast('IA simple réactivée.'); rendre(true); }
    else if (d.act === 'recruter') agir({ type: 'recruter', unite: d.unite, n: +d.n });
    else if (d.act === 'impots') agir({ type: 'impots', niveau: d.niveau });
    else if (d.act === 'cible') { cibleAttaque = d.id; choisirOnglet('attaque'); }
    else if (d.act === 'envoi') {
      const moi = etat.joueurs[monId], max = moi.unites[d.unite];
      if (d.n === 'tout') envoi[d.unite] = max;
      else if (d.n === 'rien') envoi[d.unite] = 0;
      else envoi[d.unite] = Math.max(0, Math.min(max, (envoi[d.unite] || 0) + +d.n));
      rendre(true);
    } else if (d.act === 'toutes') {
      const moi = etat.joueurs[monId]; for (const k in M.UNITES) envoi[k] = d.n === 'tout' ? moi.unites[k] : 0; rendre(true);
    } else if (d.act === 'attaquer') {
      if (String(cibleAttaque).startsWith('c:')) agir({ type: 'campagne', commune: cibleAttaque.slice(2), unites: { ...envoi } });
      else agir({ type: 'attaquer', cible: cibleAttaque, unites: { ...envoi } });
      for (const k in envoi) envoi[k] = 0;
    } else if (d.act === 'bots' && estHote) {
      const n = Object.values(etat.joueurs).filter(j => j.bot).length;
      M.ajouterJoueur(etat, { id: 'bot' + Date.now(), nom: ['Bernard', 'Josiane', 'Gérard', 'Monique', 'Patrick', 'Sylvie', 'Roger', 'Ginette'][n % 8] + ' 🤖', bot: true });
      rendre(true);
    }
  });

  // ---------- Carte de France ----------
  const { FRANCE, CORSE, FLEUVES, REGIONS } = M.GEO;
  const proj = M.proj;
  const P = v => proj(v.lon, v.lat);
  const VB0 = { x: 0, y: 0, w: 1020, h: 990 };
  let vb = { ...VB0 }, vbCible = { ...VB0 }, zoomMaVille = false;
  let calqueVilles, calqueConvois, calqueCommunes;
  function dessinerFond() {
    const svg = $('#carte');
    const pts = l => l.map(([a, b]) => proj(a, b).map(n => n.toFixed(1)).join(',')).join(' ');
    svg.innerHTML = `<defs><linearGradient id="mer" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bfe1f5"/><stop offset="1" stop-color="#8fc6e8"/></linearGradient>
      <pattern id="champs" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#e7efcf"/><path d="M0 20h40M20 0v40" stroke="#dce7bd" stroke-width="1"/><circle cx="8" cy="9" r="2.5" fill="#c9dba0"/><circle cx="31" cy="30" r="3" fill="#c9dba0"/></pattern></defs>
      <rect x="-2000" y="-2000" width="5000" height="5000" fill="url(#mer)"/>
      <polygon points="${pts(FRANCE)}" class="terre"/><polygon points="${pts(CORSE)}" class="terre"/>
      ${FLEUVES.map((f, i) => `<polyline points="${pts(f)}" class="fleuve${i === 0 ? ' large' : ''}"/>`).join('')}
      ${REGIONS.map(([n, lo, la]) => { const [x, y] = proj(lo, la); return `<text x="${x}" y="${y}" class="dept">${n}</text>`; }).join('')}
      <text x="${proj(-4.6, 45.6)[0]}" y="${proj(-4.6, 45.6)[1]}" class="ocean">Océan Atlantique</text>
      <text x="${proj(5.2, 42.3)[0]}" y="${proj(5.2, 42.3)[1]}" class="ocean">Méditerranée</text>
      <text x="${proj(-0.6, 50.3)[0]}" y="${proj(-0.6, 50.3)[1]}" class="ocean">Manche</text>
      <defs id="c-photos"></defs><g id="c-liens"></g><g id="c-communes"></g><g id="c-villes"></g><g id="c-convois"></g>`;
    calqueVilles = svg.querySelector('#c-villes'); calqueCommunes = svg.querySelector('#c-communes'); calqueConvois = svg.querySelector('#c-convois');
    window.Foule.init(svg, $('#foule'), proj);
    appliquerVB();
  }
  function appliquerVB() { $('#carte').setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`); }
  function zoomSur(x, y, w) { w = Math.max(160, Math.min(VB0.w, w)); const h = w * VB0.h / VB0.w; vbCible = { x: x - w / 2, y: y - h / 2, w, h }; }

  // Boutons de zoom, molette, glisser
  $('#z-ville').onclick = () => { idVu = monId; choisirVue('ville'); };
  $('#z-region').onclick = () => { choisirVue('region'); };
  $('#z-plus').onclick = () => vue === 'ville' ? window.Ville.zoomer(1.3) : zoomSur(vbCible.x + vbCible.w / 2, vbCible.y + vbCible.h / 2, vbCible.w / 1.6);
  $('#z-moins').onclick = () => vue === 'ville' ? window.Ville.zoomer(1 / 1.3) : zoomSur(vbCible.x + vbCible.w / 2, vbCible.y + vbCible.h / 2, vbCible.w * 1.6);

  // ---------- Vue « Ma ville » ----------
  function choisirVue(v) {
    vue = v;
    $('#carte').hidden = $('#foule').hidden = v === 'ville';
    $('#vue-ville').hidden = v !== 'ville';
    $('#z-ville').classList.toggle('actif', v === 'ville'); $('#z-region').classList.toggle('actif', v !== 'ville');
    if (v !== 'ville') choisirOutil(null);
    majBarreOutils();
  }
  function choisirOutil(o) {
    outil = o;
    if (o && (vue !== 'ville' || idVu !== monId)) { idVu = monId; choisirVue('ville'); }
    majBarreOutils(); rendre(true);
  }
  function majBarreOutils() {
    const b = $('#outils');
    const moi = etat && etat.joueurs[monId], autre = etat && idVu !== monId && etat.joueurs[idVu];
    b.hidden = vue !== 'ville';
    if (vue !== 'ville' || !moi) return;
    if (autre) { b.innerHTML = `<span>👀 Ville de <b>${esc(autre.nom)}</b> : ${esc(autre.ville.nom)} ${M.campDe(autre).emoji}</span><button data-outil="moi">🏙️ Retour à ma ville</button>`; return; }
    const nom = outil === 'route' ? `🛣️ Route (${M.PRIX_ROUTE} €)` : outil === 'detruire' ? '🚜 Démolir' : outil ? `${M.infoBat(moi, outil).emoji} ${M.infoBat(moi, outil).nom} (${fmt(M.prixBatiment(outil, moi.bat[outil]))} €)` : '';
    b.innerHTML = `<button data-outil="route" class="${outil === 'route' ? 'actif' : ''}">🛣️ Route</button><button data-outil="detruire" class="${outil === 'detruire' ? 'actif' : ''}">🚜 Démolir</button>`
      + (outil ? `<span>${nom} — touche une case${outil !== 'route' && outil !== 'detruire' ? ' au bord d’une route' : ''}${M.EMPRISE[outil] ? ` (prend ${M.EMPRISE[outil]}×${M.EMPRISE[outil]} cases)` : ''}</span><button data-outil="">✋ Fini</button>` : `<span class="astuce">Choisis un bâtiment dans l’onglet 🏛️ Ville</span>`);
  }
  $('#outils').addEventListener('click', e => {
    const b = e.target.closest('[data-outil]'); if (!b) return;
    if (b.dataset.outil === 'moi') { idVu = monId; majBarreOutils(); return; }
    choisirOutil(b.dataset.outil === outil ? null : b.dataset.outil || null);
  });
  function toucherCase(x, y) {
    if (!etat || idVu !== monId) return;
    if (!outil) {
      const g = M.grilleDe(etat.joueurs[monId]); let type = g.cases[x + ',' + y];
      if (type && type[0] === '@') type = g.cases[type.slice(1)];
      if (type && type !== 'route') toast(`${M.infoBat(etat.joueurs[monId], type).emoji} ${M.infoBat(etat.joueurs[monId], type).nom}`);
      return;
    }
    if (outil === 'route') agir({ type: 'route', x, y });
    else if (outil === 'detruire') agir({ type: 'detruire', x, y });
    else agir({ type: 'construire', bat: outil, x, y });
  }
  function versCarte(cx, cy) { const m = $('#carte').getScreenCTM().inverse(); return [m.a * cx + m.e, m.d * cy + m.f]; }
  $('#carte').addEventListener('wheel', e => {
    e.preventDefault();
    const [x, y] = versCarte(e.clientX, e.clientY);
    const f = e.deltaY > 0 ? 1.25 : 0.8;
    const w = Math.max(160, Math.min(VB0.w, vbCible.w * f)), h = w * VB0.h / VB0.w;
    vbCible = { x: x - (x - vbCible.x) * w / vbCible.w, y: y - (y - vbCible.y) * h / vbCible.h, w, h };
  }, { passive: false });
  let glisse = null, aGlisse = false;
  $('#carte').addEventListener('pointerdown', e => { glisse = { x: e.clientX, y: e.clientY, vb: { ...vbCible } }; aGlisse = false; });
  window.addEventListener('pointermove', e => {
    if (!glisse) return;
    const dx = e.clientX - glisse.x, dy = e.clientY - glisse.y;
    if (Math.hypot(dx, dy) > 6) aGlisse = true;
    if (!aGlisse || vbCible.w >= VB0.w) return;
    const k = 1 / $('#carte').getScreenCTM().a;
    vbCible = { ...glisse.vb, x: glisse.vb.x - dx * k, y: glisse.vb.y - dy * k }; vb = { ...vbCible }; appliquerVB();
  });
  window.addEventListener('pointerup', () => { glisse = null; });
  $('#carte').addEventListener('click', e => {
    if (aGlisse) return;
    const co = e.target.closest('[data-commune]');
    if (co) { cibleAttaque = 'c:' + co.dataset.commune; choisirOnglet('attaque'); return; }
    const g = e.target.closest('[data-joueur]'); if (!g) return;
    const id = g.dataset.joueur;
    if (id === monId) { idVu = monId; choisirVue('ville'); return; }
    cibleAttaque = id; choisirOnglet('attaque');
  });

  function dessinerCommunes(zf) {
    if (!calqueCommunes) return;
    const pc = etat.pointChaud;
    let h = '';
    for (const c of etat.communes || []) {
      const [x, y] = P(c), k = M.campInf(c.inf), sens = c.inf < 0 ? 'gauche' : 'droite';
      const coul = Math.abs(c.inf) < 2 ? '#9ca3af' : COUL_CAMP[sens];
      const r = 13 * Math.max(0.6, zf), circ = 2 * Math.PI * (r + 3);
      const gar = M.campGarnison(etat, c), nb = c.garnison.reduce((n, g) => n + Object.values(g.unites).reduce((a, b) => a + b, 0), 0);
      const chaud = pc && pc.nom === c.nom, cible = cibleAttaque === 'c:' + c.nom;
      h += `<g class="commune-front${k ? ' prise ' + k : ''}${chaud ? ' chaud' : ''}${cible ? ' cible' : ''}" data-commune="${esc(c.nom)}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">
        ${chaud ? `<circle r="${r + 16}" class="anneau-chaud"/>` : ''}${cible ? `<circle r="${r + 9}" class="viseur"/>` : ''}
        <circle r="${r}" fill="${coul}" fill-opacity="${(0.18 + 0.6 * Math.abs(c.inf) / 100).toFixed(2)}" stroke="${coul}" stroke-width="${k ? 3 : 1.5}"/>
        <circle r="${r + 3}" class="jauge" stroke="${coul}" stroke-dasharray="${(circ * Math.abs(c.inf) / 100).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90)"/>
        <text y="${(r * 0.38).toFixed(1)}" class="drapeau-c" style="font-size:${(r * 1.05).toFixed(1)}px">${chaud ? '🔥' : k === 'gauche' ? '🌹' : k === 'droite' ? '🔵' : '🏳️'}</text>
        <text y="${(-r - 6).toFixed(1)}" class="nom-c" style="font-size:${(12 * zf + 2).toFixed(1)}px">${esc(c.nom)}</text>
        ${gar ? `<text y="${(r + 15 * zf + 4).toFixed(1)}" class="gar-c ${gar}" style="font-size:${(11 * zf + 2).toFixed(1)}px">${gar === 'gauche' ? '✊' : '👮'}${nb}</text>` : ''}
      </g>`;
    }
    calqueCommunes.innerHTML = h;
  }
  function dessinerVilles() {
    if (!calqueVilles) return;
    let html = '';
    const t = tempsEstime();
    const zf = Math.max(0.35, Math.min(1, vb.w / VB0.w));
    // motifs SVG des photos, refaits seulement quand elles changent
    if (photosModifiees) {
      photosModifiees = false;
      $('#c-photos').innerHTML = etat.ordre.map((id, i) => photos[id] ? `<pattern id="ph-${i}" width="1" height="1" patternContentUnits="objectBoundingBox"><image href="${photos[id]}" width="1" height="1" preserveAspectRatio="xMidYMid slice"/></pattern>` : '').join('');
    }
    etat.ordre.forEach((id, i) => { if (photos[id] && !document.getElementById('ph-' + i)) photosModifiees = true; });
    for (const [i, id] of etat.ordre.entries()) {
      const j = etat.joueurs[id], [x, y] = P(j.ville);
      const r = window.Foule.rayon(j);
      const moi = id === monId, cible = id === cibleAttaque;
      const prot = (j.protege || 0) > t;
      html += `<g data-joueur="${esc(id)}" class="ville${moi ? ' moi' : ''}${cible ? ' cible' : ''}${j.manifAnnoncee ? ' alerte' : ''}${j.enLigne === false && !j.bot ? ' horsligne' : ''}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">
        <ellipse rx="${r + 6}" ry="${(r + 6) * 0.82}" fill="${j.couleur}" class="zone"/>
        ${cible ? `<ellipse rx="${r + 14}" ry="${(r + 14) * 0.82}" class="viseur"/>` : ''}
        ${prot ? `<ellipse rx="${r + 10}" ry="${(r + 10) * 0.82}" class="bouclier"/>` : ''}
        <text y="5" class="mairie">${j.embleme || '🏛️'}</text>
        <text y="${-r * 0.82 - 12}" class="nom" style="font-size:${17 * zf}px">${moi ? '⭐ ' : j.bot ? '🤖 ' : ''}${esc(j.ville.nom)} ${M.campDe(j).emoji}</text>
        <text y="${-r * 0.82 - 12 + 14 * zf}" class="sous" style="font-size:${12 * zf}px">${esc(j.nom)}</text>
        ${photos[id] ? `<circle cy="${-r * 0.82 - 12 - 26 * zf}" r="${15 * zf}" fill="url(#ph-${i})" stroke="${j.couleur}" stroke-width="${3 * zf}" class="photo-ville"/>` : ''}
      </g>`;
    }
    calqueVilles.innerHTML = html;
    dessinerCommunes(zf);
  }
  function tempsEstime() {
    if (!etat) return 0;
    if (etat.fini) return etat.t;
    return etat.t + (performance.now() - recuA) / 1000 * etat.vitesse;
  }
  let dernierZoomRendu = 0;
  function animer() {
    if (etat && calqueConvois) {
      const t = tempsEstime();
      // zoom fluide
      const k = 0.18; let bouge = false;
      for (const c of ['x', 'y', 'w', 'h']) { const d = vbCible[c] - vb[c]; if (Math.abs(d) > 0.3) { vb[c] += d * k; bouge = true; } else vb[c] = vbCible[c]; }
      if (bouge) { appliquerVB(); if (performance.now() - dernierZoomRendu > 60) { dernierZoomRendu = performance.now(); dessinerVilles(); } }
      // si on suit sa ville, on suit aussi sa croissance
      let html = '';
      // liens dorés entre villes alliées
      for (const al of etat.alliances || []) {
        const v = al.membres.map(id => etat.joueurs[id]).filter(Boolean);
        for (let i = 0; i < v.length; i++) for (let k = i + 1; k < v.length; k++) {
          const [x1, y1] = P(v[i].ville), [x2, y2] = P(v[k].ville);
          html += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="lien-alliance${al.membres.includes(monId) ? ' mienne' : ''}"/>`;
        }
      }
      for (const c of etat.convois) {
        const a = etat.joueurs[c.de], b = c.commune ? M.communeDe(etat, c.commune) : etat.joueurs[c.vers]; if (!a || !b) continue;
        const [x1, y1] = P(a.ville), [x2, y2] = P(b.ville || b);
        html += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="trajet${c.renfort ? ' renfort' : !c.retour && c.vers === monId ? ' danger' : ''}" stroke="${a.couleur}"/>`;
      }
      calqueConvois.innerHTML = html;
      if (vue === 'ville') window.Ville.frame(etat, t, etat.joueurs[idVu] ? idVu : monId, outil, monId);
      else window.Foule.frame(etat, t, monId);
      const r = Math.max(0, etat.duree ? etat.duree - t : 0);
      $('#h-temps').textContent = etat.duree ? `${Math.floor(r / 60)}:${String(Math.floor(r % 60)).padStart(2, '0')}` : etat.finSaison ? compteARebours(etat.finSaison) : '∞';
    }
    requestAnimationFrame(animer);
  }

  // ---------- Panneaux ----------
  let dernierRendu = 0;
  function rendre(force) {
    if (!etat || $('#jeu').hidden) return;
    const now = performance.now();
    if (!force && now - dernierRendu < 200) return;
    dernierRendu = now;
    const moi = etat.joueurs[monId];
    if (!moi) return;
    const net = M.revenu(moi) - M.entretien(moi);
    $('#h-pastille').style.background = moi.couleur;
    if (photos[monId]) { $('#h-pastille').style.backgroundImage = `url(${photos[monId]})`; $('#h-pastille').classList.add('avec-photo'); }
    else { $('#h-pastille').style.backgroundImage = ''; $('#h-pastille').classList.remove('avec-photo'); }
    $('#h-ville').textContent = moi.ville.nom;
    $('#h-nom').textContent = moi.nom;
    $('#h-argent').textContent = fmt(moi.argent);
    $('#h-revenu').textContent = (net >= 0 ? ' +' : ' ') + net.toFixed(1) + '/s';
    $('#h-revenu').className = net >= 0 ? 'pos' : 'neg';
    $('#h-pop').textContent = fmt(moi.pop);
    $('#h-popmax').textContent = ' / ' + fmt(M.popMax(moi));
    $('#h-humeur').textContent = Math.round(moi.humeur) + (moi.humeur >= 60 ? ' 😀' : moi.humeur >= 35 ? ' 😐' : ' 😡');
    $('#h-def').textContent = fmt(M.puissanceDef(moi));

    // Le front : la jauge Gauche / Droite
    const t = tempsEstime();
    const sc = M.scoreCamps(etat), totF = Math.max(1, sc.gauche.total + sc.droite.total), pg = Math.round(100 * sc.gauche.total / totF);
    const pc = etat.pointChaud, cpc = pc && M.communeDe(etat, pc.nom);
    const tientPc = cpc && M.campInf(cpc.inf);
    $('#front').innerHTML = `<span class="fg" style="width:${pg}%"><b>🌹 ${sc.gauche.total}</b><small>${sc.gauche.communes} communes${sc.gauche.trophees ? ` · 🏆${sc.gauche.trophees}` : ''}</small></span><span class="fd" style="width:${100 - pg}%"><small>${sc.droite.trophees ? `🏆${sc.droite.trophees} · ` : ''}${sc.droite.communes} communes</small><b>${sc.droite.total} 🔵</b></span>`
      + (pc ? `<em class="pc">🔥 ${esc(pc.titre)} à <b>${esc(pc.nom)}</b> — ${Math.max(0, Math.ceil(pc.fin - t))} s · ${tientPc ? (tientPc === 'gauche' ? 'la gauche tient 🌹' : 'la droite tient 🔵') : 'personne ne tient'} <u>J’y vais !</u></em>` : '')
      + `<i class="moi-camp ${moi.camp}">${moi.camp === 'gauche' ? '🌹' : '🔵'} ${moi.bonusCamp ? `+${Math.round(moi.bonusCamp * 100)} % d’impôts` : ''}</i>`;

    // Alerte manif / attaque
    const attaques = etat.convois.filter(c => c.vers === monId && !c.retour && !c.renfort);
    const al = $('#alerte');
    if (attaques.length) {
      const c = attaques[0], a = etat.joueurs[c.de];
      al.hidden = false; al.className = 'attaque';
      al.innerHTML = `⚔️ <b>${esc(a.nom)}</b> (${esc(a.ville.nom)}) attaque ta ville ! Arrivée dans ${Math.max(0, Math.ceil(c.arrivee - t))} s — renforce ta défense !`;
    } else if (moi.manifAnnoncee) {
      const f = M.forceManif(etat, moi), d = M.puissanceDef(moi);
      al.hidden = false; al.className = d >= f * 1.2 ? 'ok' : 'manif';
      al.innerHTML = `📢 « ${esc(moi.manifAnnoncee)} » dans <b>${Math.max(0, Math.ceil(moi.prochaineManif - t))} s</b> — force ≈ ${fmt(f)} contre ta défense ${fmt(d)} ${d >= f * 1.2 ? '✅' : d >= f ? '⚠️ ça passe de justesse' : '🔥 recrute vite !'}`;
    } else al.hidden = true;

    dessinerVilles();
    majBarreOutils();
    if (onglet === 'ville' && !choixPhotoEnCours) rendreVille(moi);
    else if (onglet === 'forces') rendreForces(moi);
    else if (onglet === 'attaque') rendreAttaque(moi);
    else if (onglet === 'classement' && document.activeElement !== $('#cle-ia')) rendreClassement();
    else if (onglet === 'allies' && !(document.activeElement && document.activeElement.closest('#o-allies form'))) rendreAllies(moi);
    const nbInv = (etat.invitations || []).filter(i => i.vers === monId).length;
    $('#badge-allies').hidden = !nbInv || onglet === 'allies';
    rendreJournal();
    if (etat.chat.length > dernierChat && onglet !== 'journal') $('#badge-chat').hidden = false;

    if (etat.fini && !rendre.finMontree) {
      rendre.finMontree = true;
      $('#fin-classement').innerHTML = M.classement(etat).map((j, i) => `<li>${['🥇', '🥈', '🥉'][i] || ''} ${avatar(j.id)} <b>${esc(j.nom)}</b> ${j.camp === 'gauche' ? '🌹' : '🔵'} — ${esc(j.ville.nom)} : ${fmt(j.score)} pts</li>`).join('');
      const v = etat.vainqueur || (sc.gauche.total >= sc.droite.total ? 'gauche' : 'droite'), gagne = moi.camp === v;
      $('#fin-camp').className = 'fin-camp ' + v;
      $('#fin-camp').innerHTML = `<div class="gros-titre">${v === 'gauche' ? '🌹 LA GAUCHE GAGNE !' : '🔵 LA DROITE GAGNE !'}</div><p>${sc[v].total} à ${sc[v === 'gauche' ? 'droite' : 'gauche'].total} · ${sc[v].communes} communes · 🏆 ${sc[v].trophees} trophée(s)</p><p class="verdict">${gagne ? '🎉 Ton camp a gagné, bravo !' : '😤 Ton camp a perdu… revanche ?'}</p>`;
      $('#fin-partager').onclick = async () => {
        const txt = `${v === 'gauche' ? '🌹 La GAUCHE' : '🔵 La DROITE'} a gagné la bataille de France ${sc[v].total} à ${sc[v === 'gauche' ? 'droite' : 'gauche'].total} dans « Monsieur le Maire » ! Meilleur maire : ${M.classement(etat)[0].nom}. Revanche ? ${location.origin + location.pathname}`;
        try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch (e) { return; }
        try { await navigator.clipboard.writeText(txt); toast('Résultat copié !'); } catch (e) { prompt('Copie le résultat :', txt); }
      };
      $('#fin').hidden = false;
      if (estHote) store.del('mlm-partie');
    }
  }

  function rendreVille(moi) {
    const C = M.campDe(moi);
    let h = `<div class="entete-ville">${avatar(monId, 48) || `<span class="photo-vide">${moi.embleme || '🏛️'}</span>`}<div><b>${esc(moi.ville.nom)}</b><br><span class="camp-tag ${moi.camp}">${C.emoji} ${C.nom}</span>
      <label class="bouton-photo">📷 ${photos[monId] ? 'Changer la photo' : 'Ajouter une photo'}<input type="file" accept="image/*" data-photo-jeu hidden></label></div></div><h3>💶 Impôts locaux</h3><div class="choix">`;
    for (const k in M.IMPOTS) {
      const I = M.IMPOTS[k], hu = M.humeurImpots(moi, k);
      h += `<button data-act="impots" data-niveau="${k}" class="${moi.impots === k ? 'actif' : ''}">${I.nom}<small>×${I.mult} · humeur ${hu >= 0 ? '+' : ''}${hu}</small></button>`;
    }
    h += `</div><p class="petit">Revenus ${M.revenu(moi).toFixed(1)} €/s − entretien des troupes ${M.entretien(moi).toFixed(1)} €/s</p>
      <h3>🏗️ Construire</h3><p class="petit">Choisis un bâtiment puis touche une case au bord d’une route dans ta ville. 🛣️ Les routes coûtent ${M.PRIX_ROUTE} €.</p>
      <div class="choix"><button data-act="outil" data-outil="route" class="${outil === 'route' ? 'actif' : ''}">🛣️ Route</button><button data-act="outil" data-outil="detruire" class="${outil === 'detruire' ? 'actif' : ''}">🚜 Démolir</button></div><div class="liste">`;
    for (const k in M.BATIMENTS) {
      if (!M.autoriseCamp(moi, M.BATIMENTS[k])) continue;
      const B = M.infoBat(moi, k), n = moi.bat[k] || 0, p = M.prixBatiment(k, n);
      const lim = M.maxBatiment(moi, k), max = n >= B.max, bloque = !max && n >= lim;
      const niv = k === 'mairie' ? `niv. ${n}` : `× ${n}`;
      const label = max ? 'Max' : bloque ? '🔒 Mairie' : k === 'mairie' ? '⬆️ ' + fmt(p) + ' €' : (outil === k ? '✋ ' : '🔨 ') + fmt(p) + ' €';
      h += `<div class="ligne${outil === k ? ' moi' : ''}"><div class="ico">${esc(B.emoji)}</div><div class="txt"><b>${esc(B.nom)}</b> <span class="niv">${niv}</span>${B.ia ? ' <span class="tag-ia">🤖 IA</span>' : ''}<small>${esc(B.desc)}</small></div>
        <button data-act="${outil === k ? 'outil' : 'construire'}" data-bat="${k}" data-outil="" ${max || bloque || (moi.argent < p && outil !== k) ? 'disabled' : ''}>${label}</button></div>`;
    }
    $('#o-ville').innerHTML = h + '</div>';
  }

  function rendreForces(moi) {
    let h = `<p class="petit">Défense totale : <b>${fmt(M.puissanceDef(moi))}</b> (bonus ${M.infoBat(moi, 'commissariat').nom.toLowerCase()} + barricades : +${Math.round((0.1 * moi.bat.commissariat + 0.15 * moi.bat.barricades) * 100)} %). Prochaine attaque ${M.campDe(moi).de} : force ≈ ${fmt(M.forceManif(etat, moi))}.</p><div class="liste">`;
    for (const k in M.UNITES) {
      if (!M.autoriseCamp(moi, M.UNITES[k])) continue;
      const U = M.infoUnite(moi, k);
      const ok = !U.req || moi.bat[U.req[0]] >= U.req[1];
      h += `<div class="ligne${ok ? '' : ' verrou'}"><div class="ico">${esc(U.emoji)}</div><div class="txt"><b>${esc(U.nom)}</b> <span class="niv">× ${moi.unites[k] || 0}</span>${U.ia ? ' <span class="tag-ia">🤖 IA</span>' : ''}
        <small>⚔️ ${U.atk} · 🛡️ ${U.def} · ${fmt(U.prix)} € · entretien ${U.entretien} €/s${ok ? '' : ` · 🔒 ${U.req[1]} × ${M.infoBat(moi, U.req[0]).nom}`}</small></div>
        <div class="btns"><button data-act="recruter" data-unite="${k}" data-n="1" ${!ok || moi.argent < U.prix ? 'disabled' : ''}>+1</button><button data-act="recruter" data-unite="${k}" data-n="5" ${!ok || moi.argent < U.prix * 5 ? 'disabled' : ''}>+5</button></div></div>`;
    }
    h += '</div>';
    const miens = etat.convois.filter(c => c.de === monId);
    if (miens.length) {
      h += '<h3>🚚 Troupes en déplacement</h3>';
      for (const c of miens) h += `<p class="petit">${c.renfort ? '🤝 Renforts vers' : c.retour ? '🏠 Retour de' : c.commune ? '🚩 En route vers' : '⚔️ En route vers'} ${esc(c.commune || (etat.joueurs[c.vers] ? etat.joueurs[c.vers].ville.nom : '?'))} : ${resumeUnites(c.unites, moi)} (${Math.max(0, Math.ceil(c.arrivee - tempsEstime()))} s)</p>`;
    }
    const garnisons = (etat.communes || []).flatMap(c => c.garnison.filter(g => g.de === monId).map(g => ({ c, g })));
    if (garnisons.length) {
      h += '<h3>🚩 En campagne</h3>';
      for (const { c, g } of garnisons) h += `<p class="petit">🚩 ${esc(c.nom)} : ${resumeUnites(g.unites, moi)} — encore ${Math.max(0, Math.ceil(g.fin - tempsEstime()))} s (${Math.round(Math.abs(c.inf))} % ${c.inf < 0 ? 'à gauche' : 'à droite'})</p>`;
    }
    $('#o-forces').innerHTML = h;
  }
  function resumeUnites(u, j) { return Object.keys(u).filter(k => u[k] > 0).map(k => `${M.infoUnite(j, k).emoji}×${u[k]}`).join(' ') || '—'; }

  function rendreAttaque(moi) {
    const t = tempsEstime();
    const sens = moi.camp === 'gauche' ? -1 : 1, pc = etat.pointChaud;
    let h = `<p class="petit">🎯 Fais basculer les communes ${moi.camp === 'gauche' ? 'à gauche 🌹' : 'à droite 🔵'} : envoie des troupes, elles y restent ${M.DUREE_GARNISON} s et font pencher la commune. Si le camp d’en face y est, c’est la bataille !</p>`;
    // --- Communes du front ---
    const communes = [...(etat.communes || [])].map(c => ({ c, km: M.distanceKm(moi.ville, c) }));
    communes.sort((a, b) => (pc && b.c.nom === pc.nom) - (pc && a.c.nom === pc.nom) || a.km - b.km);
    h += `<h3>🚩 Conquérir une commune</h3><div class="cibles communes">`;
    for (const { c, km } of communes) {
      const k = M.campInf(c.inf), gar = M.campGarnison(etat, c), pct = Math.round(Math.abs(c.inf));
      const etatTxt = k ? `${k === 'gauche' ? '🌹 à gauche' : '🔵 à droite'} (${pct} %)` : pct >= 2 ? `penche ${c.inf < 0 ? 'à gauche' : 'à droite'} (${pct} %)` : 'neutre';
      const mien = c.garnison.some(g => g.de === monId);
      h += `<button data-act="cible" data-id="c:${esc(c.nom)}" class="${cibleAttaque === 'c:' + c.nom ? 'actif' : ''}${k ? ' tenue-' + k : ''}${pc && pc.nom === c.nom ? ' chaud' : ''}">${pc && pc.nom === c.nom ? '🔥 ' : ''}${esc(c.nom)}<small>${etatTxt} · ${Math.round(km)} km${gar ? ` · ${gar === moi.camp ? (mien ? '🚩 tes troupes y sont' : '🚩 ton camp y est') : '⚔️ ennemis sur place'}` : ''}</small><span class="mini-jauge" style="--p:${(50 - c.inf / 2).toFixed(0)}%"></span></button>`;
    }
    if (!communes.length) h += '<p class="petit">Toutes les communes sont prises par des joueurs !</p>';
    h += '</div>';
    // --- Maires ---
    if (t < etat.treve) h += `<p class="info">🕊️ Trêve républicaine : les attaques contre les villes des maires seront possibles dans <b>${Math.ceil(etat.treve - t)} s</b>. Les communes, c’est tout de suite !</p>`;
    h += '<h3>⚔️ Attaquer un maire</h3><div class="cibles">';
    const autres = etat.ordre.filter(id => id !== monId).map(id => etat.joueurs[id]);
    autres.sort((a, b) => (a.camp === moi.camp) - (b.camp === moi.camp));
    if (!autres.length) h += '<p class="petit">Personne d’autre pour l’instant. Partage le code de la partie à tes potes !</p>';
    for (const j of autres) {
      const km = Math.round(M.distanceKm(moi.ville, j.ville));
      const prot = (j.protege || 0) > t;
      const allie = M.sontAllies(etat, monId, j.id);
      h += `<button data-act="cible" data-id="${esc(j.id)}" class="${cibleAttaque === j.id ? 'actif' : ''}${allie ? ' allie' : ''}" ${allie ? 'disabled title="Ton allié"' : ''}>${allie ? '🤝 ' : ''}${avatar(j.id, 26) || `<i style="background:${j.couleur}"></i>`}${esc(j.ville.nom)} ${M.campDe(j).emoji}<small>${esc(j.nom)} · ${km} km · 🛡️≈${fmt(arrondir(M.puissanceDef(j)))}${prot ? ' · protégée' : ''}${j.camp === moi.camp ? ' · ton camp' : ''}</small></button>`;
    }
    h += '</div>';
    // --- Troupes à envoyer ---
    const estCommune = String(cibleAttaque || '').startsWith('c:');
    const com = estCommune ? M.communeDe(etat, cibleAttaque.slice(2)) : null;
    let cible = estCommune ? null : etat.joueurs[cibleAttaque];
    if (cible && M.sontAllies(etat, monId, cible.id)) { h += `<p class="info">🤝 ${esc(cible.ville.nom)} est ton allié : pas question de l’attaquer !</p>`; cible = null; }
    if (com || (cible && cible.id !== monId)) {
      const nomC = com ? com.nom : cible.ville.nom;
      const lignes = [];
      let atk = 0, garde = 0, envoye = {};
      for (const k in M.UNITES) {
        const U = M.infoUnite(moi, k);
        if (envoi[k] > moi.unites[k]) envoi[k] = moi.unites[k];
        const n = envoi[k] || 0; atk += n * U.atk; if (n) envoye[k] = n;
        garde += (moi.unites[k] - n) * U.def;
        if (!moi.unites[k]) continue;
        lignes.push(`<div class="ligne"><div class="ico">${U.emoji}</div><div class="txt"><b>${U.nom}</b> <span class="niv">${n} / ${moi.unites[k]}</span><small>⚔️ ${U.atk} · 🛡️ ${U.def}</small></div>
          <div class="btns"><button data-act="envoi" data-unite="${k}" data-n="rien">0</button><button data-act="envoi" data-unite="${k}" data-n="-1">−</button><button data-act="envoi" data-unite="${k}" data-n="1">+</button><button data-act="envoi" data-unite="${k}" data-n="tout">Tout</button></div></div>`);
      }
      garde *= 1 + 0.1 * moi.bat.commissariat + 0.15 * moi.bat.barricades;
      if (cible) h += `<button class="secondaire" data-act="voir" data-id="${esc(cible.id)}">👀 Voir la ville de ${esc(cible.nom)}</button>`;
      h += `<h3>${com ? '🚩 Partir en campagne à' : '⚔️ Troupes à envoyer sur'} ${esc(nomC)}</h3><div class="liste">${lignes.join('') || '<p class="petit">Tu n’as aucune troupe : recrute dans l’onglet 👮 Forces.</p>'}</div>
        <div class="choix"><button data-act="toutes" data-n="tout">Toute l’armée</button><button data-act="toutes" data-n="rien">Personne</button></div>`;
      const trajet = Math.round(M.dureeTrajet(moi.ville, com || cible.ville));
      if (com) {
        const gar = M.campGarnison(etat, com), ennemi = gar && gar !== moi.camp;
        const dg = ennemi ? M.defGarnison(etat, com) * 1.1 : 0;
        const vit = M.vitesseInf(M.pression(envoye), pc && pc.nom === com.nom);
        const chance = !ennemi ? '' : atk > dg * 1.15 ? ' — 🟢 tu devrais les chasser' : atk > dg * 0.9 ? ' — 🟡 bataille serrée' : ' — 🔴 tu vas te faire repousser';
        const reste = moi.camp === 'gauche' ? (com.inf + M.SEUIL_PRISE) : (M.SEUIL_PRISE - com.inf);
        h += `<p class="bilan">${ennemi ? `⚔️ Le camp d’en face tient la place : ta force <b>${fmt(atk)}</b> contre leur garnison ≈ <b>🛡️ ${fmt(arrondir(dg))}</b>${chance}<br>` : ''}
          ${nbEnvoi(envoye) ? `🚩 Une fois sur place : <b>+${vit.toFixed(1)} %/s</b> pour ton camp pendant ${M.DUREE_GARNISON} s${reste > 0 ? ` (il faut ${Math.ceil(reste)} % pour la faire basculer)` : ' (elle est déjà à toi : tu la renforces)'}.` : 'Choisis qui envoyer.'}<br>
          <small>Il te restera 🛡️ ${fmt(garde)} pour défendre ${esc(moi.ville.nom)}${garde < M.forceManif(etat, moi) ? ' <b class="neg">⚠️ pas assez si une manif arrive !</b>' : ''}. Trajet : ${trajet} s.</small></p>
          <button class="gros bleu-camp ${moi.camp}" data-act="attaquer" ${!nbEnvoi(envoye) ? 'disabled' : ''}>🚩 En campagne à ${esc(com.nom)} !</button>`;
      } else {
        const brut = atk, ideo = cible.camp !== moi.camp;
        if (ideo) atk *= M.BONUS_IDEOLOGIE;
        const defCible = M.puissanceDef(cible);
        const chance = atk > defCible * 1.15 ? '🟢 Bonnes chances' : atk > defCible * 0.9 ? '🟡 Ça se joue à pile ou face' : '🔴 Tu vas te faire repousser';
        h += `<p class="bilan">Ton attaque : <b>⚔️ ${fmt(atk)}</b>${ideo && brut ? ` <small class="inline">(dont +20 % : ${esc(cible.ville.nom)} est de ${M.campDe(cible).nom.toLowerCase()} !)</small>` : ''} contre leur défense ≈ <b>🛡️ ${fmt(arrondir(defCible))}</b> — ${atk ? chance : '…'}<br>
          <small>Il te restera 🛡️ ${fmt(garde)} pour défendre ${esc(moi.ville.nom)}. Trajet : ${trajet} s.</small></p>
          <button class="gros rouge" data-act="attaquer" ${!atk || t < etat.treve ? 'disabled' : ''}>⚔️ À l’assaut de ${esc(cible.ville.nom)} !</button>`;
      }
    } else h += '<p class="petit">👆 Touche une commune ou une ville (ici ou sur la carte 🗺️ France).</p>';
    $('#o-attaque').innerHTML = h;
  }
  const nbEnvoi = u => Object.values(u).reduce((a, b) => a + b, 0);
  // ---------- Onglet Alliés ----------
  function rendreAllies(moi) {
    const al = M.allianceDe(etat, monId), C = M.campDe(moi);
    const recues = (etat.invitations || []).filter(i => i.vers === monId && etat.joueurs[i.de]);
    let h = `<p class="petit">Allie-toi avec des villes <b>de ton camp</b> (${C.emoji} ${C.nom}), ${M.TAILLE_ALLIANCE} au maximum. Entre alliés : pas d’attaque, <b>renforts automatiques</b> (chacun envoie ${Math.round(M.PART_RENFORT * 100)} % de sa défense quand un allié se fait attaquer ou manifester dessus), dons d’argent et chat secret.</p>`;
    if (recues.length) {
      h += '<h3>📩 Propositions reçues</h3><div class="liste">';
      for (const i of recues) { const j = etat.joueurs[i.de]; h += `<div class="ligne moi"><div class="ico">${avatar(j.id, 32) || '🤝'}</div><div class="txt"><b>${esc(j.ville.nom)}</b> ${esc(j.nom)}<small>te propose une alliance${M.allianceDe(etat, j.id) ? ` (rejoindre « ${esc(M.allianceDe(etat, j.id).nom)} »)` : ''}</small></div><div class="btns"><button data-act="al-oui" data-id="${esc(j.id)}">✅ Oui</button><button data-act="al-non" data-id="${esc(j.id)}" class="secondaire">Non</button></div></div>`; }
      h += '</div>';
    }
    if (al) {
      h += `<h3>🤝 Mon alliance</h3><form id="al-nom-form" class="choix"><input id="al-nom" maxlength="40" value="${esc(al.nom)}"><button>Renommer</button></form><div class="liste">`;
      for (const id of al.membres) {
        const j = etat.joueurs[id]; if (!j) continue;
        h += `<div class="ligne${id === monId ? ' moi' : ''}"><div class="ico">${avatar(id, 32) || esc(j.embleme || '🏛️')}</div><div class="txt"><b>${esc(j.ville.nom)}</b> ${esc(j.nom)}<small>🛡️ ${fmt(M.puissanceDef(j))} · 👥 ${fmt(j.pop)} · 💶 ${fmt(j.argent)}${j.manifAnnoncee ? ' · 📢 manif en approche !' : ''}</small></div>`
          + (id === monId ? '' : `<div class="btns"><button data-act="don" data-id="${esc(id)}" data-n="100">💝 100 €</button><button data-act="don" data-id="${esc(id)}" data-n="500">💝 500 €</button><button data-act="voir" data-id="${esc(id)}" class="secondaire">👀</button></div>`) + '</div>';
      }
      h += `</div><form id="al-chat-form" class="choix"><input id="al-chat" maxlength="200" placeholder="Message secret à l’alliance…" autocomplete="off"><button>🤫 Envoyer</button></form>
        <button class="secondaire" data-act="al-quitter">💔 Quitter l’alliance</button>`;
    }
    const possibles = etat.ordre.map(id => etat.joueurs[id]).filter(j => j.id !== monId && j.camp === moi.camp && !M.sontAllies(etat, monId, j.id));
    h += `<h3>✉️ Proposer une alliance</h3>`;
    if (!possibles.length) h += `<p class="petit">Aucune autre ville ${C.nom.toLowerCase() === 'gauche' ? 'de gauche' : 'de droite'} à inviter pour l’instant.</p>`;
    else {
      h += '<div class="liste">';
      for (const j of possibles) {
        const sienne = M.allianceDe(etat, j.id), deja = (etat.invitations || []).some(i => i.de === monId && i.vers === j.id);
        const impossible = (al && sienne) || ((al || sienne) && (al || sienne).membres.length >= M.TAILLE_ALLIANCE);
        h += `<div class="ligne"><div class="ico">${avatar(j.id, 32) || esc(j.embleme || '🏛️')}</div><div class="txt"><b>${esc(j.ville.nom)}</b> ${esc(j.nom)}${j.bot ? ' 🤖' : ''}<small>${sienne ? `déjà dans « ${esc(sienne.nom)} » (${sienne.membres.length}/${M.TAILLE_ALLIANCE})` : 'sans alliance'}</small></div>
          <button data-act="al-inviter" data-id="${esc(j.id)}" ${deja || impossible ? 'disabled' : ''}>${deja ? '⏳ Envoyée' : impossible ? '—' : '🤝 Proposer'}</button></div>`;
      }
      h += '</div>';
    }
    $('#o-allies').innerHTML = h;
  }
  $('#o-allies').addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.id === 'al-nom-form') { agir({ type: 'allianceNom', nom: $('#al-nom').value }); $('#al-nom').blur(); }
    if (e.target.id === 'al-chat-form') { const t = $('#al-chat').value.trim(); if (t) agir({ type: 'chat', txt: t, alliance: true }); $('#al-chat').value = ''; $('#al-chat').blur(); toast('🤫 Message envoyé à ton alliance (onglet IA & Infos).'); }
  });

  const arrondir = n => n < 50 ? Math.round(n / 5) * 5 : Math.round(n / 25) * 25;

  function rendreClassement() {
    const t = tempsEstime();
    const cl = M.classement(etat);
    const tot = { gauche: 0, droite: 0 }, nb = { gauche: 0, droite: 0 };
    cl.forEach(j => { const c = j.camp === 'gauche' ? 'gauche' : 'droite'; tot[c] += j.score; nb[c]++; });
    const pc = Math.round(100 * tot.gauche / Math.max(1, tot.gauche + tot.droite));
    let h = `<h3>🌹 Gauche contre Droite 🔵</h3>
      <div class="duel"><div class="g" style="width:${pc}%">🌹 ${fmt(tot.gauche)}</div><div class="d" style="width:${100 - pc}%">${fmt(tot.droite)} 🔵</div></div>
      <p class="petit">${nb.gauche} ville(s) de gauche, ${nb.droite} ville(s) de droite</p>`;
    if ((etat.alliances || []).length) {
      const als = etat.alliances.map(al => ({ al, score: al.membres.reduce((t, id) => t + (cl.find(j => j.id === id) || { score: 0 }).score, 0) })).sort((a, b) => b.score - a.score);
      h += `<h3>🤝 Alliances</h3><div class="liste">` + als.map(({ al, score }) => `<div class="ligne${al.membres.includes(monId) ? ' moi' : ''}"><div class="ico">${al.camp === 'gauche' ? '🌹' : '🔵'}</div><div class="txt"><b>${esc(al.nom)}</b><small>${al.membres.map(id => etat.joueurs[id] ? esc(etat.joueurs[id].ville.nom) : '').join(' · ')}</small></div><div class="score">${fmt(score)}</div></div>`).join('') + '</div>';
    }
    h += `<h3>🏆 Classement des maires</h3><div class="liste">`;
    cl.forEach((j, i) => {
      h += `<div class="ligne${j.id === monId ? ' moi' : ''}"><div class="ico">${['🥇', '🥈', '🥉'][i] || (i + 1) + '.'}</div>
        <div class="txt"><b>${avatar(j.id) || `<i class="pastille" style="background:${j.couleur}"></i>`}${j.embleme || ''} ${esc(j.ville.nom)}</b> <span class="camp-tag ${j.camp || 'droite'}">${M.campDe(j).emoji} ${M.campDe(j).nom}</span>${M.allianceDe(etat, j.id) ? ` <span class="tag-alliance">🤝 ${esc(M.allianceDe(etat, j.id).nom)}</span>` : ''} ${esc(j.nom)}${j.enLigne === false && !j.bot ? ' <small class="inline">(déconnecté)</small>' : ''}
        <small>👥 ${fmt(j.pop)} · ✅ ${j.stats.manifsGagnees} attaques repoussées · 🔥 ${j.stats.manifsPerdues} perdues · ⚔️ ${j.stats.victoires} victoires · 💰 ${fmt(j.stats.pille)} € pillés${(j.protege || 0) > t ? ' · 🛡️ protégée' : ''}</small></div>
        <div class="score">${fmt(j.score)}</div></div>`;
    });
    h += '</div>';
    if (estHote) h += `<p class="petit">Tu es l’hôte : garde cette page ouverte. Code : <b>${etat.code}</b></p><button class="secondaire" data-act="bots">🤖 Ajouter un maire robot</button>
      <div class="cle-ia"><h3>🧠 Le cerveau de l’IA</h3>
      <p class="petit">${window.IA.cle() ? '✅ <b>Claude est branché</b> : l’IA invente vraiment ce que les potes demandent.' : '⚙️ IA simple intégrée (sans clé) : elle comprend les demandes courantes. Pour une IA vraiment maligne, colle une clé API Claude (console.anthropic.com).'}</p>
      <p class="petit">La clé reste <b>uniquement sur cet appareil</b> (jamais envoyée aux potes). Chaque demande coûte quelques centimes sur ton compte Anthropic.</p>
      <div class="choix"><input id="cle-ia" type="password" placeholder="sk-ant-…" autocomplete="off" value=""><button data-act="cle-ia">${window.IA.cle() ? 'Changer' : 'Brancher'}</button>${window.IA.cle() ? '<button data-act="cle-ia-off" class="secondaire">Débrancher</button>' : ''}</div></div>`;
    $('#o-classement').innerHTML = h;
  }

  let dernierIdVu = null;
  function rendreJournal() {
    const moi = etat.joueurs[monId];
    const lignes = etat.journal.filter(l => !l.pour || l.pour === monId);
    const maxId = etat.journal.reduce((m, l) => Math.max(m, l.id || 0), 0);
    if (dernierIdVu !== null) {
      for (const l of etat.journal) {
        if (l.id <= dernierIdVu) continue;
        const pourMoi = l.pour === monId || (!l.pour && l.txt.includes(moi.ville.nom) && !l.txt.startsWith('✅') && !l.txt.startsWith('🔥'));
        if (pourMoi) toast(l.txt, /^(🔥|💸)/.test(l.txt) || (l.txt.startsWith('🏴') && l.txt.includes('pris ' + moi.ville.nom)));
        else if (!l.pour && (/^(🔥 POINT CHAUD|🏆)/.test(l.txt) || (/^(🚩|⚔️ Bataille|🛡️ Bataille)/.test(l.txt) && l.txt.includes(moi.nom)))) toast(l.txt, false, true);
      }
    }
    dernierIdVu = maxId;
    if (onglet !== 'journal') return;
    const tous = [...lignes.map(l => ({ t: l.t, id: l.id || 0, h: `<p>${esc(l.txt)}</p>` })), ...etat.chat.filter(c => !c.pour || c.pour.includes(monId)).map(c => ({ t: c.t, id: c.id || 0, h: `<p class="chat${c.pour ? ' secret' : ''}${c.camp ? ' camp-' + c.camp : ''}"><b style="color:${c.couleur}">${c.camp ? '🚩 ' : c.pour ? '🤝 ' : ''}${esc(c.de)} :</b> ${esc(c.txt)}</p>` }))];
    tous.sort((a, b) => b.t - a.t || b.id - a.id);
    const el = $('#journal');
    el.innerHTML = tous.slice(0, 80).map(x => `<div><span class="heure">${Math.floor(x.t / 60)}:${String(x.t % 60).padStart(2, '0')}</span>${x.h}</div>`).join('');
    dernierChat = etat.chat.length;
  }

  // ---------- Petits messages ----------
  function toast(txt, mauvais, front) {
    const d = document.createElement('div');
    d.className = 'toast' + (mauvais ? ' mauvais' : '') + (front ? ' front' : '');
    d.textContent = txt;
    $('#toasts').appendChild(d);
    setTimeout(() => d.classList.add('part'), 3800);
    setTimeout(() => d.remove(), 4300);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  }
})();
