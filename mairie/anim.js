// Les petits bonhommes : habitants, forces de l'ordre, manifestants, colonnes de troupes.
// Purement visuel : tout est déduit de l'état de la partie, rien n'est envoyé sur le réseau.
(function () {
  'use strict';
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = l => l[Math.floor(Math.random() * l.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const PEAUX = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac', '#f5d0a9'];
  const HABITS = ['#e76f51', '#2a9d8f', '#e9c46a', '#8ab17d', '#b5838d', '#6d597a', '#f4a261', '#90be6d', '#577590', '#ef476f', '#118ab2'];
  const MANIF = ['#d62828', '#f77f00', '#c1121f', '#9d0208', '#ff006e', '#2b9348', '#7b2cbf', '#e85d04'];
  const PANCARTES = ['GRÈVE !', 'NON !', 'RÉSISTANCE', 'ZAD', 'TAXEZ LES RICHES', 'À BAS !', 'LUTTE !', 'SOLIDARITÉ', 'BLOQUONS TOUT', 'ON LÂCHE RIEN'];
  const ROUSPETE = ['TROP D’IMPÔTS', 'MAIRE DÉMISSION', 'RAS LE BOL'];

  const TENUES = {
    police:   { habit: '#1d4ed8', casque: '#0b1f5c', jambes: '#1e293b', cap: 14, vitesse: 12 },
    crs:      { habit: '#1f2937', casque: '#0f0f0f', jambes: '#111827', bouclier: true, cap: 10, vitesse: 11 },
    gendarme: { habit: '#1e3a8a', casque: '#3b5bb5', jambes: '#172554', bouclier: true, cap: 10, vitesse: 11 },
    soldat:   { habit: '#556b2f', casque: '#3f4a22', jambes: '#4b5320', fusil: true, cap: 12, vitesse: 13 },
    para:     { habit: '#6b7b3a', casque: '#b91c1c', jambes: '#4b5320', fusil: true, beret: true, cap: 8, vitesse: 15 },
    blinde:   { char: true, cap: 4, vitesse: 9 },
    rafale:   { avion: true, cap: 2, vitesse: 60 },
  };

  // Les troupes de gauche
  const TENUES_GAUCHE = {
    police:   { habit: '#e63946', jambes: '#334155', drapeau: 0.35, cap: 14, vitesse: 12 },
    crs:      { habit: '#ff7a00', jambes: '#1e293b', drapeau: 0.6, cap: 10, vitesse: 11 },
    gendarme: { habit: '#b91c1c', casque: '#1f2937', jambes: '#1e293b', pancarte: 0.4, cap: 10, vitesse: 11 },
    soldat:   { habit: '#7b2cbf', jambes: '#3b5b92', pancarte: 0.3, cap: 12, vitesse: 13 },
    para:     { habit: '#111', casque: '#111', jambes: '#111', cap: 8, vitesse: 15 },
    blinde:   { camion: true, cap: 4, vitesse: 9 },
    rafale:   { ballon: true, cap: 2, vitesse: 60 },
  };
  const PANCARTES_GAUCHE = ['SOLIDARITÉ', 'GRÈVE !', 'ON LÂCHE RIEN', 'NON AU BÉTON', 'LUTTE !', 'TOUS ENSEMBLE'];
  const PANCARTES_DROITE = ['ORDRE !', 'SÉCURITÉ', 'MOINS D’IMPÔTS', 'LA FAMILLE', 'TOUS AU TRAVAIL', 'NON AUX ZAD', 'BÉTON = EMPLOI', 'VIVE LA CHASSE', 'EXPULSION !'];
  // tenue d'une unité ; celles ajoutées par l'IA apportent leurs propres couleurs
  const tenueDe = (camp, k) => (camp === 'gauche' ? TENUES_GAUCHE : TENUES)[k] || (window.Moteur && window.Moteur.UNITES[k] && window.Moteur.UNITES[k].tenue);

  let svg, canvas, ctx, proj;
  const villes = new Map();     // joueurId -> { maisons, citoyens, forces }
  const manifs = new Map();     // joueurId -> manif en cours
  const effets = [];            // explosions, feux…
  const garnisons = new Map();  // commune -> troupes en campagne qui tractent sur la place
  let dernierId = null, dernierT = performance.now();

  function rayon(j) { return 18 + Math.sqrt(j.pop) / 5; }

  function init(svgEl, canvasEl, projection) {
    svg = svgEl; canvas = canvasEl; ctx = canvas.getContext('2d'); proj = projection;
  }

  function pointDans(cx, cy, r) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
    return [cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.8];
  }

  // ---------- Mise à jour à partir de l'état ----------
  function synchroniser(etat, t) {
    for (const id of etat.ordre) {
      const j = etat.joueurs[id];
      const [cx, cy] = proj(j.ville.lon, j.ville.lat);
      const R = rayon(j);
      let v = villes.get(id);
      if (!v) { v = { maisons: [], citoyens: [], forces: {} }; villes.set(id, v); }
      v.cx = cx; v.cy = cy; v.R = R; v.couleur = j.couleur;

      // Maisons
      const nbM = Math.min(4 + j.bat.logements * 3, 28);
      while (v.maisons.length < nbM) {
        const [x, y] = pointDans(cx, cy, R * 0.85);
        v.maisons.push({ x, y, mur: pick(['#fff3e0', '#fde2c4', '#f1e3d3', '#ffe8d6', '#e9edc9']), toit: pick(['#c0392b', '#a0522d', '#8d4b2f', '#5d6d7e']) });
      }
      v.maisons.length = nbM;

      // Habitants
      const nbC = clamp(Math.round(j.pop / 300), 4, 32);
      const grognon = j.humeur < 35;
      while (v.citoyens.length < nbC) {
        const [x, y] = pointDans(cx, cy, R);
        v.citoyens.push({ x, y, tx: x, ty: y, v: rnd(5, 9), phase: rnd(0, 6), attente: rnd(0, 3), peau: pick(PEAUX), habit: pick(HABITS), jambes: pick(['#334155', '#1e293b', '#3f3f46', '#1d4ed8']) });
      }
      v.citoyens.length = nbC;
      v.citoyens.forEach((c, i) => { c.pancarte = grognon && i % 4 === 0 ? (c.pancarte || pick(ROUSPETE)) : null; });

      // Forces de l'ordre et armée
      const m = manifs.get(id);
      const attaque = etat.convois.find(c => c.vers === id && !c.retour && !c.renfort);
      let menace = null;
      if (m && m.phase !== 'fuite') menace = m.angle;
      else if (attaque) { const a = etat.joueurs[attaque.de]; const [ax, ay] = proj(a.ville.lon, a.ville.lat); menace = Math.atan2(ay - cy, ax - cx); }
      if (v.camp !== j.camp) { v.forces = {}; v.camp = j.camp; }
      for (const k of Object.keys(window.Moteur.UNITES)) {
        const T = tenueDe(j.camp, k); if (!T) continue;
        const n = Math.min(j.unites[k] || 0, T.cap);
        const liste = v.forces[k] || (v.forces[k] = []);
        while (liste.length < n) {
          const [x, y] = pointDans(cx, cy, R * 0.7);
          liste.push({ x, y, tx: x, ty: y, v: T.vitesse * rnd(0.85, 1.15), phase: rnd(0, 6), attente: rnd(0, 2), peau: pick(PEAUX), type: k, camp: j.camp, orbite: rnd(0, 6),
            drapeau: Math.random() < (T.drapeau || 0), couleurDrapeau: '#d62828', pancarte: Math.random() < (T.pancarte || 0) ? pick(PANCARTES_GAUCHE) : null });
        }
        liste.length = n;
      }
      // Ligne de défense face à la menace
      const toutes = Object.values(v.forces).flat().filter(f => f.type !== 'rafale');
      if (menace !== null) {
        const dx = Math.cos(menace), dy = Math.sin(menace);
        toutes.forEach((f, i) => {
          const rang = Math.floor(i / 12), pos = (i % 12) - 5.5;
          f.tx = cx + dx * (R + 4 - rang * 8) - dy * pos * 6;
          f.ty = cy + dy * (R + 4 - rang * 8) + dx * pos * 6;
          f.alerte = true; f.attente = 0;
        });
      } else toutes.forEach(f => { if (f.alerte) { f.alerte = false; f.attente = 0; } });
      v.sousAttaque = menace !== null;

      // Manifs : apparition quand elles sont annoncées
      if (j.manifAnnoncee && (!m || m.phase === 'fuite')) {
        const angle = Math.atan2(500 - cy, 520 - cx) + rnd(-1.4, 1.4); // elles arrivent plutôt de l'intérieur des terres
        const force = window.Moteur.forceManif(etat, j);
        const n = clamp(Math.round(force / 5), 8, 60);
        const membres = [];
        const reacs = j.camp === 'gauche';
        for (let i = 0; i < n; i++) {
          const base = { rang: Math.floor(i / 6), col: (i % 6) - 2.5 + rnd(-0.3, 0.3), dec: rnd(-2, 2), phase: rnd(0, 6), v: rnd(10, 16), peau: pick(PEAUX) };
          if (reacs) {
            // chez une ville de gauche : CRS du préfet et manifestants de droite
            if (Math.random() < 0.35) { membres.push({ ...base, tenue: TENUES.crs }); continue; }
            membres.push({ ...base, habit: pick(['#1e3a8a', '#374151', '#0f172a', '#4b5563', '#365314']), jambes: pick(['#1f2937', '#111827', '#78716c']),
              pancarte: Math.random() < 0.3 ? pick(PANCARTES_DROITE) : null, drapeau: Math.random() < 0.15, couleurDrapeau: '#1d4ed8' });
          } else {
            const noir = Math.random() < 0.15;
            membres.push({ ...base, habit: noir ? '#111' : pick(MANIF), jambes: noir ? '#111' : pick(['#334155', '#1e293b', '#3f3f46']),
              casque: noir ? '#111' : null, pancarte: !noir && Math.random() < 0.28 ? pick(PANCARTES) : null, drapeau: !noir && Math.random() < 0.12 });
          }
        }
        manifs.set(id, { angle, t0: t, tArr: Math.max(j.prochaineManif, t + 3), membres, phase: 'marche', tPhase: 0, banderole: pick(reacs ? PANCARTES_DROITE : PANCARTES) });
      }
    }
    for (const id of [...villes.keys()]) if (!etat.joueurs[id]) villes.delete(id);
  }

  // Événements lus dans le journal : résultat des manifs et des batailles
  function lireJournal(etat) {
    const maxId = etat.journal.reduce((m, l) => Math.max(m, l.id || 0), 0);
    if (dernierId === null) { dernierId = maxId; return; }
    for (const l of etat.journal) {
      if (l.id <= dernierId || l.pour) continue;
      const bat = /^(⚔️|🛡️) Bataille de (.+?) :/.exec(l.txt) || /^🚩 (.+?) passe /.exec(l.txt);
      const com = bat && window.Moteur.communeDe(etat, bat[2] || bat[1]);
      if (com) {
        const [cx, cy] = proj(com.lon, com.lat), fete = l.txt.startsWith('🚩');
        for (let i = 0; i < (fete ? 6 : 10); i++) effets.push({ x: cx + rnd(-22, 22), y: cy + rnd(-14, 14), e: fete ? pick(['🎉', '✨', '🎊']) : pick(['💥', '💥', '💨', '⭐']), t: -i * 0.18, dur: 1.3, taille: fete ? 10 : 12 });
      }
      for (const id of etat.ordre) {
        const j = etat.joueurs[id], v = villes.get(id), m = manifs.get(id);
        if (!v) continue;
        const nom = j.ville.nom;
        if (l.txt.startsWith('✅ ' + nom + ' a tenu') && m) { m.phase = 'fuite'; m.tPhase = 0; m.membres.forEach(b => { b.fuiteA = rnd(-0.8, 0.8); }); boum(v, m, 4); }
        if (l.txt.startsWith('🔥 ' + nom + ' s’est') && m) {
          m.phase = 'casse'; m.tPhase = 0;
          m.membres.forEach(b => { const [x, y] = pointDans(v.cx, v.cy, v.R * 0.8); b.cx = x; b.cy = y; });
          for (let i = 0; i < 6; i++) { const mz = pick(v.maisons); if (mz) effets.push({ x: mz.x, y: mz.y - 4, e: '🔥', t: 0, dur: rnd(5, 8), taille: 9 }); }
        }
        if ((l.txt.startsWith('🏴') && l.txt.includes(' a pris ' + nom + ' ')) || l.txt.startsWith('🛡️ ' + nom + ' a repoussé')) {
          for (let i = 0; i < 8; i++) { const [x, y] = pointDans(v.cx, v.cy, v.R); effets.push({ x, y, e: pick(['💥', '💥', '💨', '⭐']), t: -i * 0.2, dur: 1.2, taille: 11 }); }
          if (l.txt.startsWith('🏴')) for (let i = 0; i < 4; i++) { const mz = pick(v.maisons); if (mz) effets.push({ x: mz.x, y: mz.y - 4, e: '🔥', t: 0, dur: 5, taille: 9 }); }
        }
      }
    }
    dernierId = maxId;
  }
  function boum(v, m, n) {
    const dx = Math.cos(m.angle), dy = Math.sin(m.angle);
    for (let i = 0; i < n; i++) effets.push({ x: v.cx + dx * (v.R + 8) + rnd(-20, 20), y: v.cy + dy * (v.R + 8) + rnd(-12, 12), e: pick(['💥', '💨']), t: -i * 0.25, dur: 1, taille: 10 });
  }

  // ---------- Déplacements ----------
  function marcher(b, dt, r, cx, cy) {
    const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy);
    if (d < 0.8) {
      b.bouge = false;
      if (b.alerte) return;
      b.attente -= dt;
      if (b.attente <= 0) { [b.tx, b.ty] = pointDans(cx, cy, r); b.attente = rnd(0.5, 4); }
      return;
    }
    const pas = Math.min(d, b.v * dt);
    b.x += dx / d * pas; b.y += dy / d * pas; b.bouge = true; b.phase += dt * b.v * 0.9;
  }

  // ---------- Dessin ----------
  function bonhomme(b, x, y, tenue) {
    const T = tenue || b;
    const sw = b.bouge ? Math.sin(b.phase) * 2.6 : 0;
    ctx.lineCap = 'round';
    ctx.strokeStyle = T.jambes || '#333'; ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + sw, y); ctx.moveTo(x, y - 4); ctx.lineTo(x - sw, y); ctx.stroke();
    ctx.strokeStyle = T.habit; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y - 9); ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x, y - 8.5); ctx.lineTo(x - 2.6, y - 5.5 - sw * 0.4);
    if (!b.pancarte && !b.drapeau) { ctx.moveTo(x, y - 8.5); ctx.lineTo(x + 2.6, y - 5.5 + sw * 0.4); }
    else { ctx.moveTo(x, y - 8.5); ctx.lineTo(x + 2.6, y - 11); }
    ctx.stroke();
    ctx.fillStyle = b.peau || '#f1c27d';
    ctx.beginPath(); ctx.arc(x, y - 11.4, 2.2, 0, 7); ctx.fill();
    const casque = T.casque || b.casque;
    if (casque) {
      ctx.fillStyle = casque; ctx.beginPath();
      if (T.beret) ctx.ellipse(x + 0.5, y - 13, 2.6, 1.2, -0.2, 0, 7); else ctx.arc(x, y - 11.8, 2.45, Math.PI, 0);
      ctx.fill();
    }
    if (T.bouclier) { ctx.fillStyle = '#cbd5e1cc'; ctx.strokeStyle = '#475569'; ctx.lineWidth = 0.5; ctx.fillRect(x + 1.6, y - 9.5, 2.8, 7); ctx.strokeRect(x + 1.6, y - 9.5, 2.8, 7); }
    if (T.fusil) { ctx.strokeStyle = '#222'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(x - 1, y - 5); ctx.lineTo(x + 4, y - 10); ctx.stroke(); }
    if (b.pancarte) {
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x + 2.6, y - 6); ctx.lineTo(x + 2.6, y - 18); ctx.stroke();
      const w = Math.max(10, b.pancarte.length * 1.55 + 2);
      ctx.fillStyle = '#fff'; ctx.fillRect(x + 2.6 - w / 2, y - 23, w, 5.5);
      ctx.strokeStyle = '#999'; ctx.lineWidth = 0.3; ctx.strokeRect(x + 2.6 - w / 2, y - 23, w, 5.5);
      ctx.fillStyle = '#c1121f'; ctx.font = 'bold 2.8px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(b.pancarte, x + 2.6, y - 19.2);
    } else if (b.drapeau) {
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(x + 2.6, y - 6); ctx.lineTo(x + 2.6, y - 20); ctx.stroke();
      const f = Math.sin(performance.now() / 150 + b.phase) * 1.2;
      ctx.fillStyle = b.couleurDrapeau || '#d62828';
      ctx.beginPath(); ctx.moveTo(x + 2.6, y - 20); ctx.quadraticCurveTo(x + 6, y - 20 + f, x + 9, y - 19.5); ctx.lineTo(x + 9, y - 15.5); ctx.quadraticCurveTo(x + 6, y - 16 + f, x + 2.6, y - 16); ctx.fill();
    }
  }
  function char(b, x, y, dir) {
    ctx.save(); ctx.translate(x, y); if (dir < 0) ctx.scale(-1, 1);
    ctx.fillStyle = '#2f3a1f'; ctx.fillRect(-7, -3, 14, 3);
    ctx.fillStyle = '#556b2f'; ctx.fillRect(-6.5, -7, 13, 4.5);
    ctx.fillStyle = '#4b5320'; ctx.beginPath(); ctx.arc(0, -7, 3.2, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#2f3a1f'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(2, -8.5); ctx.lineTo(10, -9.5); ctx.stroke();
    ctx.fillStyle = '#111'; for (let i = -5; i <= 5; i += 3.3) { ctx.beginPath(); ctx.arc(i, -1.5, 1.1, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  function avion(x, y, a) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = '#9ca3af'; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-6, -6); ctx.lineTo(-3, 0); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4b5563'; ctx.fillRect(-7, -1, 6, 2);
    ctx.restore();
  }
  function camion(x, y, dir) {
    ctx.save(); ctx.translate(x, y); if (dir < 0) ctx.scale(-1, 1);
    ctx.fillStyle = '#c1121f'; ctx.fillRect(-8, -8, 11, 7);
    ctx.fillStyle = '#e63946'; ctx.fillRect(3, -6, 5, 5);
    ctx.fillStyle = '#bde0fe'; ctx.fillRect(4.5, -5.3, 2.6, 2);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 2.6px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('SONO', -2.5, -3.6);
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(-5, -0.8, 1.4, 0, 7); ctx.arc(4.5, -0.8, 1.4, 0, 7); ctx.fill();
    // haut-parleur et notes de musique
    ctx.fillStyle = '#333'; ctx.beginPath(); ctx.moveTo(-6, -8); ctx.lineTo(-8, -12); ctx.lineTo(-3, -12); ctx.lineTo(-4.5, -8); ctx.fill();
    const k = (performance.now() / 600) % 1;
    ctx.globalAlpha = 1 - k; ctx.font = '4px system-ui'; ctx.fillStyle = '#111'; ctx.fillText('♪', -5 - k * 4, -13 - k * 6); ctx.globalAlpha = 1;
    ctx.restore();
  }
  function ballon(x, y, ph) {
    const b = Math.sin(ph * 3) * 1.5;
    ctx.fillStyle = '#d62828'; ctx.beginPath(); ctx.ellipse(x, y - 14 + b, 7, 8.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 6px system-ui'; ctx.textAlign = 'center'; ctx.fillText('✊', x, y - 12 + b);
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(x - 4, y - 7 + b); ctx.lineTo(x - 2, y - 2 + b); ctx.moveTo(x + 4, y - 7 + b); ctx.lineTo(x + 2, y - 2 + b); ctx.stroke();
    ctx.fillStyle = '#a0522d'; ctx.fillRect(x - 2.5, y - 2.5 + b, 5, 3);
  }
  function maison(m) {
    ctx.fillStyle = m.mur; ctx.fillRect(m.x - 4, m.y - 5, 8, 5);
    ctx.fillStyle = m.toit; ctx.beginPath(); ctx.moveTo(m.x - 5, m.y - 5); ctx.lineTo(m.x, m.y - 9); ctx.lineTo(m.x + 5, m.y - 5); ctx.fill();
    ctx.fillStyle = '#6b4f3a'; ctx.fillRect(m.x - 1, m.y - 2.5, 2, 2.5);
  }

  function dessinerPerso(f, x, y, dir) {
    const T = tenueDe(f.camp, f.type);
    if (T && T.char) char(f, x, y, dir);
    else if (T && T.camion) camion(x, y, dir);
    else bonhomme(f, x, y, T);
  }

  // ---------- Boucle d'animation ----------
  function frame(etat, t, joueurIdMoi) {
    const now = performance.now();
    const dt = Math.min((now - dernierT) / 1000, 0.1);
    dernierT = now;
    if (!svg || !etat) return;
    synchroniser(etat, t);
    lireJournal(etat);

    // Canevas calé sur le SVG
    const zone = canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(zone.width * dpr), H = Math.round(zone.height * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    const m = svg.getScreenCTM(); if (!m) return;
    ctx.setTransform(m.a * dpr, 0, 0, m.d * dpr, (m.e - zone.left) * dpr, (m.f - zone.top) * dpr);

    const aDessiner = []; // [y, fonction]

    for (const [id, v] of villes) {
      v.maisons.forEach(mz => aDessiner.push([mz.y, () => maison(mz)]));
      v.citoyens.forEach(c => {
        if (v.sousAttaque) { // les habitants se réfugient au centre
          if (!c.cache) { c.cache = true; [c.tx, c.ty] = pointDans(v.cx, v.cy, v.R * 0.3); c.attente = 5; }
          marcher(c, dt * 1.6, v.R * 0.3, v.cx, v.cy);
        } else { c.cache = false; marcher(c, dt, v.R, v.cx, v.cy); }
        aDessiner.push([c.y, () => bonhomme(c, c.x, c.y)]);
      });
      for (const k in v.forces) {
        for (const f of v.forces[k]) {
          if (k === 'rafale') {
            f.orbite += dt * (f.camp === 'gauche' ? 0.35 : 1.1);
            const x = v.cx + Math.cos(f.orbite) * (v.R + 18), y = v.cy - 10 + Math.sin(f.orbite) * (v.R + 8) * 0.6;
            aDessiner.push([9999, () => f.camp === 'gauche' ? ballon(x, y - 6, f.orbite) : avion(x, y, f.orbite + Math.PI / 2)]);
            continue;
          }
          marcher(f, dt, v.R * 0.75, v.cx, v.cy);
          const dir = f.tx >= f.x ? 1 : -1;
          aDessiner.push([f.y, () => dessinerPerso(f, f.x, f.y, dir)]);
        }
      }
    }

    // Manifs
    for (const [id, mf] of manifs) {
      const v = villes.get(id); if (!v) { manifs.delete(id); continue; }
      const dx = Math.cos(mf.angle), dy = Math.sin(mf.angle), px = -dy, py = dx;
      mf.tPhase += dt;
      if (mf.phase === 'marche') {
        const k = clamp((t - mf.t0) / (mf.tArr - mf.t0), 0, 1);
        const tete = (v.R + 150) * (1 - k) + (v.R + 14) * k;
        if (k >= 1) { mf.phase = 'bagarre'; mf.tPhase = 0; }
        for (const b of mf.membres) {
          b.bouge = k < 1; b.phase += dt * 9;
          b.x = v.cx + dx * (tete + b.rang * 7 + b.dec) + px * b.col * 6;
          b.y = v.cy + dy * (tete + b.rang * 7 + b.dec) + py * b.col * 6;
        }
        // banderole de tête
        if (mf.membres.length > 3) {
          const a = mf.membres[1], c = mf.membres[4];
          aDessiner.push([Math.max(a.y, c.y) + 0.1, () => banderole(a, c, mf.banderole)]);
        }
      } else if (mf.phase === 'bagarre') {
        for (const b of mf.membres) { b.bouge = true; b.phase += dt * 14; b.x += rnd(-0.6, 0.6); b.y += rnd(-0.6, 0.6); }
        if (Math.random() < dt * 4) boum(v, mf, 1);
        if (mf.tPhase > 12) { mf.phase = 'fuite'; mf.tPhase = 0; mf.membres.forEach(b => b.fuiteA = rnd(-0.8, 0.8)); }
      } else if (mf.phase === 'casse') {
        for (const b of mf.membres) {
          const ddx = b.cx - b.x, ddy = b.cy - b.y, d = Math.hypot(ddx, ddy);
          if (d > 1) { b.x += ddx / d * Math.min(d, 20 * dt); b.y += ddy / d * Math.min(d, 20 * dt); b.bouge = true; b.phase += dt * 12; }
          else { b.bouge = false; if (Math.random() < dt * 0.5) [b.cx, b.cy] = pointDans(v.cx, v.cy, v.R * 0.8); }
        }
        if (mf.tPhase > 7) { mf.phase = 'fuite'; mf.tPhase = 0; mf.membres.forEach(b => b.fuiteA = rnd(-1, 1)); }
      } else if (mf.phase === 'fuite') {
        for (const b of mf.membres) {
          const a = mf.angle + b.fuiteA;
          b.x += Math.cos(a) * 30 * dt; b.y += Math.sin(a) * 30 * dt; b.bouge = true; b.phase += dt * 16;
        }
        if (mf.tPhase > 5) { manifs.delete(id); continue; }
      }
      const alpha = mf.phase === 'fuite' ? clamp(1 - mf.tPhase / 5, 0, 1) : 1;
      for (const b of mf.membres) aDessiner.push([b.y, () => { ctx.globalAlpha = alpha; bonhomme(b, b.x, b.y, b.tenue); ctx.globalAlpha = 1; }]);
    }

    // Troupes en campagne dans les communes du front : elles tractent, agitent drapeaux et pancartes
    const vues = new Set();
    for (const com of etat.communes || []) {
      if (!com.garnison.length) continue;
      vues.add(com.nom);
      const [cx, cy] = proj(com.lon, com.lat);
      let liste = garnisons.get(com.nom);
      if (!liste) { liste = []; garnisons.set(com.nom, liste); }
      const voulus = [];
      for (const g of com.garnison) {
        const jg = etat.joueurs[g.de]; if (!jg) continue;
        for (const u of Object.keys(g.unites)) for (let i = 0; i < Math.min(g.unites[u] || 0, 6); i++) voulus.push([u, jg]);
      }
      voulus.length = Math.min(voulus.length, 18);
      liste.length = Math.min(liste.length, voulus.length);
      voulus.forEach(([u, jg], i) => {
        const T = tenueDe(jg.camp, u) || {};
        if (!liste[i] || liste[i].type !== u || liste[i].camp !== jg.camp) {
          const [x, y] = pointDans(cx, cy, 16);
          const gauche = jg.camp === 'gauche';
          liste[i] = { x, y, tx: x, ty: y, v: (T.vitesse || 12) * 0.6, phase: rnd(0, 6), attente: rnd(0, 2), peau: pick(PEAUX), type: u, camp: jg.camp, orbite: rnd(0, 6),
            drapeau: i % 4 === 0, couleurDrapeau: gauche ? '#d62828' : '#1d4ed8', pancarte: i % 4 === 2 ? pick(gauche ? PANCARTES_GAUCHE : PANCARTES_DROITE) : null };
        }
      });
      for (const f of liste) {
        if (f.type === 'rafale') { f.orbite += dt * 0.8; const x = cx + Math.cos(f.orbite) * 28, y = cy - 12 + Math.sin(f.orbite) * 14; aDessiner.push([9999, () => f.camp === 'gauche' ? ballon(x, y, f.orbite) : avion(x, y, f.orbite + Math.PI / 2)]); continue; }
        marcher(f, dt, 18, cx, cy);
        aDessiner.push([f.y, () => dessinerPerso(f, f.x, f.y, f.tx >= f.x ? 1 : -1)]);
      }
    }
    for (const nom of [...garnisons.keys()]) if (!vues.has(nom)) garnisons.delete(nom);

    // Colonnes de troupes en marche
    for (const c of etat.convois) {
      const a = villes.get(c.de);
      let b = villes.get(c.vers);
      if (c.commune) { const com = window.Moteur.communeDe(etat, c.commune); if (com) { const [x, y] = proj(com.lon, com.lat); b = { cx: x, cy: y }; } }
      if (!a || !b) continue;
      let [x1, y1, x2, y2] = [a.cx, a.cy, b.cx, b.cy];
      if (c.retour) [x1, y1, x2, y2] = [x2, y2, x1, y1];
      const L = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / L, uy = (y2 - y1) / L;
      const k = clamp((t - c.depart) / (c.arrivee - c.depart), 0, 1);
      const types = [];
      for (const u of Object.keys(c.unites)) for (let i = 0; i < Math.min(c.unites[u] || 0, 12); i++) types.push(u);
      const liste = types.slice(0, 36);
      const dir = ux >= 0 ? 1 : -1;
      liste.forEach((u, i) => {
        const rang = Math.floor(i / 2), cote = i % 2 ? 1 : -1;
        const s = clamp(k * L - rang * 8, 0, L);
        const x = x1 + ux * s - uy * cote * 3.5, y = y1 + uy * s + ux * cote * 3.5;
        const T = tenueDe(etat.joueurs[c.de].camp, u);
        const p = { type: u, camp: etat.joueurs[c.de].camp, bouge: s > 0 && s < L, phase: t * 12 + i, peau: PEAUX[i % PEAUX.length], pancarte: T.pancarte && i % 3 === 2 ? PANCARTES_GAUCHE[i % PANCARTES_GAUCHE.length] : null };
        if ((i === 0 || T.drapeau && i % 4 === 3) && u !== 'rafale' && u !== 'blinde') { p.drapeau = true; p.couleurDrapeau = i === 0 ? a.couleur : '#d62828'; p.pancarte = null; }
        if (c.retour && c.butin && i % 3 === 1) p.pancarte = '💰';
        if (u === 'rafale') aDessiner.push([9999, () => p.camp === 'gauche' ? ballon(x, y - 25, t) : avion(x, y - 25, Math.atan2(uy, ux))]);
        else aDessiner.push([y, () => dessinerPerso(p, x, y, dir)]);
      });
    }

    aDessiner.sort((p, q) => p[0] - q[0]);
    for (const [, f] of aDessiner) f();

    // Effets (explosions, incendies)
    ctx.textAlign = 'center';
    for (let i = effets.length - 1; i >= 0; i--) {
      const e = effets[i]; e.t += dt;
      if (e.t > e.dur) { effets.splice(i, 1); continue; }
      if (e.t < 0) continue;
      const k = e.t / e.dur;
      ctx.globalAlpha = e.e === '🔥' ? (k > 0.8 ? (1 - k) * 5 : 1) : 1 - k;
      const taille = e.taille * (e.e === '🔥' ? 1 + Math.sin(e.t * 12) * 0.12 : 0.6 + k * 0.8);
      ctx.font = taille + 'px system-ui, sans-serif';
      ctx.fillText(e.e, e.x, e.y);
    }
    ctx.globalAlpha = 1;
  }

  function banderole(a, c, txt) {
    if (c.x < a.x) [a, c] = [c, a];
    const ya = a.y - 9, yc = c.y - 9;
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(a.x, a.y - 6); ctx.lineTo(a.x, ya - 7); ctx.moveTo(c.x, c.y - 6); ctx.lineTo(c.x, yc - 7); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath();
    ctx.moveTo(a.x, ya - 7); ctx.lineTo(c.x, yc - 7); ctx.lineTo(c.x, yc - 1); ctx.lineTo(a.x, ya - 1); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#d62828'; ctx.lineWidth = 0.4; ctx.stroke();
    ctx.save(); ctx.translate((a.x + c.x) / 2, (ya + yc) / 2 - 3.2); ctx.rotate(Math.atan2(yc - ya, c.x - a.x));
    ctx.fillStyle = '#d62828'; ctx.font = 'bold 3.6px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, 0, 0); ctx.restore(); ctx.textBaseline = 'alphabetic';
  }

  // Outils de dessin partagés avec la vue « Ma ville »
  function avecCtx(c, f) { const ancien = ctx; ctx = c; try { f(); } finally { ctx = ancien; } }
  window.Foule = {
    init, frame, rayon,
    dessin: { avecCtx, bonhomme, char, camion, ballon, avion, dessinerPerso, tenueDe, TENUES, TENUES_GAUCHE, PEAUX, HABITS, MANIF, PANCARTES, PANCARTES_DROITE, PANCARTES_GAUCHE, ROUSPETE },
  };
})();
