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
  const envoi = {};           // troupes choisies pour l'attaque
  let dernierChat = 0;

  // ================= ACCUEIL =================
  const fVille = $('#f-ville');
  [...M.VILLES].sort((a, b) => a.nom.localeCompare(b.nom)).forEach(v => fVille.add(new Option(v.nom, v.nom)));
  $('#f-nom').value = store.get('mlm-nom') || '';
  fVille.value = store.get('mlm-ville') || 'Paris';
  const params = new URLSearchParams(location.search);
  if (params.get('code')) { choisirMode('rejoindre'); $('#f-code').value = params.get('code').toUpperCase(); }
  const sauvegarde = (() => { try { return JSON.parse(store.get('mlm-partie')); } catch (e) { return null; } })();
  if (sauvegarde && sauvegarde.s && !sauvegarde.s.fini) {
    $('#b-reprendre').hidden = false;
    $('#b-reprendre').textContent = `♻️ Reprendre ma partie ${sauvegarde.s.code} (${Math.floor(sauvegarde.s.t / 60)} min jouées)`;
  }

  document.querySelectorAll('.onglets-accueil button').forEach(b => b.onclick = () => choisirMode(b.dataset.mode));
  function choisirMode(m) {
    document.querySelectorAll('.onglets-accueil button').forEach(b => b.classList.toggle('actif', b.dataset.mode === m));
    $('#mode-creer').hidden = m !== 'creer'; $('#mode-rejoindre').hidden = m !== 'rejoindre';
  }
  function infosJoueur() {
    const nom = $('#f-nom').value.trim();
    if (!nom) { $('#accueil-msg').textContent = 'Entre ton nom de maire.'; $('#f-nom').focus(); return null; }
    store.set('mlm-nom', nom); store.set('mlm-ville', fVille.value);
    return { id: monId, nom, ville: fVille.value };
  }
  function nouveauCode() {
    const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = '';
    for (let i = 0; i < 5; i++) c += L[Math.floor(Math.random() * L.length)];
    return c;
  }

  $('#b-creer').onclick = () => {
    const moi = infosJoueur(); if (!moi) return;
    const s = M.nouvellePartie({ code: nouveauCode(), duree: +$('#f-duree').value });
    M.ajouterJoueur(s, moi);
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
          const j = M.ajouterJoueur(s, { id, nom: String(m.nom || ''), ville: String(m.ville || '') });
          j.enLigne = true;
          if (!nouveau) M.action(s, id, { type: 'chat', txt: '(est de retour)' });
          hote.envoyer(peer, { t: 'bienvenue', id });
          hote.envoyer(peer, { t: 'etat', s });
        } else if (m.t === 'act') {
          const id = peers.get(peer); if (!id) return;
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
      if (++diff % 2 === 0) hote.diffuser({ t: 'etat', s });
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
        else if (m.t === 'etat') { etat = m.s; recuA = performance.now(); if (premiere) { premiere = false; afficherJeu(); } rendre(); }
        else if (m.t === 'res') toast(m.r.msg, !m.r.ok);
      },
    });
    setTimeout(() => { if (premiere && !R.LOCAL) $('#accueil-msg').textContent += ' (ça peut prendre quelques secondes)'; }, 4000);
  }

  function agir(a) {
    if (estHote) { const r = M.action(etat, monId, a); if (r && r.msg) toast(r.msg, !r.ok); rendre(); }
    else client.envoyer({ t: 'act', a });
  }

  // ================= JEU =================
  function afficherJeu() {
    $('#accueil').hidden = true; $('#jeu').hidden = false;
    $('#h-code').textContent = etat.code;
    history.replaceState(null, '', location.pathname + '?code=' + etat.code + (R.LOCAL ? '&local' : ''));
    dessinerFond();
    requestAnimationFrame(animer);
  }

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
    const txt = `🏛️ Viens jouer à « Monsieur le Maire » avec moi ! Code de la partie : ${etat.code}\n${url}`;
    try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(txt); toast('Lien copié ! Envoie-le à tes potes.'); }
    catch (e) { prompt('Copie ce message pour tes potes :', txt); }
  };

  $('#chat-form').onsubmit = e => {
    e.preventDefault();
    const t = $('#chat-txt').value.trim(); if (!t) return;
    agir({ type: 'chat', txt: t }); $('#chat-txt').value = '';
  };

  // Clics dans les panneaux (délégation, car le contenu est redessiné souvent)
  $('#panneau').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.act === 'construire') agir({ type: 'construire', bat: d.bat });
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
      agir({ type: 'attaquer', cible: cibleAttaque, unites: { ...envoi } });
      for (const k in envoi) envoi[k] = 0;
    } else if (d.act === 'bots' && estHote) {
      const n = Object.values(etat.joueurs).filter(j => j.bot).length;
      M.ajouterJoueur(etat, { id: 'bot' + Date.now(), nom: ['Bernard', 'Josiane', 'Gérard', 'Monique', 'Patrick', 'Sylvie', 'Roger', 'Ginette'][n % 8] + ' 🤖', bot: true });
      rendre(true);
    }
  });

  // ---------- Carte ----------
  const FRANCE = [[2.55,51.08],[1.85,50.95],[1.6,50.7],[1.55,50.2],[1.4,50.06],[0.6,49.86],[0.1,49.55],[0.25,49.4],[-0.2,49.3],[-1.1,49.38],[-1.27,49.67],[-1.94,49.72],[-1.6,48.84],[-1.5,48.64],[-2.0,48.65],[-2.7,48.5],[-3.0,48.8],[-4.0,48.72],[-4.78,48.5],[-4.78,48.33],[-4.5,48.2],[-4.73,48.04],[-4.37,47.8],[-3.37,47.7],[-3.12,47.48],[-2.5,47.5],[-2.2,47.27],[-2.25,47.0],[-1.78,46.5],[-1.15,46.15],[-1.2,45.8],[-1.05,45.6],[-1.25,45.0],[-1.25,44.65],[-1.35,44.0],[-1.56,43.48],[-1.78,43.36],[-1.3,43.1],[-0.7,42.95],[0.0,42.7],[0.7,42.85],[1.45,42.6],[2.0,42.4],[3.17,42.43],[3.05,42.7],[3.05,42.9],[3.2,43.2],[3.7,43.4],[4.0,43.55],[4.6,43.4],[5.0,43.35],[5.35,43.25],[5.95,43.1],[6.65,43.2],[7.0,43.55],[7.27,43.7],[7.5,43.78],[7.65,44.15],[6.9,44.4],[7.0,44.9],[6.6,45.1],[7.1,45.25],[6.8,45.8],[7.0,45.95],[6.8,46.4],[6.2,46.3],[6.1,46.15],[5.95,46.2],[6.1,46.6],[6.45,46.9],[7.0,47.35],[7.55,47.55],[7.6,48.1],[7.8,48.6],[8.2,48.97],[7.6,49.05],[6.75,49.2],[6.4,49.47],[5.8,49.55],[5.3,49.65],[4.85,49.8],[4.85,50.15],[4.2,49.95],[4.15,50.3],[3.7,50.35],[3.2,50.75],[2.6,50.82]];
  const CORSE = [[9.4,43.0],[9.55,42.6],[9.4,41.95],[9.25,41.4],[8.8,41.55],[8.6,41.9],[8.55,42.35],[8.75,42.6],[9.3,42.7]];
  const proj = (lon, lat) => [(lon + 5.3) * 68.8 + 18, (51.4 - lat) * 100 + 15];
  const P = v => proj(v.lon, v.lat);
  const svgNS = 'http://www.w3.org/2000/svg';
  let calqueVilles, calqueConvois;
  function dessinerFond() {
    const svg = $('#carte'); svg.innerHTML = '';
    const pts = l => l.map(([a, b]) => proj(a, b).map(n => n.toFixed(1)).join(',')).join(' ');
    svg.innerHTML = `<defs><linearGradient id="mer" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cfe8f7"/><stop offset="1" stop-color="#a9d3ee"/></linearGradient></defs>
      <rect x="0" y="0" width="1100" height="1100" fill="url(#mer)"/>
      <polygon points="${pts(FRANCE)}" class="terre"/><polygon points="${pts(CORSE)}" class="terre"/>
      <g id="c-liens"></g><g id="c-villes"></g><g id="c-convois"></g>`;
    calqueVilles = svg.querySelector('#c-villes'); calqueConvois = svg.querySelector('#c-convois');
    svg.addEventListener('click', e => {
      const g = e.target.closest('[data-joueur]'); if (!g) return;
      const id = g.dataset.joueur;
      if (id === monId) { choisirOnglet('ville'); return; }
      cibleAttaque = id; choisirOnglet('attaque');
    });
  }
  function dessinerVilles() {
    if (!calqueVilles) return;
    let html = '';
    const t = tempsEstime();
    for (const id of etat.ordre) {
      const j = etat.joueurs[id], [x, y] = P(j.ville);
      const r = 9 + Math.sqrt(j.pop) / 9;
      const moi = id === monId, cible = id === cibleAttaque;
      const alerte = j.manifAnnoncee ? ' alerte' : '';
      const prot = (j.protege || 0) > t;
      html += `<g data-joueur="${esc(id)}" class="ville${moi ? ' moi' : ''}${cible ? ' cible' : ''}${alerte}${j.enLigne === false && !j.bot ? ' horsligne' : ''}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">
        ${cible ? `<circle r="${r + 10}" class="viseur"/>` : ''}
        ${prot ? `<circle r="${r + 5}" class="bouclier"/>` : ''}
        <circle r="${r}" fill="${j.couleur}" class="rond"/>
        <text y="5" class="emoji">${j.manifAnnoncee ? '📢' : moi ? '⭐' : j.bot ? '🤖' : '🏛️'}</text>
        <text y="${-r - 7}" class="nom">${esc(j.ville.nom)}</text>
        <text y="${r + 17}" class="sous">${esc(j.nom)}</text>
      </g>`;
    }
    calqueVilles.innerHTML = html;
  }
  function tempsEstime() {
    if (!etat) return 0;
    if (etat.fini) return etat.t;
    return etat.t + (performance.now() - recuA) / 1000 * etat.vitesse;
  }
  function animer() {
    if (etat && calqueConvois) {
      const t = tempsEstime();
      let html = '';
      for (const c of etat.convois) {
        const a = etat.joueurs[c.de], b = etat.joueurs[c.vers]; if (!a || !b) continue;
        let [x1, y1] = P(a.ville), [x2, y2] = P(b.ville);
        if (c.retour) [x1, y1, x2, y2] = [x2, y2, x1, y1];
        const k = Math.max(0, Math.min(1, (t - c.depart) / (c.arrivee - c.depart)));
        const x = x1 + (x2 - x1) * k, y = y1 + (y2 - y1) * k;
        const contreMoi = !c.retour && c.vers === monId;
        html += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="trajet${contreMoi ? ' danger' : ''}" stroke="${a.couleur}"/>
          <g transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><circle r="13" fill="${a.couleur}" class="convoi"/><text y="5" class="emoji">${c.retour ? (c.butin ? '💰' : '🩹') : '⚔️'}</text></g>`;
      }
      calqueConvois.innerHTML = html;
      const r = Math.max(0, etat.duree ? etat.duree - t : 0);
      $('#h-temps').textContent = etat.duree ? `${Math.floor(r / 60)}:${String(Math.floor(r % 60)).padStart(2, '0')}` : '∞';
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
    $('#h-ville').textContent = moi.ville.nom;
    $('#h-nom').textContent = moi.nom;
    $('#h-argent').textContent = fmt(moi.argent);
    $('#h-revenu').textContent = (net >= 0 ? ' +' : ' ') + net.toFixed(1) + '/s';
    $('#h-revenu').className = net >= 0 ? 'pos' : 'neg';
    $('#h-pop').textContent = fmt(moi.pop);
    $('#h-popmax').textContent = ' / ' + fmt(M.popMax(moi));
    $('#h-humeur').textContent = Math.round(moi.humeur) + (moi.humeur >= 60 ? ' 😀' : moi.humeur >= 35 ? ' 😐' : ' 😡');
    $('#h-def').textContent = fmt(M.puissanceDef(moi));

    // Alerte manif / attaque
    const t = tempsEstime();
    const attaques = etat.convois.filter(c => c.vers === monId && !c.retour);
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
    if (onglet === 'ville') rendreVille(moi);
    else if (onglet === 'forces') rendreForces(moi);
    else if (onglet === 'attaque') rendreAttaque(moi);
    else if (onglet === 'classement') rendreClassement();
    rendreJournal();
    if (etat.chat.length > dernierChat && onglet !== 'journal') $('#badge-chat').hidden = false;

    if (etat.fini && !rendre.finMontree) {
      rendre.finMontree = true;
      $('#fin-classement').innerHTML = M.classement(etat).map((j, i) => `<li>${['🥇', '🥈', '🥉'][i] || ''} <b>${esc(j.nom)}</b> — ${esc(j.ville.nom)} : ${fmt(j.score)} pts</li>`).join('');
      $('#fin').hidden = false;
      if (estHote) store.del('mlm-partie');
    }
  }

  function rendreVille(moi) {
    let h = `<h3>💶 Impôts locaux</h3><div class="choix">`;
    for (const k in M.IMPOTS) {
      const I = M.IMPOTS[k];
      h += `<button data-act="impots" data-niveau="${k}" class="${moi.impots === k ? 'actif' : ''}">${I.nom}<small>×${I.mult} · humeur ${I.humeur >= 0 ? '+' : ''}${I.humeur}</small></button>`;
    }
    h += `</div><p class="petit">Revenus ${M.revenu(moi).toFixed(1)} €/s − entretien des troupes ${M.entretien(moi).toFixed(1)} €/s</p><h3>🏗️ Bâtiments</h3><div class="liste">`;
    for (const k in M.BATIMENTS) {
      const B = M.BATIMENTS[k], n = moi.bat[k], p = M.prixBatiment(k, n);
      const max = n >= B.max, bloque = k !== 'mairie' && n + 1 > moi.bat.mairie + 1;
      h += `<div class="ligne"><div class="ico">${B.emoji}</div><div class="txt"><b>${B.nom}</b> <span class="niv">niv. ${n}</span><small>${B.desc}</small></div>
        <button data-act="construire" data-bat="${k}" ${max || bloque || moi.argent < p ? 'disabled' : ''}>${max ? 'Max' : bloque ? '🔒 Mairie' : (n ? '⬆️ ' : '🔨 ') + fmt(p) + ' €'}</button></div>`;
    }
    $('#o-ville').innerHTML = h + '</div>';
  }

  function rendreForces(moi) {
    let h = `<p class="petit">Défense totale : <b>${fmt(M.puissanceDef(moi))}</b> (bonus commissariat + barricades : +${Math.round((0.1 * moi.bat.commissariat + 0.15 * moi.bat.barricades) * 100)} %). Prochaine manif : force ≈ ${fmt(M.forceManif(etat, moi))}.</p><div class="liste">`;
    for (const k in M.UNITES) {
      const U = M.UNITES[k];
      const ok = !U.req || moi.bat[U.req[0]] >= U.req[1];
      h += `<div class="ligne${ok ? '' : ' verrou'}"><div class="ico">${U.emoji}</div><div class="txt"><b>${U.nom}</b> <span class="niv">× ${moi.unites[k]}</span>
        <small>⚔️ ${U.atk} · 🛡️ ${U.def} · ${fmt(U.prix)} € · entretien ${U.entretien} €/s${ok ? '' : ` · 🔒 ${M.BATIMENTS[U.req[0]].nom} niv. ${U.req[1]}`}</small></div>
        <div class="btns"><button data-act="recruter" data-unite="${k}" data-n="1" ${!ok || moi.argent < U.prix ? 'disabled' : ''}>+1</button><button data-act="recruter" data-unite="${k}" data-n="5" ${!ok || moi.argent < U.prix * 5 ? 'disabled' : ''}>+5</button></div></div>`;
    }
    h += '</div>';
    const miens = etat.convois.filter(c => c.de === monId);
    if (miens.length) {
      h += '<h3>🚚 Troupes en déplacement</h3>';
      for (const c of miens) h += `<p class="petit">${c.retour ? '🏠 Retour de' : '⚔️ En route vers'} ${esc(etat.joueurs[c.vers].ville.nom)} : ${resumeUnites(c.unites)} (${Math.max(0, Math.ceil(c.arrivee - tempsEstime()))} s)</p>`;
    }
    $('#o-forces').innerHTML = h;
  }
  function resumeUnites(u) { return Object.keys(u).filter(k => u[k] > 0).map(k => `${M.UNITES[k].emoji}×${u[k]}`).join(' ') || '—'; }

  function rendreAttaque(moi) {
    const t = tempsEstime();
    let h = '';
    if (t < etat.treve) h += `<p class="info">🕊️ Trêve républicaine : les attaques entre communes seront possibles dans <b>${Math.ceil(etat.treve - t)} s</b>. Prépare-toi !</p>`;
    h += '<h3>🎯 Choisis ta cible</h3><div class="cibles">';
    const autres = etat.ordre.filter(id => id !== monId).map(id => etat.joueurs[id]);
    if (!autres.length) h += '<p class="petit">Personne d’autre pour l’instant. Partage le code de la partie à tes potes !</p>';
    for (const j of autres) {
      const km = Math.round(M.distanceKm(moi.ville, j.ville));
      const prot = (j.protege || 0) > t;
      h += `<button data-act="cible" data-id="${esc(j.id)}" class="${cibleAttaque === j.id ? 'actif' : ''}"><i style="background:${j.couleur}"></i>${esc(j.ville.nom)}<small>${esc(j.nom)} · ${km} km · 🛡️≈${fmt(arrondir(M.puissanceDef(j)))}${prot ? ' · protégée' : ''}</small></button>`;
    }
    h += '</div>';
    const cible = etat.joueurs[cibleAttaque];
    if (cible && cible.id !== monId) {
      h += `<h3>⚔️ Troupes à envoyer sur ${esc(cible.ville.nom)}</h3><div class="liste">`;
      let atk = 0, garde = 0;
      for (const k in M.UNITES) {
        const U = M.UNITES[k];
        if (envoi[k] > moi.unites[k]) envoi[k] = moi.unites[k];
        const n = envoi[k] || 0; atk += n * U.atk;
        garde += (moi.unites[k] - n) * U.def;
        if (!moi.unites[k]) continue;
        h += `<div class="ligne"><div class="ico">${U.emoji}</div><div class="txt"><b>${U.nom}</b> <span class="niv">${n} / ${moi.unites[k]}</span><small>⚔️ ${U.atk} chacun</small></div>
          <div class="btns"><button data-act="envoi" data-unite="${k}" data-n="rien">0</button><button data-act="envoi" data-unite="${k}" data-n="-1">−</button><button data-act="envoi" data-unite="${k}" data-n="1">+</button><button data-act="envoi" data-unite="${k}" data-n="tout">Tout</button></div></div>`;
      }
      garde *= 1 + 0.1 * moi.bat.commissariat + 0.15 * moi.bat.barricades;
      const defCible = M.puissanceDef(cible);
      const chance = atk > defCible * 1.15 ? '🟢 Bonnes chances' : atk > defCible * 0.9 ? '🟡 Ça se joue à pile ou face' : '🔴 Tu vas te faire repousser';
      h += `</div><div class="choix"><button data-act="toutes" data-n="tout">Toute l’armée</button><button data-act="toutes" data-n="rien">Personne</button></div>
        <p class="bilan">Ton attaque : <b>⚔️ ${fmt(atk)}</b> contre leur défense ≈ <b>🛡️ ${fmt(arrondir(defCible))}</b> — ${atk ? chance : '…'}<br>
        <small>Il te restera 🛡️ ${fmt(garde)} pour défendre ${esc(moi.ville.nom)}. Trajet : ${Math.round(Math.min(40, Math.max(8, 8 + M.distanceKm(moi.ville, cible.ville) / 35)))} s.</small></p>
        <button class="gros rouge" data-act="attaquer" ${!atk || t < etat.treve ? 'disabled' : ''}>⚔️ À l’assaut de ${esc(cible.ville.nom)} !</button>`;
    } else if (autres.length) h += '<p class="petit">Touche une ville ci-dessus ou sur la carte.</p>';
    $('#o-attaque').innerHTML = h;
  }
  const arrondir = n => n < 50 ? Math.round(n / 5) * 5 : Math.round(n / 25) * 25;

  function rendreClassement() {
    const t = tempsEstime();
    let h = '<div class="liste">';
    M.classement(etat).forEach((j, i) => {
      h += `<div class="ligne${j.id === monId ? ' moi' : ''}"><div class="ico">${['🥇', '🥈', '🥉'][i] || (i + 1) + '.'}</div>
        <div class="txt"><b><i class="pastille" style="background:${j.couleur}"></i>${esc(j.ville.nom)}</b> ${esc(j.nom)}${j.enLigne === false && !j.bot ? ' <small class="inline">(déconnecté)</small>' : ''}
        <small>👥 ${fmt(j.pop)} · ✅ ${j.stats.manifsGagnees} manifs repoussées · 🔥 ${j.stats.manifsPerdues} perdues · ⚔️ ${j.stats.victoires} victoires · 💰 ${fmt(j.stats.pille)} € pillés${(j.protege || 0) > t ? ' · 🛡️ protégée' : ''}</small></div>
        <div class="score">${fmt(j.score)}</div></div>`;
    });
    h += '</div>';
    if (estHote) h += `<p class="petit">Tu es l’hôte : garde cette page ouverte. Code : <b>${etat.code}</b></p><button class="secondaire" data-act="bots">🤖 Ajouter un maire robot</button>`;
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
      }
    }
    dernierIdVu = maxId;
    if (onglet !== 'journal') return;
    const tous = [...lignes.map(l => ({ t: l.t, h: `<p>${esc(l.txt)}</p>` })), ...etat.chat.map(c => ({ t: c.t, h: `<p class="chat"><b style="color:${c.couleur}">${esc(c.de)} :</b> ${esc(c.txt)}</p>` }))];
    tous.sort((a, b) => b.t - a.t);
    const el = $('#journal');
    el.innerHTML = tous.slice(0, 80).map(x => `<div><span class="heure">${Math.floor(x.t / 60)}:${String(x.t % 60).padStart(2, '0')}</span>${x.h}</div>`).join('');
    dernierChat = etat.chat.length;
  }

  // ---------- Petits messages ----------
  function toast(txt, mauvais) {
    const d = document.createElement('div');
    d.className = 'toast' + (mauvais ? ' mauvais' : '');
    d.textContent = txt;
    $('#toasts').appendChild(d);
    setTimeout(() => d.classList.add('part'), 3800);
    setTimeout(() => d.remove(), 4300);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
  }
})();
