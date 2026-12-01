// Moteur du jeu « Monsieur le Maire » : toutes les règles, sans affichage.
// Tourne chez l'hôte de la partie (son navigateur fait office de serveur).
(function (root) {
  'use strict';

  // Les villes de France à conquérir
  const VILLES = [
    ['Paris', 2.35, 48.86], ['Marseille', 5.37, 43.30], ['Lyon', 4.84, 45.76], ['Toulouse', 1.44, 43.60], ['Nice', 7.27, 43.70],
    ['Nantes', -1.55, 47.22], ['Strasbourg', 7.75, 48.58], ['Montpellier', 3.88, 43.61], ['Bordeaux', -0.58, 44.84], ['Lille', 3.06, 50.63],
    ['Rennes', -1.68, 48.11], ['Reims', 4.03, 49.26], ['Le Havre', 0.11, 49.49], ['Saint-Étienne', 4.39, 45.43], ['Toulon', 5.93, 43.12],
    ['Grenoble', 5.72, 45.19], ['Dijon', 5.04, 47.32], ['Angers', -0.55, 47.47], ['Nîmes', 4.36, 43.84], ['Clermont-Ferrand', 3.08, 45.78],
    ['Le Mans', 0.20, 48.00], ['Brest', -4.49, 48.39], ['Tours', 0.69, 47.39], ['Amiens', 2.30, 49.89], ['Limoges', 1.26, 45.83],
    ['Perpignan', 2.90, 42.70], ['Metz', 6.18, 49.12], ['Besançon', 6.02, 47.24], ['Orléans', 1.91, 47.90], ['Rouen', 1.10, 49.44],
    ['Mulhouse', 7.34, 47.75], ['Caen', -0.37, 49.18], ['Nancy', 6.18, 48.69], ['Avignon', 4.81, 43.95], ['Poitiers', 0.34, 46.58],
    ['La Rochelle', -1.15, 46.16], ['Pau', -0.37, 43.30], ['Bayonne', -1.47, 43.49], ['Calais', 1.86, 50.95], ['Annecy', 6.13, 45.90],
    ['Ajaccio', 8.74, 41.92], ['Bastia', 9.45, 42.70], ['Quimper', -4.10, 48.00], ['Lorient', -3.37, 47.75], ['Saint-Malo', -2.01, 48.65],
    ['Cherbourg', -1.62, 49.64], ['Troyes', 4.07, 48.30], ['Chartres', 1.49, 48.45], ['Bourges', 2.40, 47.08], ['Nevers', 3.16, 46.99],
    ['Vichy', 3.43, 46.13], ['Valence', 4.89, 44.93], ['Gap', 6.08, 44.56], ['Carcassonne', 2.35, 43.21], ['Agen', 0.62, 44.20],
    ['Périgueux', 0.72, 45.18], ['Angoulême', 0.16, 45.65], ['Niort', -0.46, 46.32], ['La Roche-sur-Yon', -1.43, 46.67], ['Laval', -0.77, 48.07],
    ['Brive', 1.53, 45.16], ['Rodez', 2.57, 44.35], ['Albi', 2.15, 43.93], ['Tarbes', 0.08, 43.23], ['Dunkerque', 2.38, 51.03],
    ['Charleville-Mézières', 4.72, 49.77], ['Épinal', 6.45, 48.17], ['Colmar', 7.36, 48.08], ['Chambéry', 5.92, 45.57], ['Mâcon', 4.83, 46.31],
    ['Auxerre', 3.57, 47.80], ['Châteauroux', 1.69, 46.81], ['Aurillac', 2.44, 44.93], ['Mende', 3.50, 44.52], ['Arcachon', -1.17, 44.66],
    ['Mont-de-Marsan', -0.50, 43.89], ['Beauvais', 2.08, 49.43], ['Saint-Nazaire', -2.21, 47.27], ['Vannes', -2.76, 47.66], ['Saint-Brieuc', -2.76, 48.51],
    ['Cholet', -0.88, 47.06], ['Montauban', 1.35, 44.02], ['Béziers', 3.22, 43.34], ['Belfort', 6.86, 47.64],
].map(([nom, lon, lat]) => ({ nom, lon, lat }));

  // Bâtiments posés sur la grille de la ville. Pour tous sauf la mairie, le « niveau » = le nombre posé.
  const BATIMENTS = {
    mairie:       { nom: 'Mairie',             emoji: '🏛️', prix: 400, max: 6,  croissance: 1.6,  desc: '+15 % d’impôts par niveau, et la ville s’agrandit. Plus la mairie est grande, plus tu peux construire.' },
    logements:    { nom: 'Logements',          emoji: '🏘️', prix: 120, max: 30, croissance: 1.16, parMairie: 5, desc: '+400 habitants possibles par immeuble.' },
    commissariat: { nom: 'Commissariat',       emoji: '🚓', prix: 200, max: 6,  croissance: 1.6,  desc: 'Débloque CRS (1) et gendarmes mobiles (3). +10 % de défense chacun.' },
    caserne:      { nom: 'Caserne',            emoji: '🪖', prix: 500, max: 6,  croissance: 1.6,  desc: 'Débloque soldats (1), paras (2), blindés (3) et Rafale (5).' },
    fetes:        { nom: 'Salle des fêtes',    emoji: '🎉', prix: 250, max: 6,  croissance: 1.6,  desc: '+8 de bonne humeur chacune : moins de manifs, plus d’habitants.' },
    barricades:   { nom: 'Barricades',         emoji: '🚧', prix: 300, max: 6,  croissance: 1.6,  desc: '+15 % de défense chacune.' },
    cameras:      { nom: 'Vidéosurveillance',  emoji: '📹', prix: 350, max: 5,  croissance: 1.6,  desc: 'Manifs 8 % moins fortes chacune, et on les voit venir plus tôt.' },
    ecole:        { nom: 'École privée',       emoji: '🏫', prix: 350, max: 6,  croissance: 1.5,  desc: '+3 de bonne humeur et +5 % d’impôts chacune (habitants mieux formés).' },
    usine:        { nom: 'Usine',              emoji: '🏭', prix: 400, max: 8,  croissance: 1.4,  parMairie: 2, desc: '+8 % d’impôts chacune… mais ça pollue : −5 de bonne humeur.' },
    stade:        { nom: 'Stade',              emoji: '🏟️', prix: 1500, max: 2, croissance: 2.5,  desc: '+8 de bonne humeur et +500 habitants possibles. Les supporters adorent !' },
    parc:         { nom: 'Parc',               emoji: '🌳', prix: 80,  max: 10, croissance: 1.2,  parMairie: 2, desc: '+1 de bonne humeur par parc.' },
  };
  const PRIX_ROUTE = 15;
  // Bâtiments qui prennent plusieurs cases (les autres cases pointent vers la case principale : « @x,y »)
  const EMPRISE = { stade: 2 };
  const casesDe = (type, x, y) => { const n = EMPRISE[type] || 1, l = []; for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) l.push([x + i, y + k]); return l; };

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

  // Chaque camp a ses propres noms, troupes et ennemis (les chiffres restent les mêmes : c'est équilibré).
  const CAMPS = {
    droite: {
      nom: 'Droite', emoji: '🔵', ennemis: 'les gauchos', face: 'aux gauchos', de: 'des gauchos', menaces: null,
      bat: {
        commissariat: { nom: 'Commissariat', emoji: '🚓', desc: 'Débloque CRS (1) et gendarmes mobiles (3). +10 % de défense par niveau.' },
        caserne: { nom: 'Caserne', emoji: '🪖', desc: 'Débloque soldats (1), paras (2), blindés (3) et Rafale (5).' },
        cameras: { nom: 'Vidéosurveillance', emoji: '📹', desc: 'Manifs 8 % moins fortes par niveau, et on les voit venir plus tôt.' },
      },
      unites: {},
      attaque: (a, c) => `⚔️ ${a.nom} (${a.ville.nom}) envoie ses troupes sur ${c.ville.nom} !`,
      prime: 'de subvention de l’État',
    },
    gauche: {
      nom: 'Gauche', emoji: '🌹', ennemis: 'les réacs', face: 'aux réacs', de: 'des réacs',
      menaces: [
        'Le préfet envoie les CRS évacuer la place', 'La manif des patrons bloque le centre', 'Les identitaires débarquent',
        'Les chasseurs en colère envahissent la mairie', 'Les promoteurs veulent bétonner le parc', 'Un huissier vient saisir la Bourse du travail',
        'Les bourgeois en SUV bloquent le périph', 'Le gouvernement dégaine un 49.3', 'Les anti-vélos manifestent contre les pistes cyclables',
        'Les agriculteurs déversent du fumier devant la mairie', 'Une manif « Moins d’impôts pour les riches » déboule',
      ],
      bat: {
        logements: { nom: 'Logements sociaux', emoji: '🏘️' },
        commissariat: { nom: 'Bourse du travail', emoji: '✊', desc: 'Débloque syndicalistes (1) et cheminots grévistes (3). +10 % de défense chacune.' },
        caserne: { nom: 'QG militant', emoji: '🏴', desc: 'Débloque étudiants (1), black bloc (2), camion sono (3) et montgolfière (5).' },
        fetes: { nom: 'Fête populaire', emoji: '🎪' },
        cameras: { nom: 'Radio libre', emoji: '📻', desc: 'Attaques de la droite 8 % moins fortes chacune, et on les voit venir plus tôt.' },
        parc: { nom: 'Jardin partagé', emoji: '🌻' },
        ecole: { nom: 'École publique', emoji: '🏫' },
        usine: { nom: 'Coopérative ouvrière', emoji: '🏭', desc: '+8 % d’impôts chacune (autogérée !)… mais ça pollue : −5 de bonne humeur.' },
        stade: { nom: 'Stade populaire', emoji: '🏟️' },
      },
      unites: {
        police:   { nom: 'Militant associatif', emoji: '🙋' },
        crs:      { nom: 'Syndicaliste', emoji: '📣' },
        gendarme: { nom: 'Cheminot gréviste', emoji: '🚂' },
        soldat:   { nom: 'Étudiant mobilisé', emoji: '🎓' },
        para:     { nom: 'Black bloc', emoji: '🖤' },
        blinde:   { nom: 'Camion sono', emoji: '🚚' },
        rafale:   { nom: 'Montgolfière militante', emoji: '🎈' },
      },
      attaque: (a, c) => `✊ ${a.nom} (${a.ville.nom}) lance une occupation de ${c.ville.nom} !`,
      prime: 'de dons solidaires',
    },
  };
  const campDe = j => CAMPS[j.camp] || CAMPS.droite;
  const infoBat = (j, k) => ({ ...BATIMENTS[k], ...(campDe(j).bat[k] || {}) });
  const infoUnite = (j, k) => ({ ...UNITES[k], ...(campDe(j).unites[k] || {}) });
  let menacesAjoutees = { gauche: [], droite: [] };
  const menacesDe = j => (campDe(j).menaces || MANIFS).concat(menacesAjoutees[j.camp === 'gauche' ? 'gauche' : 'droite'] || []);
  const BONUS_IDEOLOGIE = 1.2; // +20 % quand on attaque le camp d'en face
  const EMBLEMES = ['🏛️', '🦁', '🐓', '⚓', '🌻', '🏰', '🍷', '🐟', '🌹', '✊', '🦅', '⚜️', '🐗', '🍀', '⭐', '🔥'];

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

  function dureeTrajet(a, b) { return clamp(12 + distanceKm(a, b) / 15, 12, 60); }

  function prixBatiment(type, niveau) { return Math.round(BATIMENTS[type].prix * Math.pow(BATIMENTS[type].croissance, niveau)); }
  function maxBatiment(j, type) {
    const B = BATIMENTS[type];
    if (type === 'mairie') return B.max;
    return Math.min(B.max, B.parMairie ? B.parMairie * j.bat.mairie + 2 : j.bat.mairie + 1);
  }

  // ----- La grille de la ville -----
  const tailleGrille = j => 12 + 2 * j.bat.mairie;
  const cle = (x, y) => x + ',' + y;
  function nouvelleGrille() {
    const n = 14, c = 7, cases = {};
    for (let i = 0; i < n; i++) { cases[cle(i, c)] = 'route'; cases[cle(c, i)] = 'route'; }
    cases[cle(c - 1, c - 1)] = 'mairie';
    cases[cle(c + 1, c - 1)] = 'commissariat';
    return { taille: n, cases };
  }
  function grilleDe(j) {
    if (!j.grille) {
      j.grille = nouvelleGrille();
      // ancienne partie : on pose les bâtiments déjà construits
      for (const k in j.bat) for (let i = (k === 'commissariat' ? 1 : 0); i < (k === 'mairie' ? 0 : j.bat[k]); i++) { const p = emplacementLibre(j); if (p) j.grille.cases[cle(p[0], p[1])] = k; }
    }
    // la ville s'agrandit avec la mairie (une rangée de plus tout autour)
    while (j.grille.taille < tailleGrille(j)) {
      const cases = {};
      for (const k in j.grille.cases) {
        const [x, y] = k.split(',').map(Number); let v = j.grille.cases[k];
        if (v[0] === '@') { const [a, b] = v.slice(1).split(',').map(Number); v = '@' + cle(a + 1, b + 1); }
        cases[cle(x + 1, y + 1)] = v;
      }
      j.grille = { taille: j.grille.taille + 2, cases };
    }
    return j.grille;
  }
  const dansGrille = (g, x, y) => x >= 0 && y >= 0 && x < g.taille && y < g.taille;
  function auBordDuneRoute(g, x, y) {
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => g.cases[cle(x + dx, y + dy)] === 'route');
  }
  function emplacementLibre(j, pourRoute) {
    const g = j.grille, libres = [];
    for (let x = 0; x < g.taille; x++) for (let y = 0; y < g.taille; y++)
      if (!g.cases[cle(x, y)] && auBordDuneRoute(g, x, y)) libres.push([x, y]);
    if (!libres.length) return null;
    // les robots construisent plutôt près du centre
    const c = g.taille / 2;
    libres.sort((a, b) => Math.hypot(a[0] - c, a[1] - c) - Math.hypot(b[0] - c, b[1] - c) + (Math.random() - 0.5) * (pourRoute ? 8 : 3));
    return libres[0];
  }
  function emplacementLarge(j, type) {
    const g = j.grille, ok = [];
    for (let x = 0; x < g.taille; x++) for (let y = 0; y < g.taille; y++) {
      const e = casesDe(type, x, y);
      if (e.every(([p, q]) => dansGrille(g, p, q) && !g.cases[cle(p, q)]) && e.some(([p, q]) => auBordDuneRoute(g, p, q))) ok.push([x, y]);
    }
    return ok.length ? ok[Math.floor(Math.random() * ok.length)] : null;
  }
  function retirerUnBatiment(j, type) {
    const g = grilleDe(j);
    const cases = Object.keys(g.cases).filter(k => g.cases[k] === type);
    if (cases.length) effacer(g, cases[Math.floor(Math.random() * cases.length)]);
  }
  function effacer(g, k) {
    const type = g.cases[k]; if (!type) return;
    if (type[0] === '@') return effacer(g, type.slice(1));
    const [x, y] = k.split(',').map(Number);
    for (const [a, b] of casesDe(type, x, y)) delete g.cases[cle(a, b)];
  }

  // ----- Les saisons : tout s'arrête et repart à zéro à chaque élection présidentielle -----
  // (heure de Paris : fin du second tour, à l'annonce des résultats)
  const SAISONS = [
    { nom: 'Présidentielle 2027', fin: Date.parse('2027-05-02T20:00:00+02:00'), date: 'dimanche 2 mai 2027' },
    { nom: 'Présidentielle 2032', fin: Date.parse('2032-04-25T20:00:00+02:00'), date: 'avril 2032' }, // date à confirmer
  ];
  function saisonActuelle(maintenant) {
    const t = maintenant ?? Date.now();
    return SAISONS.find(x => x.fin > t) || { nom: 'Prochaine présidentielle', fin: t + 5 * 365 * 864e5, date: 'dans 5 ans' };
  }
  const saisonFinie = (s, maintenant) => !!s.finSaison && (maintenant ?? Date.now()) >= s.finSaison;

  function nouvellePartie(opts) {
    const saison = saisonActuelle();
    return {
      saison: saison.nom,
      finSaison: saison.fin,
      v: 1,
      code: opts.code,
      duree: opts.duree ?? 30 * 60,   // secondes, 0 = jusqu’à la présidentielle
      treve: opts.treve ?? 180,       // pas d'attaques entre joueurs au début
      vitesse: opts.vitesse || 1,
      t: 0,
      fini: false,
      joueurs: {},
      ordre: [],
      convois: [],
      alliances: [],
      invitations: [],
      communes: creerCommunes(),
      pointChaud: null,
      prochainPointChaud: 150,
      trophees: { gauche: 0, droite: 0 },
      journal: [],
      chat: [],
      prochainId: 1,
    };
  }

  // ----- Le front : les communes de la région à conquérir pour son camp -----
  // inf va de −100 (100 % à gauche) à +100 (100 % à droite). Au-delà de ±SEUIL_PRISE, la commune est prise.
  const SEUIL_PRISE = 35, DUREE_GARNISON = 30, BONUS_COMMUNE = 0.03, BONUS_COMMUNES_MAX = 0.6;
  const POINTS_CHAUDS = ['Élection municipale anticipée', 'Grand débat télévisé', 'Référendum local', 'Fête de la musique', 'Marché du dimanche',
    'Inauguration du nouveau Super U', 'Finale de la coupe de foot', 'Foire aux bestiaux', 'Concert gratuit sur la place', 'Fermeture de l’usine'];
  function creerCommunes() { return VILLES.map(v => ({ nom: v.nom, lon: v.lon, lat: v.lat, inf: 0, garnison: [] })); }
  const campInf = inf => inf >= SEUIL_PRISE ? 'droite' : inf <= -SEUIL_PRISE ? 'gauche' : null;
  const sensCamp = camp => camp === 'gauche' ? -1 : 1;
  const communeDe = (s, nom) => (s.communes || []).find(c => c.nom === nom) || null;
  function campGarnison(s, c) { for (const g of c.garnison) if (s.joueurs[g.de]) return s.joueurs[g.de].camp; return null; }
  function pression(unites) { let p = 0; for (const k in unites) if (UNITES[k]) p += (UNITES[k].atk + UNITES[k].def / 2) * unites[k]; return p; }
  function defGarnison(s, c) { let d = 0; for (const g of c.garnison) for (const k in g.unites) if (UNITES[k]) d += UNITES[k].def * g.unites[k]; return d; }
  // vitesse de conquête (points d'influence par seconde) d'une garnison
  const vitesseInf = (p, chaud) => clamp(1.5 + p / 6, 1.5, 12) * (chaud ? 2 : 1);
  function renvoyer(s, c, g) {
    const j = s.joueurs[g.de]; if (!j || !nbUnites(g.unites)) return;
    const d = dureeTrajet(c, j.ville);
    s.convois.push({ id: s.prochainId++, de: g.de, vers: null, commune: c.nom, unites: g.unites, depart: s.t, arrivee: s.t + d, retour: true, butin: 0 });
  }
  function scoreCamps(s) {
    const r = { gauche: { communes: 0, villes: 0, trophees: 0, total: 0 }, droite: { communes: 0, villes: 0, trophees: 0, total: 0 } };
    for (const c of s.communes || []) { const k = campInf(c.inf); if (k) r[k].communes++; }
    for (const id of s.ordre) { const j = s.joueurs[id]; r[j.camp === 'gauche' ? 'gauche' : 'droite'].villes++; }
    for (const k of ['gauche', 'droite']) { r[k].trophees = (s.trophees || {})[k] || 0; r[k].total = r[k].communes + 2 * r[k].villes + 3 * r[k].trophees; }
    return r;
  }
  function majCommunes(s, dt) {
    if (!s.communes) s.communes = creerCommunes().filter(c => s.ordre.every(id => distanceKm(c, s.joueurs[id].ville) >= 30 && c.nom !== s.joueurs[id].ville.nom));
    if (!s.trophees) s.trophees = { gauche: 0, droite: 0 };
    if (s.prochainPointChaud === undefined) s.prochainPointChaud = s.t + 60;
    const pc = s.pointChaud;
    for (const c of s.communes) {
      // les garnisons rentrent quand leur temps est fini
      for (const g of c.garnison.filter(g => s.t >= g.fin || !s.joueurs[g.de])) renvoyer(s, c, g);
      c.garnison = c.garnison.filter(g => s.t < g.fin && s.joueurs[g.de]);
      const camp = campGarnison(s, c);
      const avant = campInf(c.inf);
      if (camp) {
        let p = 0; for (const g of c.garnison) p += pression(g.unites);
        c.inf = clamp(c.inf + sensCamp(camp) * vitesseInf(p, pc && pc.nom === c.nom) * dt, -100, 100);
      }
      const apres = campInf(c.inf);
      if (apres !== avant) {
        const qui = [...new Set(c.garnison.map(g => s.joueurs[g.de]).filter(Boolean))];
        if (apres) {
          for (const j of qui) { j.argent += 150; j.stats.communes = (j.stats.communes || 0) + 1; }
          log(s, `🚩 ${c.nom} passe ${apres === 'gauche' ? 'à GAUCHE 🌹' : 'à DROITE 🔵'} !${qui.length ? ` Bravo ${qui.map(j => j.nom).join(', ')} (+150 €)` : ''}`, null);
        } else log(s, `⚠️ ${c.nom} redevient neutre : ${avant === 'gauche' ? 'la gauche' : 'la droite'} l’a perdue !`, null);
      }
    }
    // Bonus pour tout le camp : chaque commune tenue rapporte des impôts à tous ses maires
    const sc = scoreCamps(s);
    for (const id of s.ordre) { const j = s.joueurs[id]; j.bonusCamp = Math.min(BONUS_COMMUNES_MAX, BONUS_COMMUNE * sc[j.camp === 'gauche' ? 'gauche' : 'droite'].communes); }
    // Points chauds : une commune disputée où tout se joue pendant 90 s
    if (pc && s.t >= pc.fin) {
      const c = communeDe(s, pc.nom), k = c && campInf(c.inf);
      if (k) {
        s.trophees[k]++;
        for (const id of s.ordre) { const j = s.joueurs[id]; if (j.camp === k) j.argent += 400; }
        log(s, `🏆 ${pc.titre} à ${pc.nom} : ${k === 'gauche' ? 'la GAUCHE 🌹' : 'la DROITE 🔵'} l’emporte ! +400 € pour tous ses maires et +1 trophée.`, null);
      } else log(s, `🤷 ${pc.titre} à ${pc.nom} : personne ne l’emporte, la commune reste neutre.`, null);
      s.pointChaud = null; s.prochainPointChaud = s.t + rnd(100, 140);
    }
    if (!s.pointChaud && s.t >= s.prochainPointChaud && s.communes.length && s.ordre.length) {
      const cand = [...s.communes].sort((a, b) => Math.abs(a.inf) - Math.abs(b.inf) + rnd(-25, 25));
      const c = cand[0];
      s.pointChaud = { nom: c.nom, titre: POINTS_CHAUDS[Math.floor(Math.random() * POINTS_CHAUDS.length)], debut: s.t, fin: s.t + 90 };
      log(s, `🔥 POINT CHAUD : ${s.pointChaud.titre} à ${c.nom} ! Le camp qui tient la commune dans 90 s gagne un trophée (et la conquête y va 2× plus vite).`, null);
    }
  }

  function villeLibre(s, nom) { return !Object.values(s.joueurs).some(j => j.ville.nom === nom); }

  // Contour de la France (lon, lat) : sert à dessiner la carte et à vérifier qu'une ville est bien dedans
  const GEO = {
    FRANCE: [[2.37,51.05],[2.55,51.09],[3.15,50.78],[3.7,50.35],[4.15,50.28],[4.83,50.16],[4.95,49.8],[5.45,49.5],[5.8,49.55],[6.36,49.46],[7.0,49.15],[8.2,48.97],[7.8,48.5],[7.58,48.0],[7.55,47.58],[7.0,47.5],[6.45,47.0],[6.1,46.6],[6.1,46.25],[6.8,46.4],[6.86,45.85],[7.1,45.25],[6.63,45.0],[7.0,44.25],[7.53,43.79],[7.27,43.68],[6.65,43.2],[5.93,43.08],[5.37,43.25],[4.85,43.35],[4.0,43.55],[3.4,43.28],[3.05,43.0],[3.17,42.43],[2.6,42.35],[1.75,42.5],[0.7,42.85],[-0.3,42.8],[-1.4,43.05],[-1.78,43.37],[-1.5,43.5],[-1.25,44.2],[-1.25,44.65],[-1.08,45.55],[-1.2,46.15],[-1.8,46.5],[-2.15,46.9],[-2.2,47.25],[-2.55,47.3],[-3.0,47.5],[-3.55,47.7],[-4.35,47.8],[-4.5,48.0],[-4.78,48.35],[-4.6,48.6],[-3.9,48.7],[-3.0,48.8],[-2.05,48.7],[-1.55,48.65],[-1.6,49.2],[-1.95,49.7],[-1.25,49.67],[-1.1,49.35],[-0.2,49.3],[0.0,49.42],[0.05,49.53],[0.2,49.72],[1.2,49.97],[1.6,50.35],[1.6,50.75],[1.85,50.95]],
    CORSE: [[9.4,43.0],[9.55,42.7],[9.55,42.1],[9.3,41.6],[9.15,41.38],[8.8,41.55],[8.6,41.9],[8.6,42.25],[8.95,42.6],[9.3,42.7]],
    FLEUVES: [
      [[-2.2,47.27],[-1.55,47.22],[-0.55,47.4],[0.69,47.39],[1.9,47.9],[2.9,47.4],[3.16,46.99],[4.07,46.04],[3.9,45.0]],
      [[0.1,49.45],[1.1,49.44],[2.35,48.85],[3.4,48.5],[4.07,48.3],[4.7,47.8]],
      [[6.1,46.2],[5.4,45.9],[4.83,45.75],[4.9,44.93],[4.8,43.95],[4.65,43.4]],
      [[-1.08,45.55],[-0.57,44.84],[0.62,44.2],[1.44,43.6],[0.7,42.95]],
      [[7.58,47.6],[7.6,48.3],[8.2,48.97]],
    ],
    REGIONS: [['BRETAGNE', -3.0, 48.2], ['NORMANDIE', 0.3, 48.95], ['HAUTS-DE-FRANCE', 2.8, 50.15], ['GRAND EST', 5.4, 48.9], ['PAYS DE LA LOIRE', -0.9, 47.6],
      ['CENTRE', 1.7, 47.35], ['BOURGOGNE', 4.3, 47.3], ['NOUVELLE-AQUITAINE', 0.1, 45.3], ['AUVERGNE-RHÔNE-ALPES', 4.4, 45.4], ['OCCITANIE', 2.4, 43.9], ['PROVENCE', 6.2, 43.95], ['CORSE', 9.05, 42.25]],
  };
  const proj = (lon, lat) => [(lon + 5.3) * 0.688 * 93 + 60, (51.35 - lat) * 93 + 20];
  const projInverse = (x, y) => [(x - 60) / (0.688 * 93) - 5.3, 51.35 - (y - 20) / 93];
  function dansPolygone(lon, lat, poly) {
    let dedans = false;
    for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) {
      const [xi, yi] = poly[i], [xk, yk] = poly[k];
      if ((yi > lat) !== (yk > lat) && lon < (xk - xi) * (lat - yi) / (yk - yi) + xi) dedans = !dedans;
    }
    return dedans;
  }
  const dansRegion = (lon, lat) => [GEO.FRANCE, GEO.CORSE].some(p => dansPolygone(lon, lat, p));

  function nettoyerNom(n, defaut) { return String(n || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || defaut; }

  function ajouterJoueur(s, { id, nom, ville, bot, camp, couleur, embleme }) {
    if (s.joueurs[id]) { s.joueurs[id].nom = nettoyerNom(nom, s.joueurs[id].nom); return s.joueurs[id]; }
    const prises = Object.values(s.joueurs).map(j => j.ville);
    const loin = x => prises.length ? Math.min(...prises.map(p => distanceKm(p, x))) : 999;
    let v = null;
    if (ville && typeof ville === 'object' && isFinite(ville.lon) && isFinite(ville.lat) && dansRegion(+ville.lon, +ville.lat)) {
      // Ville créée par le joueur : son nom, l'endroit choisi sur la carte (décalée si trop près d'une autre)
      v = { nom: nettoyerNom(ville.nom, 'Ma ville'), lon: +ville.lon, lat: +ville.lat };
      for (let essai = 0; essai < 60 && loin(v) < 35; essai++) {
        const lon = v.lon + rnd(-0.4, 0.4), lat = v.lat + rnd(-0.3, 0.3);
        if (dansRegion(lon, lat)) { v.lon = lon; v.lat = lat; }
      }
      if (loin(v) < 20) v = null;
      else { let n = v.nom, i = 2; while (!villeLibre(s, n)) n = v.nom + ' ' + i++; v.nom = n; }
    } else if (typeof ville === 'string') v = VILLES.find(x => x.nom === ville && villeLibre(s, x.nom) && loin(x) >= 20) || null;
    if (!v) {
      // la commune libre la plus éloignée des autres maires (avec un peu de hasard)
      const libres = VILLES.filter(x => villeLibre(s, x.nom));
      libres.sort((a, b) => loin(b) - loin(a));
      v = libres[Math.floor(Math.random() * Math.min(4, libres.length))];
      if (ville && ville.nom && villeLibre(s, nettoyerNom(ville.nom, ''))) v = { ...v, nom: nettoyerNom(ville.nom, v.nom) };
    }
    // la commune où s'installe le maire (et ses voisines immédiates) quitte le front
    if (s.communes) {
      for (const c of s.communes.filter(c => distanceKm(c, v) < 30 || c.nom === v.nom)) for (const g of c.garnison) renvoyer(s, c, g);
      s.communes = s.communes.filter(c => distanceKm(c, v) >= 30 && c.nom !== v.nom);
      if (s.pointChaud && !communeDe(s, s.pointChaud.nom)) s.pointChaud = null;
    }
    // sans camp choisi (robots) : on renforce le camp qui a le moins de maires
    if (camp !== 'gauche' && camp !== 'droite') {
      const n = { gauche: 0, droite: 0 }; for (const x of Object.values(s.joueurs)) n[x.camp === 'gauche' ? 'gauche' : 'droite']++;
      camp = n.gauche < n.droite ? 'gauche' : n.droite < n.gauche ? 'droite' : (Math.random() < 0.5 ? 'gauche' : 'droite');
    }
    const couleursPrises = Object.values(s.joueurs).map(j => j.couleur);
    if (!COULEURS.includes(couleur) || couleursPrises.includes(couleur)) couleur = COULEURS.find(c => !couleursPrises.includes(c)) || COULEURS[s.ordre.length % COULEURS.length];
    const j = {
      id, nom: nettoyerNom(nom, 'Maire'), bot: !!bot,
      camp,
      embleme: EMBLEMES.includes(embleme) ? embleme : bot ? EMBLEMES[Math.floor(Math.random() * EMBLEMES.length)] : '🏛️',
      ville: v, couleur,
      argent: 600, pop: 1000, humeur: 60, impots: 'normal',
      bat: { mairie: 1, logements: 0, commissariat: 1, caserne: 0, fetes: 0, barricades: 0, cameras: 0, parc: 0, ecole: 0, usine: 0, stade: 0 },
      grille: nouvelleGrille(),
      unites: { police: 4, crs: 0, gendarme: 0, soldat: 0, para: 0, blinde: 0, rafale: 0 },
      prochaineManif: s.t + 75 + rnd(0, 20), manifAnnoncee: null,
      stats: { manifsGagnees: 0, manifsPerdues: 0, victoires: 0, defaites: 0, pille: 0, communes: 0, batailles: 0 },
      enLigne: true,
    };
    s.joueurs[id] = j; s.ordre.push(id);
    log(s, `🎗️ ${j.nom} est élu(e) maire de ${v.nom} (${CAMPS[j.camp].emoji} ${CAMPS[j.camp].nom}) !`, null);
    return j;
  }

  function log(s, txt, pour) {
    s.journal.push({ id: s.prochainId++, t: Math.round(s.t), txt, pour: pour || null });
    if (s.journal.length > 120) s.journal.splice(0, s.journal.length - 120);
  }

  // ----- Contenu ajouté pendant la partie par l'IA -----
  // Les bâtiments ajoutés ont des effets simples, bornés, qui s'additionnent.
  function effetsAjouts(j) {
    const e = { humeur: 0, impots: 0, habitants: 0, defense: 0, manifs: 0 };
    for (const k in BATIMENTS) {
      const B = BATIMENTS[k], n = j.bat[k] || 0;
      if (!B.ia || !n) continue;
      for (const f in e) e[f] += (B.effets[f] || 0) * n;
    }
    return e;
  }
  const couleurOk = (c, d) => /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : d;
  const texte = (t, n, d = '') => String(t || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n) || d;
  const emojiOk = (e, d) => { const t = String(e || '').trim(); return t && [...t].length <= 4 && !/[A-Za-z0-9<>]/.test(t) ? t : d; };
  const num = (v, a, b, d) => { v = Number(v); return isFinite(v) ? clamp(v, a, b) : d; };
  const idDe = (prefixe, nom, exist) => { let base = prefixe + '_' + nom.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 20); let id = base, i = 2; while (exist[id]) id = base + '_' + i++; return id; };
  const FORMES = ['maison', 'immeuble', 'hangar', 'tour', 'dome', 'tente', 'arbre'];

  // Ajoute au jeu ce que l'IA a proposé, en bornant tous les chiffres (l'IA ne peut pas casser l'équilibre).
  function ajouterContenu(s, prop, demandeurId) {
    s.mods = s.mods || { batiments: {}, unites: {}, menaces: { gauche: [], droite: [] } };
    const dem = s.joueurs[demandeurId], fait = [];
    const campOk = c => (c === 'gauche' || c === 'droite') ? c : 'tous';
    for (const b of (prop.batiments || []).slice(0, 3)) {
      if (Object.keys(s.mods.batiments).length >= 25) break;
      const nom = texte(b.nom, 24); if (!nom) continue;
      const ef = b.effets || {};
      const def = {
        ia: true, nom, emoji: emojiOk(b.emoji, '🏢'), desc: texte(b.description, 140, 'Ajouté par l’IA.'),
        prix: Math.round(num(b.prix, 50, 3000, 300)), max: Math.round(num(b.max, 1, 10, 3)), croissance: 1.4, camp: campOk(b.camp),
        effets: { humeur: num(ef.humeur, -10, 12, 0), impots: num(ef.impots_pct, -10, 15, 0) / 100, habitants: Math.round(num(ef.habitants, 0, 1200, 0)), defense: num(ef.defense_pct, 0, 20, 0) / 100, manifs: num(ef.manifs_pct, -12, 0, 0) / 100 },
        apparence: { forme: FORMES.includes((b.apparence || {}).forme) ? b.apparence.forme : 'hangar', mur: couleurOk((b.apparence || {}).couleur_mur, '#d9d4c7'), toit: couleurOk((b.apparence || {}).couleur_toit, '#8a8578'), hauteur: Math.round(num((b.apparence || {}).hauteur, 4, 30, 12)) },
      };
      // un bâtiment doit avoir un vrai prix : plus il est fort, plus il coûte
      const force = Math.abs(def.effets.humeur) * 25 + def.effets.impots * 3000 + def.effets.habitants * 0.4 + def.effets.defense * 3000 + -def.effets.manifs * 3000;
      def.prix = Math.max(def.prix, Math.round(force));
      const id = idDe('ia', nom, BATIMENTS);
      s.mods.batiments[id] = def; fait.push(`${def.emoji} ${nom}`);
    }
    for (const u of (prop.unites || []).slice(0, 3)) {
      if (Object.keys(s.mods.unites).length >= 15) break;
      const nom = texte(u.nom, 24); if (!nom) continue;
      const atk = Math.round(num(u.attaque, 0, 80, 5)), def = Math.round(num(u.defense, 0, 50, 5));
      const prixMin = Math.round((atk + def) * 18);
      const req = ['commissariat', 'caserne'].includes(u.batiment_requis) ? [u.batiment_requis, Math.round(num(u.niveau_requis, 1, 5, 1))] : null;
      const t = u.tenue || {};
      const d = {
        ia: true, nom, emoji: emojiOk(u.emoji, '🧑'), prix: Math.max(prixMin, Math.round(num(u.prix, 30, 4000, 200))), atk, def,
        entretien: Math.round(Math.max(num(u.entretien, 0.1, 10, 1), (atk + def) * 0.045) * 100) / 100, req, camp: campOk(u.camp),
        tenue: { habit: couleurOk(t.couleur_habit, '#6d6875'), jambes: couleurOk(t.couleur_jambes, '#334155'), casque: t.couleur_casque ? couleurOk(t.couleur_casque, null) : null, cap: 10, vitesse: 12 },
      };
      const id = idDe('iu', nom, UNITES);
      s.mods.unites[id] = d; fait.push(`${d.emoji} ${nom}`);
    }
    for (const m of (prop.menaces || []).slice(0, 3)) {
      const txt = texte(m.texte, 70); if (!txt) continue;
      const camps = m.camp === 'gauche' || m.camp === 'droite' ? [m.camp] : ['gauche', 'droite'];
      for (const c of camps) if (s.mods.menaces[c].length < 30) s.mods.menaces[c].push(txt);
      fait.push(`📢 « ${txt} »`);
    }
    for (const e of (prop.evenements || []).slice(0, 2)) {
      const titre = texte(e.titre, 80); if (!titre) continue;
      const ef = e.effets || {};
      const cibles = Object.values(s.joueurs).filter(j => e.cible === 'demandeur' ? j.id === demandeurId : e.cible === 'gauche' || e.cible === 'droite' ? j.camp === e.cible : true);
      const ar = Math.round(num(ef.argent, -1500, 2000, 0)), hu = num(ef.humeur, -15, 15, 0), hab = Math.round(num(ef.habitants, -1500, 1500, 0));
      for (const j of cibles) { j.argent += ar; j.humeur = clamp(j.humeur + hu, 0, 100); j.pop = Math.max(200, j.pop + hab); }
      const det = [ar && `${ar > 0 ? '+' : ''}${ar} €`, hu && `${hu > 0 ? '+' : ''}${Math.round(hu)} humeur`, hab && `${hab > 0 ? '+' : ''}${hab} habitants`].filter(Boolean).join(', ');
      log(s, `🎲 Événement : ${titre}${det ? ` (${det}, pour ${e.cible === 'demandeur' && dem ? dem.ville.nom : e.cible === 'gauche' ? 'les villes de gauche' : e.cible === 'droite' ? 'les villes de droite' : 'tout le monde'})` : ''}`, null);
      fait.push(`🎲 ${titre}`);
    }
    appliquerMods(s);
    return fait;
  }
  // Recopie le contenu ajouté dans les tables du jeu (chez l'hôte et chez chaque joueur)
  function appliquerMods(s) {
    if (!s || !s.mods) return;
    menacesAjoutees = s.mods.menaces;
    for (const k in s.mods.batiments) if (!BATIMENTS[k]) BATIMENTS[k] = s.mods.batiments[k];
    for (const k in s.mods.unites) if (!UNITES[k]) UNITES[k] = s.mods.unites[k];
  }
  const autoriseCamp = (j, X) => !X.camp || X.camp === 'tous' || X.camp === (j.camp || 'droite');

  function puissanceDef(j) {
    let d = 0;
    for (const k in UNITES) d += UNITES[k].def * (j.unites[k] || 0);
    return d * (1 + 0.1 * j.bat.commissariat + 0.15 * j.bat.barricades + effetsAjouts(j).defense);
  }
  function puissanceAtk(unites) {
    let a = 0;
    for (const k in UNITES) a += UNITES[k].atk * (unites[k] || 0);
    return a;
  }
  // À gauche on accepte mieux les impôts hauts, à droite on adore les impôts bas
  function humeurImpots(j, niveau) {
    const h = IMPOTS[niveau].humeur;
    if (j.camp === 'gauche' && niveau === 'hauts') return -10;
    if (j.camp !== 'gauche' && niveau === 'bas') return 22;
    return h;
  }
  function revenu(j) {
    return j.pop / 100 * IMPOTS[j.impots].mult * (0.5 + j.humeur / 100) * (1 + 0.15 * (j.bat.mairie - 1) + 0.05 * (j.bat.ecole || 0) + 0.08 * (j.bat.usine || 0) + effetsAjouts(j).impots + (j.bonusCamp || 0));
  }
  function entretien(j) {
    let e = 0;
    for (const k in UNITES) e += UNITES[k].entretien * (j.unites[k] || 0);
    return e;
  }
  function popMax(j) { return 1000 + 400 * j.bat.logements + 500 * (j.bat.stade || 0) + effetsAjouts(j).habitants; }
  function score(j) {
    let b = 0; for (const k in j.bat) b += j.bat[k];
    return Math.round(j.pop / 10 + b * 25 + j.stats.victoires * 150 + j.stats.manifsGagnees * 40 + j.stats.pille / 20 + (j.stats.communes || 0) * 60 + (j.stats.batailles || 0) * 80);
  }
  function forceManif(s, j) {
    const min = Math.min(s.t / 60, 45); // plafonnée : une saison peut durer des mois
    const base = 14 + min * 9 + Math.pow(min, 1.5) * 1.6;
    return base * (1 + (60 - j.humeur) / 80) * Math.max(0.3, 1 - 0.08 * j.bat.cameras + effetsAjouts(j).manifs) * (0.5 + j.pop / 4000);
  }

  // ----- Alliances entre villes du même camp -----
  const TAILLE_ALLIANCE = 4, PART_RENFORT = 0.2;
  function allianceDe(s, id) { return (s.alliances || []).find(a => a.membres.includes(id)) || null; }
  function allies(s, id) { const a = allianceDe(s, id); return a ? a.membres.filter(m => m !== id && s.joueurs[m]) : []; }
  const sontAllies = (s, a, b) => a !== b && allies(s, a).includes(b);
  // Les alliés envoient une partie de leurs forces quand un des leurs est attaqué
  function renforts(s, id) {
    let total = 0; const noms = [];
    for (const m of allies(s, id)) { const r = puissanceDef(s.joueurs[m]) * PART_RENFORT; if (r >= 1) { total += r; noms.push(s.joueurs[m].ville.nom); } }
    return { total, noms };
  }
  // Petites colonnes visibles sur la carte : les renforts qui partent aider un allié
  function envoyerRenfortsVisibles(s, id, arrivee) {
    const cible = s.joueurs[id];
    for (const m of allies(s, id)) {
      const a = s.joueurs[m], u = {};
      for (const k in a.unites) { const n = Math.ceil((a.unites[k] || 0) * PART_RENFORT); if (n > 0 && UNITES[k]) u[k] = n; }
      if (!nbUnites(u)) continue;
      const duree = Math.max(4, Math.min(dureeTrajet(a.ville, cible.ville), arrivee - s.t));
      s.convois.push({ id: s.prochainId++, de: m, vers: id, unites: u, depart: arrivee - duree, arrivee, retour: false, renfort: true });
    }
  }
  function nouvelleAlliance(s, a, b) {
    const al = { id: s.prochainId++, nom: `Alliance ${s.joueurs[a].ville.nom}–${s.joueurs[b].ville.nom}`.slice(0, 40), membres: [a, b], camp: s.joueurs[a].camp };
    s.alliances.push(al); return al;
  }
  function quitterAlliance(s, id) {
    const al = allianceDe(s, id); if (!al) return;
    al.membres = al.membres.filter(m => m !== id);
    if (al.membres.length < 2) s.alliances = s.alliances.filter(x => x !== al);
  }

  // ----- Actions des joueurs -----
  function action(s, id, a) {
    const j = s.joueurs[id];
    if (!j || s.fini || !a) return { ok: false, msg: 'Action impossible.' };
    switch (a.type) {
      case 'construire': {
        if (!BATIMENTS[a.bat]) return { ok: false };
        if (!autoriseCamp(j, BATIMENTS[a.bat])) return { ok: false, msg: 'Réservé à l’autre camp !' };
        const B = infoBat(j, a.bat), g = grilleDe(j);
        const niv = j.bat[a.bat] || 0;
        if (niv >= B.max) return { ok: false, msg: 'Maximum atteint.' };
        if (j.bat[a.bat] === undefined) j.bat[a.bat] = 0;
        if (niv >= maxBatiment(j, a.bat)) return { ok: false, msg: 'Agrandis d’abord la mairie.' };
        const p = prixBatiment(a.bat, niv);
        if (j.argent < p) return { ok: false, msg: 'Pas assez d’argent.' };
        if (a.bat !== 'mairie') {
          const x = Math.floor(a.x), y = Math.floor(a.y);
          const emprise = casesDe(a.bat, x, y);
          if (!emprise.every(([p, q]) => dansGrille(g, p, q))) return { ok: false, msg: 'Hors de la ville.' };
          if (emprise.some(([p, q]) => g.cases[cle(p, q)])) return { ok: false, msg: emprise.length > 1 ? `Il faut ${EMPRISE[a.bat]}×${EMPRISE[a.bat]} cases libres.` : 'Cette case est déjà prise.' };
          if (!emprise.some(([p, q]) => auBordDuneRoute(g, p, q))) return { ok: false, msg: 'Il faut construire au bord d’une route.' };
          emprise.forEach(([p, q], i) => { g.cases[cle(p, q)] = i ? '@' + cle(x, y) : a.bat; });
        }
        j.argent -= p; j.bat[a.bat] = niv + 1;
        if (a.bat === 'mairie') { grilleDe(j); return { ok: true, msg: `${B.emoji} Mairie niveau ${j.bat.mairie} : la ville s’agrandit !` }; }
        return { ok: true, msg: `${B.emoji} ${B.nom} construit(e) !` };
      }
      case 'route': {
        const g = grilleDe(j), x = Math.floor(a.x), y = Math.floor(a.y);
        if (!dansGrille(g, x, y) || g.cases[cle(x, y)]) return { ok: false, msg: 'Case déjà prise.' };
        if (j.argent < PRIX_ROUTE) return { ok: false, msg: 'Pas assez d’argent.' };
        j.argent -= PRIX_ROUTE; g.cases[cle(x, y)] = 'route';
        return { ok: true };
      }
      case 'detruire': {
        const g = grilleDe(j);
        let k = cle(Math.floor(a.x), Math.floor(a.y));
        if (g.cases[k] && g.cases[k][0] === '@') k = g.cases[k].slice(1);
        const type = g.cases[k];
        if (!type) return { ok: false };
        if (type === 'mairie') return { ok: false, msg: 'On ne démolit pas la mairie !' };
        effacer(g, k);
        if (type !== 'route') j.bat[type] = Math.max(0, j.bat[type] - 1);
        return { ok: true, msg: type === 'route' ? '' : `🚜 ${infoBat(j, type).nom} démoli(e).` };
      }
      case 'recruter': {
        if (!UNITES[a.unite]) return { ok: false };
        if (!autoriseCamp(j, UNITES[a.unite])) return { ok: false, msg: 'Réservé à l’autre camp !' };
        const U = infoUnite(j, a.unite);
        if (U.req && j.bat[U.req[0]] < U.req[1]) return { ok: false, msg: `Il faut ${U.req[1]} × ${infoBat(j, U.req[0]).nom}.` };
        const n = clamp(Math.floor(a.n || 1), 1, 100);
        const nb = Math.min(n, Math.floor(j.argent / U.prix));
        if (nb < 1) return { ok: false, msg: 'Pas assez d’argent.' };
        j.argent -= nb * U.prix; j.unites[a.unite] = (j.unites[a.unite] || 0) + nb;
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
        if (sontAllies(s, id, cible.id)) return { ok: false, msg: `${cible.ville.nom} est ton allié !` };
        if ((cible.protege || 0) > s.t) return { ok: false, msg: `${cible.ville.nom} vient d’être pillée : protégée encore ${Math.ceil(cible.protege - s.t)} s.` };
        const envoi = {}; let total = 0;
        for (const k in UNITES) {
          const n = clamp(Math.floor((a.unites || {})[k] || 0), 0, j.unites[k]);
          if (n > 0 && UNITES[k].atk > 0) { envoi[k] = n; total += n; }
        }
        if (!total) return { ok: false, msg: 'Choisis des troupes à envoyer.' };
        for (const k in envoi) j.unites[k] -= envoi[k];
        const km = distanceKm(j.ville, cible.ville);
        const duree = dureeTrajet(j.ville, cible.ville);
        s.convois.push({ id: s.prochainId++, de: id, vers: cible.id, unites: envoi, depart: s.t, arrivee: s.t + duree, retour: false });
        log(s, campDe(j).attaque(j, cible), null);
        envoyerRenfortsVisibles(s, cible.id, s.convois[s.convois.length - 1].arrivee);
        return { ok: true, msg: `Troupes en route vers ${cible.ville.nom} (${Math.round(duree)} s).` };
      }
      case 'campagne': {
        const c = communeDe(s, a.commune);
        if (!c) return { ok: false, msg: 'Commune inconnue.' };
        const envoi = {}; let total = 0;
        for (const k in UNITES) {
          const n = clamp(Math.floor((a.unites || {})[k] || 0), 0, j.unites[k] || 0);
          if (n > 0) { envoi[k] = n; total += n; }
        }
        if (!total) return { ok: false, msg: 'Choisis des troupes à envoyer.' };
        for (const k in envoi) j.unites[k] -= envoi[k];
        const duree = dureeTrajet(j.ville, c);
        s.convois.push({ id: s.prochainId++, de: id, vers: null, commune: c.nom, unites: envoi, depart: s.t, arrivee: s.t + duree, retour: false });
        const ennemi = campGarnison(s, c);
        log(s, `${j.camp === 'gauche' ? '✊' : '📣'} ${j.nom} (${j.ville.nom}) part en campagne à ${c.nom}${ennemi && ennemi !== j.camp ? ' : ça va castagner !' : ''}`, null);
        return { ok: true, msg: `🚩 Troupes en route vers ${c.nom} (${Math.round(duree)} s).` };
      }
      case 'chat': {
        const txt = String(a.txt || '').slice(0, 200).trim();
        const al = a.alliance ? allianceDe(s, id) : null;
        if (a.alliance && !al) return { ok: false, msg: 'Tu n’as pas d’alliance.' };
        const pour = al ? [...al.membres] : a.camp ? s.ordre.filter(m => s.joueurs[m].camp === j.camp) : undefined;
        if (txt) { s.chat.push({ id: s.prochainId++, t: Math.round(s.t), de: j.nom, couleur: j.couleur, txt, pour, alliance: al ? al.nom : undefined, camp: !al && a.camp ? j.camp : undefined }); if (s.chat.length > 80) s.chat.shift(); }
        return { ok: true };
      }
      case 'allianceInviter': {
        s.alliances = s.alliances || []; s.invitations = s.invitations || [];
        const c = s.joueurs[a.cible];
        if (!c || c.id === id) return { ok: false };
        if (c.camp !== j.camp) return { ok: false, msg: 'On ne s’allie qu’avec une ville de son camp !' };
        if (sontAllies(s, id, c.id)) return { ok: false, msg: 'Vous êtes déjà alliés.' };
        const mienne = allianceDe(s, id), sienne = allianceDe(s, c.id);
        if (mienne && sienne) return { ok: false, msg: `${c.ville.nom} est déjà dans une autre alliance.` };
        if ((mienne || sienne) && (mienne || sienne).membres.length >= TAILLE_ALLIANCE) return { ok: false, msg: `Une alliance, c’est ${TAILLE_ALLIANCE} villes maximum.` };
        if (s.invitations.some(i => i.de === id && i.vers === c.id)) return { ok: false, msg: 'Invitation déjà envoyée.' };
        s.invitations.push({ id: s.prochainId++, de: id, vers: c.id, t: s.t });
        log(s, `🤝 ${j.nom} (${j.ville.nom}) te propose une alliance ! Réponds dans l’onglet Alliés.`, c.id);
        return { ok: true, msg: `🤝 Proposition envoyée à ${c.nom}.` };
      }
      case 'allianceRepondre': {
        s.invitations = s.invitations || [];
        const inv = s.invitations.find(i => i.de === a.de && i.vers === id);
        if (!inv) return { ok: false, msg: 'Cette proposition a expiré.' };
        s.invitations = s.invitations.filter(i => i !== inv);
        const autre = s.joueurs[inv.de]; if (!autre) return { ok: false };
        if (!a.oui) { log(s, `🙅 ${j.nom} a refusé ton alliance.`, autre.id); return { ok: true, msg: 'Proposition refusée.' }; }
        const mienne = allianceDe(s, id), sienne = allianceDe(s, autre.id);
        if (mienne && sienne) return { ok: false, msg: 'Vous êtes déjà chacun dans une alliance.' };
        const al = mienne || sienne;
        if (al) {
          if (al.membres.length >= TAILLE_ALLIANCE) return { ok: false, msg: 'Cette alliance est complète.' };
          al.membres.push(mienne ? autre.id : id);
        } else nouvelleAlliance(s, autre.id, id);
        const nomAl = allianceDe(s, id).nom;
        log(s, `🤝 ${j.ville.nom} et ${autre.ville.nom} sont maintenant alliés (« ${nomAl} ») !`, null);
        s.invitations = s.invitations.filter(i => !(i.de === id && i.vers === autre.id));
        return { ok: true, msg: `🤝 Alliance avec ${autre.ville.nom} !` };
      }
      case 'allianceQuitter': {
        const al = allianceDe(s, id); if (!al) return { ok: false };
        quitterAlliance(s, id);
        log(s, `💔 ${j.ville.nom} quitte « ${al.nom} ».`, null);
        return { ok: true, msg: 'Tu as quitté l’alliance.' };
      }
      case 'allianceNom': {
        const al = allianceDe(s, id); if (!al) return { ok: false };
        const nom = texte(a.nom, 40); if (!nom) return { ok: false };
        al.nom = nom; return { ok: true, msg: `L’alliance s’appelle maintenant « ${nom} ».` };
      }
      case 'don': {
        const c = s.joueurs[a.cible];
        if (!c || !sontAllies(s, id, c.id)) return { ok: false, msg: 'On ne fait des dons qu’à ses alliés.' };
        const m = Math.floor(Math.min(num(a.montant, 0, 5000, 0), j.argent));
        if (m < 10) return { ok: false, msg: 'Pas assez d’argent.' };
        j.argent -= m; c.argent += m;
        log(s, `💝 ${j.ville.nom} envoie ${m} € à ${c.ville.nom}.`, null);
        return { ok: true, msg: `💝 ${m} € envoyés à ${c.ville.nom}.` };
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
    const R = renforts(s, j.id);
    const def = puissanceDef(j) + R.total;
    const aide = R.noms.length ? ` 🤝 Renforts de ${R.noms.join(', ')} (+${Math.round(R.total)}).` : '';
    const titre = j.manifAnnoncee || menacesDe(j)[Math.floor(Math.random() * menacesDe(j).length)];
    j.manifAnnoncee = null;
    if (def >= force) {
      const p = pertes(j.unites, 0.12 * force / Math.max(def, 1));
      retirer(j.unites, p);
      j.humeur = clamp(j.humeur + 4, 0, 100);
      j.stats.manifsGagnees++;
      const prime = Math.round(force * 2);
      j.argent += prime;
      log(s, `✅ ${j.ville.nom} : « ${titre} » — repoussé ! (force ${Math.round(force)} contre ${Math.round(def)}) +${prime} € ${campDe(j).prime}.${aide}`, j.id);
      log(s, `✅ ${j.ville.nom} a tenu face ${campDe(j).face}.`, null);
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
        if (bats.length) { const b = bats[Math.floor(Math.random() * bats.length)]; j.bat[b]--; retirerUnBatiment(j, b); detail = ` ${infoBat(j, b).nom} détruit(e) !`; }
      }
      log(s, `🔥 ${j.ville.nom} : « ${titre} » — la ville est débordée ! (force ${Math.round(force)} contre ${Math.round(def)}) −${casse} € de casse, −7 % d’habitants.${detail}${aide}`, j.id);
      log(s, `🔥 ${j.ville.nom} s’est fait déborder par ${campDe(j).ennemis} !`, null);
    }
    j.prochaineManif = s.t + rnd(50, 75);
  }

  function arriveeConvoi(s, c) {
    if (c.commune) return arriveeCommune(s, c);
    const att = s.joueurs[c.de], def = s.joueurs[c.vers];
    if (!att || !def) return;
    if (c.renfort) return; // purement visuel : l'aide est comptée dans la bataille
    if (c.retour) {
      for (const k in c.unites) att.unites[k] = (att.unites[k] || 0) + c.unites[k];
      if (c.butin) { att.argent += c.butin; }
      log(s, `🏠 Les troupes de ${att.ville.nom} sont rentrées${c.butin ? ` avec ${c.butin} € de butin` : ''}.`, att.id);
      return;
    }
    const A = puissanceAtk(c.unites) * (att.camp !== def.camp ? BONUS_IDEOLOGIE : 1) * rnd(0.9, 1.1);
    const R = renforts(s, def.id);
    const D = (puissanceDef(def) + R.total) * rnd(0.9, 1.1);
    const aide = R.noms.length ? ` 🤝 avec les renforts de ${R.noms.join(', ')}` : '';
    let survivants;
    if (A > D) {
      const pa = pertes(c.unites, 0.5 * D / A); survivants = { ...c.unites }; retirer(survivants, pa);
      const pd = pertes(def.unites, 0.6); retirer(def.unites, pd);
      const butin = Math.round(Math.min(def.argent * 0.3, 4000));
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
      log(s, `🛡️ ${def.ville.nom} a repoussé l’attaque de ${att.ville.nom}${aide} ! (${Math.round(A)} contre ${Math.round(D)})`, null);
      if (nbUnites(survivants)) s.convois.push({ id: s.prochainId++, de: att.id, vers: def.id, unites: survivants, depart: s.t, arrivee: s.t + (c.arrivee - c.depart), retour: true, butin: 0 });
    }
  }

  function arriveeCommune(s, c) {
    const j = s.joueurs[c.de]; if (!j) return;
    if (c.retour) {
      for (const k in c.unites) j.unites[k] = (j.unites[k] || 0) + c.unites[k];
      return;
    }
    const com = communeDe(s, c.commune);
    if (!com) { for (const k in c.unites) j.unites[k] = (j.unites[k] || 0) + c.unites[k]; return; }
    const ennemi = campGarnison(s, com);
    let unites = { ...c.unites };
    if (ennemi && ennemi !== j.camp) {
      // Bataille rangée sur la place du marché
      const A = puissanceAtk(unites) * rnd(0.9, 1.1), G = defGarnison(s, com) * 1.1 * rnd(0.9, 1.1);
      const nomsDef = [...new Set(com.garnison.map(g => s.joueurs[g.de] && s.joueurs[g.de].nom).filter(Boolean))].join(', ');
      if (A > G) {
        retirer(unites, pertes(unites, 0.5 * G / A));
        for (const g of com.garnison) { retirer(g.unites, pertes(g.unites, 0.6)); renvoyer(s, com, g); const d = s.joueurs[g.de]; if (d) d.stats.defaites++; }
        com.garnison = [];
        j.stats.batailles = (j.stats.batailles || 0) + 1;
        log(s, `⚔️ Bataille de ${com.nom} : ${j.nom} ${j.camp === 'gauche' ? '🌹' : '🔵'} chasse ${nomsDef} ! (${Math.round(A)} contre ${Math.round(G)})`, null);
      } else {
        retirer(unites, pertes(unites, 0.65));
        for (const g of com.garnison) { retirer(g.unites, pertes(g.unites, 0.3 * A / Math.max(G, 1))); const d = s.joueurs[g.de]; if (d) d.stats.batailles = (d.stats.batailles || 0) + 1; }
        j.stats.defaites++;
        log(s, `🛡️ Bataille de ${com.nom} : ${nomsDef} ${ennemi === 'gauche' ? '🌹' : '🔵'} repousse ${j.nom} ! (${Math.round(A)} contre ${Math.round(G)})`, null);
        renvoyer(s, com, { de: j.id, unites });
        return;
      }
    }
    if (!nbUnites(unites)) return;
    const deja = com.garnison.find(g => g.de === j.id);
    if (deja) { for (const k in unites) deja.unites[k] = (deja.unites[k] || 0) + unites[k]; deja.fin = s.t + DUREE_GARNISON; }
    else com.garnison.push({ de: j.id, unites, arrive: s.t, fin: s.t + DUREE_GARNISON });
  }

  // ----- Robots (maires gérés par l'ordinateur) -----
  function cerveauBot(s, j) {
    const faire = a => action(s, j.id, a);
    // les robots répondent aux propositions d'alliance (et en font parfois)
    for (const inv of (s.invitations || []).filter(i => i.vers === j.id && s.t - i.t > 4)) faire({ type: 'allianceRepondre', de: inv.de, oui: Math.random() < 0.75 });
    if (Math.random() < 0.03 && !allianceDe(s, j.id)) {
      const amis = Object.values(s.joueurs).filter(x => x.id !== j.id && x.camp === j.camp && (!allianceDe(s, x.id) || allianceDe(s, x.id).membres.length < TAILLE_ALLIANCE));
      if (amis.length) faire({ type: 'allianceInviter', cible: amis[Math.floor(Math.random() * amis.length)].id });
    }
    const prochaine = forceManif(s, j) * 1.35;
    if (j.humeur < 35 && j.impots !== 'bas') faire({ type: 'impots', niveau: 'bas' });
    else if (j.humeur > 70 && j.impots !== 'hauts') faire({ type: 'impots', niveau: 'hauts' });
    else if (j.humeur >= 40 && j.humeur <= 65 && j.impots !== 'normal') faire({ type: 'impots', niveau: 'normal' });
    if (puissanceDef(j) < prochaine) {
      const choix = ['gendarme', 'crs', 'police'].find(u => !UNITES[u].req || j.bat[UNITES[u].req[0]] >= UNITES[u].req[1]);
      faire({ type: 'recruter', unite: choix, n: 3 });
      return;
    }
    const g = grilleDe(j);
    let nbLibres = 0;
    for (let x = 0; x < g.taille; x++) for (let y = 0; y < g.taille; y++) if (!g.cases[cle(x, y)] && auBordDuneRoute(g, x, y)) nbLibres++;
    if (nbLibres < 4 && j.argent > PRIX_ROUTE * 3) { const p = emplacementLibre(j, true); if (p) faire({ type: 'route', x: p[0], y: p[1] }); }
    const prio = ['logements', 'mairie', 'logements', 'usine', 'commissariat', 'ecole', 'fetes', 'parc', 'caserne', 'logements', 'stade', 'barricades', 'cameras', 'logements'];
    for (const b of prio) {
      if ((j.bat[b] || 0) < maxBatiment(j, b) && j.argent > prixBatiment(b, j.bat[b] || 0) * 1.2) {
        const p = b === 'mairie' ? [0, 0] : EMPRISE[b] ? emplacementLarge(j, b) : emplacementLibre(j);
        if (p && faire({ type: 'construire', bat: b, x: p[0], y: p[1] }).ok) return;
      }
    }
    if (j.bat.caserne >= 1 && j.argent > 800) {
      const u = j.bat.caserne >= 3 && j.argent > 1500 ? 'blinde' : j.bat.caserne >= 2 ? 'para' : 'soldat';
      faire({ type: 'recruter', unite: u, n: 2 });
    }
    // Trop d'argent qui dort : on recrute les meilleures troupes disponibles
    if (j.argent > 2500) {
      const u = ['rafale', 'blinde', 'para', 'gendarme', 'soldat', 'crs', 'police'].find(k => !UNITES[k].req || j.bat[UNITES[k].req[0]] >= UNITES[k].req[1]);
      if (u) faire({ type: 'recruter', unite: u, n: Math.max(1, Math.floor((j.argent - 1500) / UNITES[u].prix)) });
    }
    // Campagne : envoyer des troupes en trop conquérir une commune pour le camp
    if (s.communes && s.communes.length && Math.random() < 0.35 && !s.convois.some(c => c.de === j.id && c.commune && !c.retour) && !s.communes.some(c => c.garnison.some(g => g.de === j.id))) {
      const envoi = {}, garde = { ...j.unites }, besoin = forceManif(s, j) * 1.3;
      let n = 0;
      for (const k of ['police', 'crs', 'gendarme', 'soldat', 'para', 'blinde']) {
        while ((garde[k] || 0) > 0 && n < 14) {
          garde[k]--;
          if (puissanceDef({ ...j, unites: garde }) < besoin) { garde[k]++; break; }
          envoi[k] = (envoi[k] || 0) + 1; n++;
        }
      }
      if (n >= 2) {
        const sens = sensCamp(j.camp), pc = s.pointChaud;
        const cibles = s.communes.filter(c => c.inf * sens < 90 && !(campGarnison(s, c) && campGarnison(s, c) !== j.camp && defGarnison(s, c) * 1.2 > puissanceAtk(envoi)));
        cibles.sort((a, b) => (distanceKm(j.ville, a) - (pc && pc.nom === a.nom ? 120 : 0) + a.inf * sens * 0.6) - (distanceKm(j.ville, b) - (pc && pc.nom === b.nom ? 120 : 0) + b.inf * sens * 0.6));
        if (cibles.length) faire({ type: 'campagne', commune: cibles[Math.floor(Math.random() * Math.min(2, cibles.length))].nom, unites: envoi });
      }
    }
    // Attaque opportuniste
    if (s.t > s.treve && Math.random() < 0.15) {
      const envoi = {}; for (const k of ['soldat', 'para', 'blinde', 'rafale']) envoi[k] = j.unites[k];
      const atk = puissanceAtk(envoi);
      if (atk > 30 && !s.convois.some(c => c.de === j.id && !c.renfort)) {
        const cibles = Object.values(s.joueurs).filter(x => x.id !== j.id && !sontAllies(s, j.id, x.id) && !((x.protege || 0) > s.t) && puissanceDef(x) * 1.3 < atk);
        if (cibles.length) {
          cibles.sort((a, b) => (a.camp === j.camp) - (b.camp === j.camp) || distanceKm(j.ville, a.ville) - distanceKm(j.ville, b.ville));
          faire({ type: 'attaquer', cible: cibles[0].id, unites: envoi });
        }
      }
    }
  }

  // ----- Avance le temps de dt secondes -----
  function tick(s, dt) {
    appliquerMods(s);
    if (s.fini) return;
    dt *= s.vitesse;
    s.t += dt;
    for (const id of s.ordre) {
      const j = s.joueurs[id];
      j.argent += (revenu(j) - entretien(j)) * dt;
      if (j.argent < 0) {
        // Plus d'argent : des agents démissionnent
        const k = ['rafale', 'blinde', 'para', 'soldat', 'gendarme', 'crs', 'police'].find(u => j.unites[u] > 0);
        if (k && Math.random() < dt * 0.5) { j.unites[k]--; log(s, `💸 Caisses vides : un(e) ${infoUnite(j, k).nom} démissionne.`, j.id); }
        j.argent = Math.max(j.argent, -200);
      }
      grilleDe(j);
      const cible = clamp(55 + 8 * j.bat.fetes + (j.bat.parc || 0) + 3 * (j.bat.ecole || 0) - 5 * (j.bat.usine || 0) + 8 * (j.bat.stade || 0) + effetsAjouts(j).humeur + humeurImpots(j, j.impots), 0, 100);
      j.humeur += (cible - j.humeur) * 0.02 * dt;
      const max = popMax(j);
      if (j.pop < max) j.pop += (max - j.pop) * 0.012 * dt * clamp(j.humeur / 60, 0.1, 1.5);
      if (j.humeur < 30) j.pop -= j.pop * 0.004 * dt;
      if (j.pop > max) j.pop -= (j.pop - max) * 0.05 * dt;
      j.pop = Math.max(200, j.pop);
      const preavis = 12 + 5 * j.bat.cameras;
      if (!j.manifAnnoncee && s.t >= j.prochaineManif - preavis) {
        j.manifAnnoncee = menacesDe(j)[Math.floor(Math.random() * menacesDe(j).length)];
        envoyerRenfortsVisibles(s, j.id, j.prochaineManif);
        log(s, `📢 Alerte à ${j.ville.nom} : « ${j.manifAnnoncee} » arrive dans ${Math.round(j.prochaineManif - s.t)} s (force estimée ≈ ${Math.round(forceManif(s, j))}).`, j.id);
      }
      if (s.t >= j.prochaineManif) manif(s, j);
      if (j.bot) { j._botT = (j._botT || 0) + dt; if (j._botT > 3) { j._botT = 0; cerveauBot(s, j); } }
    }
    majCommunes(s, dt);
    s.invitations = (s.invitations || []).filter(i => s.t - i.t < 90 && s.joueurs[i.de] && s.joueurs[i.vers]);
    const arrives = s.convois.filter(c => s.t >= c.arrivee);
    s.convois = s.convois.filter(c => s.t < c.arrivee);
    for (const c of arrives) arriveeConvoi(s, c);
    const election = saisonFinie(s);
    if ((s.duree && s.t >= s.duree) || election) {
      s.fini = true;
      if (election) log(s, `🗳️ ${s.saison} : les Français ont voté ! La saison est terminée, tout repart à zéro.`, null);
      const cl = classement(s), sc = scoreCamps(s);
      let v = sc.gauche.total > sc.droite.total ? 'gauche' : sc.droite.total > sc.gauche.total ? 'droite' : null;
      if (!v) { const p = { gauche: 0, droite: 0 }; cl.forEach(j => { p[j.camp === 'gauche' ? 'gauche' : 'droite'] += j.score; }); v = p.gauche >= p.droite ? 'gauche' : 'droite'; }
      s.vainqueur = v;
      log(s, `🏆 Fin du mandat ! ${v === 'gauche' ? 'La GAUCHE 🌹' : 'La DROITE 🔵'} remporte la bataille de France (${sc[v].total} à ${sc[v === 'gauche' ? 'droite' : 'gauche'].total}) ! Meilleur maire : ${cl[0].nom} (${cl[0].ville.nom}).`, null);
    }
  }

  function classement(s) {
    return s.ordre.map(id => ({ ...s.joueurs[id], score: score(s.joueurs[id]) })).sort((a, b) => b.score - a.score);
  }

  const api = {
    VILLES, BATIMENTS, UNITES, IMPOTS, MANIFS, CAMPS, EMBLEMES, COULEURS, GEO, BONUS_IDEOLOGIE, TAILLE_ALLIANCE, PART_RENFORT,
    SAISONS, saisonActuelle, saisonFinie,
    allianceDe, allies, sontAllies, renforts,
    SEUIL_PRISE, DUREE_GARNISON, BONUS_COMMUNE, campInf, communeDe, campGarnison, pression, defGarnison, vitesseInf, scoreCamps,
    proj, projInverse, ajouterContenu, appliquerMods, autoriseCamp, effetsAjouts, dansRegion, campDe, infoBat, infoUnite, humeurImpots,
    nouvellePartie, ajouterJoueur, action, tick, classement,
    puissanceDef, puissanceAtk, revenu, entretien, popMax, score, forceManif, prixBatiment, maxBatiment, distanceKm, dureeTrajet, grilleDe, auBordDuneRoute, cle, PRIX_ROUTE, EMPRISE, casesDe,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Moteur = api;
})(typeof window !== 'undefined' ? window : globalThis);
