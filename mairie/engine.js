// Moteur du jeu « Monsieur le Maire » : toutes les règles, sans affichage.
// Tourne chez l'hôte de la partie (son navigateur fait office de serveur).
(function (root) {
  'use strict';

  const VILLES = [
    ['Paris', 2.35, 48.86], ['Marseille', 5.37, 43.30], ['Lyon', 4.84, 45.76], ['Toulouse', 1.44, 43.60],
    ['Nice', 7.27, 43.70], ['Nantes', -1.55, 47.22], ['Montpellier', 3.88, 43.61], ['Strasbourg', 7.75, 48.58],
    ['Bordeaux', -0.58, 44.84], ['Lille', 3.06, 50.63], ['Rennes', -1.68, 48.11], ['Reims', 4.03, 49.26],
    ['Toulon', 5.93, 43.12], ['Le Havre', 0.11, 49.49], ['Saint-Étienne', 4.39, 45.43], ['Grenoble', 5.72, 45.19],
    ['Dijon', 5.04, 47.32], ['Angers', -0.55, 47.47], ['Nîmes', 4.36, 43.84], ['Clermont-Ferrand', 3.09, 45.78],
    ['Le Mans', 0.20, 48.00], ['Aix-en-Provence', 5.45, 43.53], ['Brest', -4.49, 48.39], ['Tours', 0.69, 47.39],
    ['Amiens', 2.30, 49.89], ['Limoges', 1.26, 45.83], ['Perpignan', 2.90, 42.70], ['Metz', 6.18, 49.12],
    ['Besançon', 6.02, 47.24], ['Orléans', 1.91, 47.90], ['Rouen', 1.10, 49.44], ['Caen', -0.37, 49.18],
    ['Nancy', 6.18, 48.69], ['Avignon', 4.81, 43.95], ['Poitiers', 0.34, 46.58], ['La Rochelle', -1.15, 46.16],
    ['Pau', -0.37, 43.30], ['Bayonne', -1.47, 43.49], ['Ajaccio', 8.74, 41.93], ['Bastia', 9.45, 42.70],
    ['Annecy', 6.13, 45.90], ['Chambéry', 5.92, 45.57], ['Calais', 1.86, 50.95], ['Quimper', -4.10, 47.99],
    ['Vannes', -2.76, 47.66], ['Troyes', 4.07, 48.30], ['Colmar', 7.36, 48.08], ['Mulhouse', 7.34, 47.75],
    ['Biarritz', -1.56, 43.48], ['Cannes', 7.01, 43.55], ['Saint-Tropez', 6.64, 43.27], ['Lourdes', -0.05, 43.10],
    ['Carcassonne', 2.35, 43.21], ['Albi', 2.15, 43.93], ['Brive', 1.53, 45.16], ['Vichy', 3.43, 46.13],
  ].map(([nom, lon, lat]) => ({ nom, lon, lat }));

  const BATIMENTS = {
    mairie:       { nom: 'Mairie',             emoji: '🏛️', prix: 400, max: 6, desc: '+15 % d’impôts par niveau. Les autres bâtiments ne peuvent pas dépasser le niveau de la mairie + 1.' },
    logements:    { nom: 'Logements',          emoji: '🏘️', prix: 150, max: 8, desc: '+1 500 habitants possibles par niveau.' },
    commissariat: { nom: 'Commissariat',       emoji: '🚓', prix: 200, max: 6, desc: 'Débloque CRS (1) et gendarmes mobiles (3). +10 % de défense par niveau.' },
    caserne:      { nom: 'Caserne',            emoji: '🪖', prix: 500, max: 6, desc: 'Débloque soldats (1), paras (2), blindés (3) et Rafale (5).' },
    fetes:        { nom: 'Salle des fêtes',    emoji: '🎉', prix: 250, max: 6, desc: '+8 de bonne humeur par niveau : moins de manifs, plus d’habitants.' },
    barricades:   { nom: 'Barricades',         emoji: '🚧', prix: 300, max: 6, desc: '+15 % de défense par niveau.' },
    cameras:      { nom: 'Vidéosurveillance',  emoji: '📹', prix: 350, max: 5, desc: 'Manifs 8 % moins fortes par niveau, et on les voit venir plus tôt.' },
  };

  const UNITES = {
    police:   { nom: 'Policier municipal', emoji: '👮', prix: 40,   atk: 1,  def: 2,  entretien: 0.15, req: null },
    crs:      { nom: 'CRS',                emoji: '🛡️', prix: 120,  atk: 3,  def: 6,  entretien: 0.4,  req: ['commissariat', 1] },
    gendarme: { nom: 'Gendarme mobile',    emoji: '🚔', prix: 220,  atk: 5,  def: 10, entretien: 0.7,  req: ['commissariat', 3] },
    soldat:   { nom: 'Soldat',             emoji: '🎖️', prix: 180,  atk: 7,  def: 4,  entretien: 0.7,  req: ['caserne', 1] },
    para:     { nom: 'Parachutiste',       emoji: '🪂', prix: 320,  atk: 12, def: 5,  entretien: 1.1,  req: ['caserne', 2] },
    blinde:   { nom: 'Blindé',             emoji: '🚜', prix: 900,  atk: 30, def: 18, entretien: 3,    req: ['caserne', 3] },
    rafale:   { nom: 'Rafale',             emoji: '✈️', prix: 3000, atk: 90, def: 6,  entretien: 8,    req: ['caserne', 5] },
  };

  const MANIFS = [
    'Les étudiants bloquent la fac', 'Le black bloc casse des vitrines', 'Les zadistes plantent des tentes sur la place',
    'La manif intersyndicale déboule', 'Les insoumis occupent la mairie', 'Les écolos s’enchaînent aux arbres',
    'Une grève générale paralyse la ville', 'Les antifas descendent dans la rue', 'Un sit-in géant bloque le périph',
    'Les bobos à trottinette bloquent le centre', 'Une AG permanente squatte la place de la République',
  ];

  const IMPOTS = {
    bas:    { nom: 'Bas',    mult: 0.6, humeur: 15 },
    normal: { nom: 'Normal', mult: 1,   humeur: 0 },
    hauts:  { nom: 'Hauts',  mult: 1.5, humeur: -20 },
  };

  const COULEURS = ['#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#9b5de5', '#f15bb5', '#00bbf9', '#80b918', '#ff8500', '#6d6875'];

  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function distanceKm(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function prixBatiment(type, niveau) { return Math.round(BATIMENTS[type].prix * Math.pow(1.6, niveau)); }

  function nouvellePartie(opts) {
    return {
      v: 1,
      code: opts.code,
      duree: opts.duree || 30 * 60,   // secondes, 0 = sans fin
      treve: opts.treve ?? 180,       // pas d'attaques entre joueurs au début
      vitesse: opts.vitesse || 1,
      t: 0,
      fini: false,
      joueurs: {},
      ordre: [],
      convois: [],
      journal: [],
      chat: [],
      prochainId: 1,
    };
  }

  function villeLibre(s, nom) { return !Object.values(s.joueurs).some(j => j.ville.nom === nom); }

  function ajouterJoueur(s, { id, nom, ville, bot }) {
    if (s.joueurs[id]) { s.joueurs[id].nom = nom || s.joueurs[id].nom; return s.joueurs[id]; }
    let v = VILLES.find(x => x.nom === ville && villeLibre(s, x.nom));
    if (!v) v = VILLES.filter(x => villeLibre(s, x.nom))[Math.floor(Math.random() * 20)] || VILLES.find(x => villeLibre(s, x.nom));
    const j = {
      id, nom: (nom || 'Maire').slice(0, 20), bot: !!bot,
      ville: v, couleur: COULEURS[s.ordre.length % COULEURS.length],
      argent: 600, pop: 1000, humeur: 60, impots: 'normal',
      bat: { mairie: 1, logements: 1, commissariat: 0, caserne: 0, fetes: 0, barricades: 0, cameras: 0 },
      unites: { police: 4, crs: 0, gendarme: 0, soldat: 0, para: 0, blinde: 0, rafale: 0 },
      prochaineManif: s.t + 75 + rnd(0, 20), manifAnnoncee: null,
      stats: { manifsGagnees: 0, manifsPerdues: 0, victoires: 0, defaites: 0, pille: 0 },
      enLigne: true,
    };
    s.joueurs[id] = j; s.ordre.push(id);
    log(s, `🎗️ ${j.nom} est élu(e) maire de ${v.nom} !`, null);
    return j;
  }

  function log(s, txt, pour) {
    s.journal.push({ id: s.prochainId++, t: Math.round(s.t), txt, pour: pour || null });
    if (s.journal.length > 120) s.journal.splice(0, s.journal.length - 120);
  }

  function puissanceDef(j) {
    let d = 0;
    for (const k in UNITES) d += UNITES[k].def * (j.unites[k] || 0);
    return d * (1 + 0.1 * j.bat.commissariat + 0.15 * j.bat.barricades);
  }
  function puissanceAtk(unites) {
    let a = 0;
    for (const k in UNITES) a += UNITES[k].atk * (unites[k] || 0);
    return a;
  }
  function revenu(j) {
    return j.pop / 100 * IMPOTS[j.impots].mult * (0.5 + j.humeur / 100) * (1 + 0.15 * (j.bat.mairie - 1));
  }
  function entretien(j) {
    let e = 0;
    for (const k in UNITES) e += UNITES[k].entretien * (j.unites[k] || 0);
    return e;
  }
  function popMax(j) { return 1000 + 1500 * j.bat.logements; }
  function score(j) {
    let b = 0; for (const k in j.bat) b += j.bat[k];
    return Math.round(j.pop / 10 + b * 25 + j.stats.victoires * 150 + j.stats.manifsGagnees * 40 + j.stats.pille / 20);
  }
  function forceManif(s, j) {
    const min = s.t / 60;
    const base = 14 + min * 9 + Math.pow(min, 1.5) * 1.6;
    return base * (1 + (60 - j.humeur) / 80) * (1 - 0.08 * j.bat.cameras) * (0.5 + j.pop / 4000);
  }

  // ----- Actions des joueurs -----
  function action(s, id, a) {
    const j = s.joueurs[id];
    if (!j || s.fini || !a) return { ok: false, msg: 'Action impossible.' };
    switch (a.type) {
      case 'construire': {
        const B = BATIMENTS[a.bat]; if (!B) return { ok: false };
        const niv = j.bat[a.bat];
        if (niv >= B.max) return { ok: false, msg: 'Niveau maximum atteint.' };
        if (a.bat !== 'mairie' && niv + 1 > j.bat.mairie + 1) return { ok: false, msg: 'Agrandis d’abord la mairie.' };
        const p = prixBatiment(a.bat, niv);
        if (j.argent < p) return { ok: false, msg: 'Pas assez d’argent.' };
        j.argent -= p; j.bat[a.bat]++;
        return { ok: true, msg: `${B.emoji} ${B.nom} niveau ${j.bat[a.bat]} !` };
      }
      case 'recruter': {
        const U = UNITES[a.unite]; if (!U) return { ok: false };
        if (U.req && j.bat[U.req[0]] < U.req[1]) return { ok: false, msg: `Il faut ${BATIMENTS[U.req[0]].nom} niveau ${U.req[1]}.` };
        const n = clamp(Math.floor(a.n || 1), 1, 100);
        const nb = Math.min(n, Math.floor(j.argent / U.prix));
        if (nb < 1) return { ok: false, msg: 'Pas assez d’argent.' };
        j.argent -= nb * U.prix; j.unites[a.unite] += nb;
        return { ok: true, msg: `${U.emoji} +${nb} ${U.nom}` };
      }
      case 'impots': {
        if (!IMPOTS[a.niveau]) return { ok: false };
        j.impots = a.niveau; return { ok: true, msg: `Impôts : ${IMPOTS[a.niveau].nom}` };
      }
      case 'attaquer': {
        const cible = s.joueurs[a.cible];
        if (!cible || cible.id === id) return { ok: false, msg: 'Cible invalide.' };
        if (s.t < s.treve) return { ok: false, msg: `Trêve républicaine encore ${Math.ceil(s.treve - s.t)} s.` };
        if ((cible.protege || 0) > s.t) return { ok: false, msg: `${cible.ville.nom} vient d’être pillée : protégée encore ${Math.ceil(cible.protege - s.t)} s.` };
        const envoi = {}; let total = 0;
        for (const k in UNITES) {
          const n = clamp(Math.floor((a.unites || {})[k] || 0), 0, j.unites[k]);
          if (n > 0 && UNITES[k].atk > 0) { envoi[k] = n; total += n; }
        }
        if (!total) return { ok: false, msg: 'Choisis des troupes à envoyer.' };
        for (const k in envoi) j.unites[k] -= envoi[k];
        const km = distanceKm(j.ville, cible.ville);
        const duree = clamp(8 + km / 35, 8, 40);
        s.convois.push({ id: s.prochainId++, de: id, vers: cible.id, unites: envoi, depart: s.t, arrivee: s.t + duree, retour: false });
        log(s, `⚔️ ${j.nom} (${j.ville.nom}) envoie ses troupes sur ${cible.ville.nom} !`, null);
        return { ok: true, msg: `Troupes en route vers ${cible.ville.nom} (${Math.round(duree)} s).` };
      }
      case 'chat': {
        const txt = String(a.txt || '').slice(0, 200).trim();
        if (txt) { s.chat.push({ t: Math.round(s.t), de: j.nom, couleur: j.couleur, txt }); if (s.chat.length > 80) s.chat.shift(); }
        return { ok: true };
      }
    }
    return { ok: false };
  }

  function pertes(unites, fraction) {
    const out = {};
    for (const k in unites) {
      const exact = unites[k] * clamp(fraction, 0, 1);
      let n = Math.floor(exact); if (Math.random() < exact - n) n++;
      out[k] = Math.min(unites[k], n);
    }
    return out;
  }
  function retirer(unites, p) { for (const k in p) unites[k] = Math.max(0, unites[k] - p[k]); }
  function nbUnites(u) { let n = 0; for (const k in u) n += u[k]; return n; }

  function manif(s, j) {
    const force = forceManif(s, j) * rnd(0.85, 1.2);
    const def = puissanceDef(j);
    const titre = j.manifAnnoncee || MANIFS[Math.floor(Math.random() * MANIFS.length)];
    j.manifAnnoncee = null;
    if (def >= force) {
      const p = pertes(j.unites, 0.12 * force / Math.max(def, 1));
      retirer(j.unites, p);
      j.humeur = clamp(j.humeur + 4, 0, 100);
      j.stats.manifsGagnees++;
      const prime = Math.round(force * 2);
      j.argent += prime;
      log(s, `✅ ${j.ville.nom} : « ${titre} » — manif dispersée ! (force ${Math.round(force)} contre ${Math.round(def)}) +${prime} € de subvention de l’État.`, j.id);
      log(s, `✅ ${j.ville.nom} a tenu face aux gauchos.`, null);
    } else {
      const p = pertes(j.unites, 0.3);
      retirer(j.unites, p);
      const casse = Math.round(Math.min(j.argent, force * 4));
      j.argent -= casse;
      j.humeur = clamp(j.humeur - 10, 0, 100);
      j.pop = Math.round(j.pop * 0.93);
      j.stats.manifsPerdues++;
      let detail = '';
      if (force > def * 2) {
        const bats = Object.keys(j.bat).filter(b => b !== 'mairie' && j.bat[b] > 0);
        if (bats.length) { const b = bats[Math.floor(Math.random() * bats.length)]; j.bat[b]--; detail = ` ${BATIMENTS[b].nom} saccagé(e) (−1 niveau) !`; }
      }
      log(s, `🔥 ${j.ville.nom} : « ${titre} » — la ville est débordée ! (force ${Math.round(force)} contre ${Math.round(def)}) −${casse} € de casse, −7 % d’habitants.${detail}`, j.id);
      log(s, `🔥 ${j.ville.nom} s’est fait déborder par les gauchos !`, null);
    }
    j.prochaineManif = s.t + rnd(50, 75);
  }

  function arriveeConvoi(s, c) {
    const att = s.joueurs[c.de], def = s.joueurs[c.vers];
    if (!att || !def) return;
    if (c.retour) {
      for (const k in c.unites) att.unites[k] += c.unites[k];
      if (c.butin) { att.argent += c.butin; }
      log(s, `🏠 Les troupes de ${att.ville.nom} sont rentrées${c.butin ? ` avec ${c.butin} € de butin` : ''}.`, att.id);
      return;
    }
    const A = puissanceAtk(c.unites) * rnd(0.9, 1.1);
    const D = puissanceDef(def) * rnd(0.9, 1.1);
    let survivants;
    if (A > D) {
      const pa = pertes(c.unites, 0.5 * D / A); survivants = { ...c.unites }; retirer(survivants, pa);
      const pd = pertes(def.unites, 0.6); retirer(def.unites, pd);
      const butin = Math.round(def.argent * 0.3);
      def.argent -= butin;
      def.humeur = clamp(def.humeur - 8, 0, 100);
      att.stats.victoires++; att.stats.pille += butin; def.stats.defaites++;
      def.protege = s.t + 90;
      log(s, `🏴 ${att.nom} a pris ${def.ville.nom} ! (${Math.round(A)} contre ${Math.round(D)}) ${butin} € pillés.`, null);
      s.convois.push({ id: s.prochainId++, de: att.id, vers: def.id, unites: survivants, depart: s.t, arrivee: s.t + (c.arrivee - c.depart), retour: true, butin });
    } else {
      const pa = pertes(c.unites, 0.65); survivants = { ...c.unites }; retirer(survivants, pa);
      const pd = pertes(def.unites, 0.3 * A / Math.max(D, 1)); retirer(def.unites, pd);
      def.stats.victoires++; att.stats.defaites++;
      def.humeur = clamp(def.humeur + 3, 0, 100);
      log(s, `🛡️ ${def.ville.nom} a repoussé l’attaque de ${att.ville.nom} ! (${Math.round(A)} contre ${Math.round(D)})`, null);
      if (nbUnites(survivants)) s.convois.push({ id: s.prochainId++, de: att.id, vers: def.id, unites: survivants, depart: s.t, arrivee: s.t + (c.arrivee - c.depart), retour: true, butin: 0 });
    }
  }

  // ----- Robots (maires gérés par l'ordinateur) -----
  function cerveauBot(s, j) {
    const faire = a => action(s, j.id, a);
    const prochaine = forceManif(s, j) * 1.35;
    if (j.humeur < 35 && j.impots !== 'bas') faire({ type: 'impots', niveau: 'bas' });
    else if (j.humeur > 70 && j.impots !== 'hauts') faire({ type: 'impots', niveau: 'hauts' });
    else if (j.humeur >= 40 && j.humeur <= 65 && j.impots !== 'normal') faire({ type: 'impots', niveau: 'normal' });
    if (puissanceDef(j) < prochaine) {
      const choix = ['gendarme', 'crs', 'police'].find(u => !UNITES[u].req || j.bat[UNITES[u].req[0]] >= UNITES[u].req[1]);
      faire({ type: 'recruter', unite: choix, n: 3 });
      return;
    }
    const prio = ['logements', 'mairie', 'commissariat', 'fetes', 'caserne', 'barricades', 'cameras', 'logements'];
    for (const b of prio) {
      if (j.bat[b] < BATIMENTS[b].max && j.argent > prixBatiment(b, j.bat[b]) * 1.2) { if (faire({ type: 'construire', bat: b }).ok) return; }
    }
    if (j.bat.caserne >= 1 && j.argent > 800) {
      const u = j.bat.caserne >= 3 && j.argent > 1500 ? 'blinde' : j.bat.caserne >= 2 ? 'para' : 'soldat';
      faire({ type: 'recruter', unite: u, n: 2 });
    }
    // Attaque opportuniste
    if (s.t > s.treve && Math.random() < 0.15) {
      const envoi = {}; for (const k of ['soldat', 'para', 'blinde', 'rafale']) envoi[k] = j.unites[k];
      const atk = puissanceAtk(envoi);
      if (atk > 30 && !s.convois.some(c => c.de === j.id)) {
        const cibles = Object.values(s.joueurs).filter(x => x.id !== j.id && !((x.protege || 0) > s.t) && puissanceDef(x) * 1.3 < atk);
        if (cibles.length) {
          cibles.sort((a, b) => distanceKm(j.ville, a.ville) - distanceKm(j.ville, b.ville));
          faire({ type: 'attaquer', cible: cibles[0].id, unites: envoi });
        }
      }
    }
  }

  // ----- Avance le temps de dt secondes -----
  function tick(s, dt) {
    if (s.fini) return;
    dt *= s.vitesse;
    s.t += dt;
    for (const id of s.ordre) {
      const j = s.joueurs[id];
      j.argent += (revenu(j) - entretien(j)) * dt;
      if (j.argent < 0) {
        // Plus d'argent : des agents démissionnent
        const k = ['rafale', 'blinde', 'para', 'soldat', 'gendarme', 'crs', 'police'].find(u => j.unites[u] > 0);
        if (k && Math.random() < dt * 0.5) { j.unites[k]--; log(s, `💸 Caisses vides : un(e) ${UNITES[k].nom} démissionne.`, j.id); }
        j.argent = Math.max(j.argent, -200);
      }
      const cible = clamp(55 + 8 * j.bat.fetes + IMPOTS[j.impots].humeur, 0, 100);
      j.humeur += (cible - j.humeur) * 0.02 * dt;
      const max = popMax(j);
      if (j.pop < max) j.pop += (max - j.pop) * 0.012 * dt * clamp(j.humeur / 60, 0.1, 1.5);
      if (j.humeur < 30) j.pop -= j.pop * 0.004 * dt;
      if (j.pop > max) j.pop -= (j.pop - max) * 0.05 * dt;
      j.pop = Math.max(200, j.pop);
      const preavis = 12 + 5 * j.bat.cameras;
      if (!j.manifAnnoncee && s.t >= j.prochaineManif - preavis) {
        j.manifAnnoncee = MANIFS[Math.floor(Math.random() * MANIFS.length)];
        log(s, `📢 Alerte à ${j.ville.nom} : « ${j.manifAnnoncee} » arrive dans ${Math.round(j.prochaineManif - s.t)} s (force estimée ≈ ${Math.round(forceManif(s, j))}).`, j.id);
      }
      if (s.t >= j.prochaineManif) manif(s, j);
      if (j.bot) { j._botT = (j._botT || 0) + dt; if (j._botT > 3) { j._botT = 0; cerveauBot(s, j); } }
    }
    const arrives = s.convois.filter(c => s.t >= c.arrivee);
    s.convois = s.convois.filter(c => s.t < c.arrivee);
    for (const c of arrives) arriveeConvoi(s, c);
    if (s.duree && s.t >= s.duree) {
      s.fini = true;
      const cl = classement(s);
      log(s, `🏆 Fin du mandat ! ${cl[0].nom} (${cl[0].ville.nom}) remporte la partie avec ${cl[0].score} points.`, null);
    }
  }

  function classement(s) {
    return s.ordre.map(id => ({ ...s.joueurs[id], score: score(s.joueurs[id]) })).sort((a, b) => b.score - a.score);
  }

  const api = {
    VILLES, BATIMENTS, UNITES, IMPOTS, MANIFS,
    nouvellePartie, ajouterJoueur, action, tick, classement,
    puissanceDef, puissanceAtk, revenu, entretien, popMax, score, forceManif, prixBatiment, distanceKm,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Moteur = api;
})(typeof window !== 'undefined' ? window : globalThis);
