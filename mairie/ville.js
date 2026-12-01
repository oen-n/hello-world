// Vue « Ma ville » : la ville en 3D isométrique façon pixel, avec ses routes, ses bâtiments,
// ses habitants, ses voitures, ses forces… et les manifs / attaques qui débarquent.
// Purement visuel : on dessine à partir de l'état de la partie.
(function () {
  'use strict';
  const TW = 32, TH = 16;                       // taille d'une case à l'écran (zoom 1)
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = l => l[Math.floor(Math.random() * l.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const iso = (gx, gy) => [(gx - gy) * TW / 2, (gx + gy) * TH / 2];
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  let canvas, ctx, D;
  let cam = { x: 0, y: 0, z: 1.5 }, camCible = null;
  let vu = null, tailleVue = 0, dernierId = null, dernierT = performance.now();
  let survol = null;
  let agents = [], voitures = [], forces = {}, manif = null, colonnes = new Map();
  const effets = [];
  let surCase = null, survolCb = null;

  function init(c, { onCase }) {
    canvas = c; ctx = canvas.getContext('2d'); D = window.Foule.dessin; surCase = onCase;
    // Glisser pour se déplacer, molette pour zoomer, toucher une case pour construire
    let glisse = null;
    canvas.addEventListener('pointerdown', e => { glisse = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, bouge: false }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      survol = caseSous(e.clientX - r.left, e.clientY - r.top);
      if (!glisse) return;
      const dx = e.clientX - glisse.x, dy = e.clientY - glisse.y;
      if (Math.hypot(dx, dy) > 7) glisse.bouge = true;
      if (glisse.bouge) { cam.x = glisse.cx - dx / cam.z; cam.y = glisse.cy - dy / cam.z; camCible = null; }
    });
    canvas.addEventListener('pointerup', e => {
      if (glisse && !glisse.bouge) {
        const r = canvas.getBoundingClientRect();
        const c = caseSous(e.clientX - r.left, e.clientY - r.top);
        if (c && surCase) surCase(c[0], c[1]);
      }
      glisse = null;
    });
    canvas.addEventListener('pointerleave', () => { survol = null; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); zoomer(e.deltaY > 0 ? 0.85 : 1.18); }, { passive: false });
  }
  function zoomer(f) { cam.z = clamp(cam.z * f, 0.5, 4); }
  function caseSous(sx, sy) {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    const wx = (sx - W / 2) / cam.z + cam.x, wy = (sy - H / 2) / cam.z + cam.y;
    const gx = Math.floor((wx / (TW / 2) + wy / (TH / 2)) / 2), gy = Math.floor((wy / (TH / 2) - wx / (TW / 2)) / 2);
    return [gx, gy];
  }
  function recentrer(g) {
    const W = canvas.clientWidth || 600, H = canvas.clientHeight || 500;
    const [x, y] = iso(g.taille / 2, g.taille / 2);
    cam.x = x; cam.y = y - 10;
    cam.z = clamp(Math.min(W / ((g.taille + 2) * TW), H / ((g.taille + 2) * TH + 60)) * 1.25, 0.6, 3);
  }

  // ---------- Petites briques de dessin ----------
  function poly(pts, fill) { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill(); }
  function losange(gx, gy, fill) { poly([iso(gx, gy), iso(gx + 1, gy), iso(gx + 1, gy + 1), iso(gx, gy + 1)], fill); }
  // Bloc 3D : centre (cx, cy) en cases, taille sx × sy cases, hauteur h pixels
  function bloc(cx, cy, sx, sy, h, haut, gauche, droite) {
    const N = iso(cx - sx / 2, cy - sy / 2), E = iso(cx + sx / 2, cy - sy / 2), S = iso(cx + sx / 2, cy + sy / 2), W = iso(cx - sx / 2, cy + sy / 2);
    const up = p => [p[0], p[1] - h];
    poly([W, S, up(S), up(W)], gauche);
    poly([S, E, up(E), up(S)], droite);
    poly([up(N), up(E), up(S), up(W)], haut);
    return { N: up(N), E: up(E), S: up(S), W: up(W), Wb: W, Sb: S, Eb: E, h };
  }
  function fenetres(P0, P1, h, lignes, colonnes, couleur, bas = 0.15) {
    ctx.fillStyle = couleur;
    for (let i = 0; i < lignes; i++) for (let k = 0; k < colonnes; k++) {
      const u = (k + 0.5) / colonnes, v = bas + (i + 0.5) * (0.8 - bas) / lignes;
      const x = P0[0] + (P1[0] - P0[0]) * u, y = P0[1] + (P1[1] - P0[1]) * u - h * v;
      ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
    }
  }
  function toit2pans(b, haut, tuile1, tuile2, mur) {
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - haut];
    const A = mid(b.W, b.N), B = mid(b.S, b.E);
    poly([b.N, A, B, b.E], tuile2);
    poly([b.W, A, B, b.S], tuile1);
    poly([b.S, B, b.E], mur);
  }
  function drapeau(x, y, camp, couleur) {
    ctx.fillStyle = '#555'; ctx.fillRect(Math.round(x), Math.round(y) - 14, 1, 14);
    const f = Math.sin(performance.now() / 200) > 0 ? 0 : 1;
    if (couleur) { ctx.fillStyle = couleur; ctx.fillRect(Math.round(x) + 1, Math.round(y) - 14 + f, 7, 4); return; }
    if (camp === 'gauche') { ctx.fillStyle = '#d62828'; ctx.fillRect(Math.round(x) + 1, Math.round(y) - 14 + f, 7, 4); }
    else { const c = ['#1d3fae', '#fff', '#d62828']; c.forEach((k, i) => { ctx.fillStyle = k; ctx.fillRect(Math.round(x) + 1 + i * 2.4, Math.round(y) - 14 + f, 2.4, 4); }); }
  }
  function arbre(gx, gy, t, taille = 1) {
    const [x, y] = iso(gx, gy);
    ctx.fillStyle = '#6b4423'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 5 * taille, 2, 5 * taille);
    const s = Math.sin(t * 1.5 + gx * 3) * 0.4;
    ctx.fillStyle = '#2f6b2a'; ctx.beginPath(); ctx.arc(x + s, y - 7 * taille, 4.5 * taille, 0, 7); ctx.fill();
    ctx.fillStyle = '#3f8a35'; ctx.beginPath(); ctx.arc(x - 1 + s, y - 8 * taille, 3 * taille, 0, 7); ctx.fill();
  }

  // ---------- Bâtiments ----------
  function batiment(type, gx, gy, j, t) {
    const cx = gx + 0.5, cy = gy + 0.5, g = j.camp === 'gauche', h01 = hash(gx, gy);
    const nuit = '#ffe08a', jour = '#9ad0ff';
    switch (type) {
      case 'mairie': {
        const h = 14 + 2 * j.bat.mairie;
        const b = bloc(cx, cy, 0.92, 0.92, h, '#6a7a99', '#efe6d2', '#d3c7ad');
        fenetres(b.Wb, b.Sb, h, 2 + Math.floor(j.bat.mairie / 2), 4, jour);
        fenetres(b.Sb, b.Eb, h, 2 + Math.floor(j.bat.mairie / 2), 4, jour);
        // la photo de la ville en affiche géante sur la façade
        const img = window.photoImage && window.photoImage(j.id);
        if (img) {
          const P = (u, v) => [b.Wb[0] + (b.Sb[0] - b.Wb[0]) * u, b.Wb[1] + (b.Sb[1] - b.Wb[1]) * u - h * v];
          poly([P(0.12, 0.95), P(0.88, 0.95), P(0.88, 0.25), P(0.12, 0.25)], '#fff');
          const o = P(0.16, 0.91), ux = P(0.84, 0.91), vy = P(0.16, 0.29);
          ctx.save();
          ctx.transform(ux[0] - o[0], ux[1] - o[1], vy[0] - o[0], vy[1] - o[1], o[0], o[1]);
          ctx.drawImage(img, 0, 0, 1, 1);
          ctx.restore();
        }
        // porte et horloge
        const px = (b.Wb[0] + b.Sb[0]) / 2, py = (b.Wb[1] + b.Sb[1]) / 2;
        ctx.fillStyle = '#6b4423'; ctx.fillRect(Math.round(px) - 2, Math.round(py) - 5, 3, 5);
        const t2 = bloc(cx, cy, 0.42, 0.42, h + 7, '#4a5a7a', '#5b6b8a', '#4a5a7a');
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc((t2.W[0] + t2.S[0]) / 2, (t2.W[1] + t2.S[1]) / 2 + 3, 1.6, 0, 7); ctx.fill();
        drapeau(t2.N[0], t2.N[1], j.camp);
        break;
      }
      case 'commissariat': {
        const b = bloc(cx, cy, 0.84, 0.84, 11, g ? '#9b1c1c' : '#2b4c9b', g ? '#f4dede' : '#e8eef6', g ? '#dcbcbc' : '#c9d3e2');
        ctx.fillStyle = g ? '#d62828' : '#1d4ed8';
        poly([[b.Wb[0], b.Wb[1] - 7], [b.Sb[0], b.Sb[1] - 7], [b.Sb[0], b.Sb[1] - 9], [b.Wb[0], b.Wb[1] - 9]], ctx.fillStyle);
        fenetres(b.Wb, b.Sb, 11, 1, 3, jour, 0.05); fenetres(b.Sb, b.Eb, 11, 1, 3, jour, 0.05);
        if (g) drapeau(b.N[0], b.N[1], 'gauche');
        else { const on = Math.floor(t * 4) % 2; ctx.fillStyle = on ? '#ff2d2d' : '#2d6bff'; ctx.fillRect(Math.round(b.N[0]) - 1, Math.round(b.N[1]) + 2, 3, 2); }
        break;
      }
      case 'caserne': {
        const b = bloc(cx, cy, 0.9, 0.7, 9, g ? '#222' : '#4b5320', g ? '#4a4a4a' : '#8a9a5b', g ? '#333' : '#6f7d48');
        fenetres(b.Wb, b.Sb, 9, 1, 4, g ? '#ff6b6b' : '#c9d6a3');
        if (g) { ['#ff006e', '#ffd60a', '#06d6a0'].forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(Math.round(b.Sb[0] + 3 + i * 3), Math.round(b.Sb[1] - 5 - i), 3, 2); }); }
        drapeau(b.N[0], b.N[1], j.camp, g ? '#111' : null);
        break;
      }
      case 'logements': {
        const v = Math.floor(h01 * (g ? 4 : 5));
        if (v >= 3 || (g && v >= 2)) { // immeuble
          const h = 16 + Math.floor(hash(gy, gx) * 12);
          const b = bloc(cx, cy, 0.78, 0.78, h, '#8a8578', ['#d9d4c7', '#e6d3c1', '#cfd8dc'][v % 3], ['#b8b2a3', '#c9b29b', '#aab4b8'][v % 3]);
          const l = Math.floor(h / 6);
          fenetres(b.Wb, b.Sb, h, l, 3, Math.sin(gx * 9 + gy) > 0.3 ? nuit : jour);
          fenetres(b.Sb, b.Eb, h, l, 3, jour);
        } else { // maison
          const murs = [['#fff3e0', '#e8d5b9'], ['#fde2c4', '#e6c7a3'], ['#e9edc9', '#cfd4a8']][v];
          const b = bloc(cx, cy, 0.62, 0.62, 7, murs[0], murs[0], murs[1]);
          toit2pans(b, 6, v === 1 ? '#5d6d7e' : '#b5442e', v === 1 ? '#46525e' : '#8e3322', murs[1]);
          fenetres(b.Wb, b.Sb, 7, 1, 2, jour, 0.1);
        }
        break;
      }
      case 'fetes': {
        const [x, y] = iso(cx, cy), A = [x, y - 20];
        const W = iso(cx - 0.4, cy + 0.4), S = iso(cx + 0.4, cy + 0.4), E = iso(cx + 0.4, cy - 0.4);
        for (let i = 0; i < 4; i++) {
          const u0 = i / 4, u1 = (i + 1) / 4, P = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
          poly([A, P(W, S, u0), P(W, S, u1)], i % 2 ? '#fff' : '#d62828');
          poly([A, P(S, E, u0), P(S, E, u1)], i % 2 ? '#e5e5e5' : '#b51f1f');
        }
        drapeau(A[0], A[1] + 1, j.camp, pick(['#ffd60a', '#06d6a0', '#ff006e']));
        break;
      }
      case 'barricades': {
        for (let i = 0; i < 3; i++) {
          const ox = -0.25 + i * 0.25;
          const b = bloc(cx + ox, cy - ox, 0.12, 0.5, 4, '#eee', '#d62828', '#fff');
          ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(b.W[0]) + 1, Math.round(b.W[1]) + 1, 2, 2);
        }
        const [x, y] = iso(cx + 0.25, cy + 0.2);
        ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x, y - 2, 2.5, 0, 7); ctx.arc(x + 4, y - 1, 2.5, 0, 7); ctx.fill();
        break;
      }
      case 'cameras': {
        const [x, y] = iso(cx, cy);
        if (g) { // antenne de radio libre
          for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#fff' : '#d62828'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 4 - i * 4, 2, 4); }
          ctx.fillStyle = Math.floor(t * 2) % 2 ? '#ff2d2d' : '#550000'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 28, 2, 2);
          const b = bloc(cx + 0.2, cy + 0.2, 0.3, 0.3, 5, '#ddd', '#bbb', '#999');
          void b;
        } else {
          ctx.fillStyle = '#666'; ctx.fillRect(Math.round(x), Math.round(y) - 20, 1, 20);
          ctx.fillStyle = '#333'; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 21, 5, 3);
          ctx.fillStyle = Math.floor(t * 2) % 2 ? '#ff2d2d' : '#333'; ctx.fillRect(Math.round(x) + 3, Math.round(y) - 21, 1, 1);
        }
        break;
      }
      case 'ecole': {
        // cour de récré devant
        poly([iso(gx + 0.1, gy + 0.55), iso(gx + 0.9, gy + 0.55), iso(gx + 0.9, gy + 0.95), iso(gx + 0.1, gy + 0.95)], '#d9c9a3');
        const [hx, hy] = iso(gx + 0.3, gy + 0.75); ctx.fillStyle = '#e63946'; ctx.fillRect(Math.round(hx) - 2, Math.round(hy) - 1, 1, 1); ctx.fillRect(Math.round(hx) + 3, Math.round(hy), 1, 1);
        const b = bloc(cx, cy - 0.15, 0.86, 0.5, 9, '#f6e3a1', '#f6e3a1', '#dcc67f');
        toit2pans(b, 5, '#c2410c', '#9a3412', '#dcc67f');
        fenetres(b.Wb, b.Sb, 9, 1, 4, jour, 0.15);
        fenetres(b.Sb, b.Eb, 9, 1, 2, jour, 0.15);
        // la cloche et le drapeau
        const mid = [(b.N[0] + b.E[0]) / 2, (b.N[1] + b.E[1]) / 2];
        drapeau(mid[0], mid[1] - 4, j.camp);
        // des écoliers qui courent dans la cour
        for (let i = 0; i < 3; i++) {
          const u = (Math.sin(t * 1.7 + i * 2.1) + 1) / 2;
          const [ex, ey] = iso(gx + 0.2 + u * 0.6, gy + 0.65 + i * 0.1);
          ctx.fillStyle = ['#2a9d8f', '#ffb703', '#e76f51'][i]; ctx.fillRect(Math.round(ex), Math.round(ey) - 3, 1, 2);
          ctx.fillStyle = '#f1c27d'; ctx.fillRect(Math.round(ex), Math.round(ey) - 4, 1, 1);
        }
        break;
      }
      case 'usine': {
        const b = bloc(cx + 0.05, cy + 0.05, 0.8, 0.8, 10, '#7a3b2e', '#a5523a', '#853f2c');
        // toit en dents de scie
        for (let i = 0; i < 3; i++) {
          const u0 = i / 3, u1 = (i + 1) / 3, P = (p, q, u) => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
          const a = P(b.W, b.S, u0), c = P(b.W, b.S, u1), a2 = P(b.N, b.E, u0), c2 = P(b.N, b.E, u1);
          poly([a, a2, [c2[0], c2[1] - 5], [c[0], c[1] - 5]], i % 2 ? '#6b7280' : '#7b8494');
          poly([[c[0], c[1] - 5], c, c2, [c2[0], c2[1] - 5]], '#9ad0ff');
        }
        fenetres(b.Wb, b.Sb, 10, 1, 4, '#ffd27a', 0.2);
        // cheminées qui fument
        for (const [ox, oy] of [[-0.25, -0.25], [0.05, -0.3]]) {
          const ch = bloc(cx + ox, cy + oy, 0.12, 0.12, 24, '#555', '#8b3a2a', '#6e2d20');
          ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(ch.W[0]), Math.round(ch.W[1]) + 3, 3, 1);
          for (let f = 0; f < 4; f++) {
            const k = ((t * 0.5 + f / 4 + ox) % 1 + 1) % 1;
            ctx.globalAlpha = 0.55 * (1 - k);
            ctx.fillStyle = '#9ca3af';
            ctx.beginPath(); ctx.arc(ch.N[0] + 1 + k * 10 + Math.sin(t * 2 + f) * 1.5, ch.N[1] - 2 - k * 22, 2 + k * 5, 0, 7); ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
        if (g) drapeau(b.E[0] - 2, b.E[1], 'gauche');
        break;
      }
      case 'stade': {
        // 2 × 2 cases : gradins tout autour, pelouse rayée au milieu
        const X = gx + 1, Y = gy + 1;
        bloc(X, Y - 0.85, 1.9, 0.25, 12, '#c4c9d0', '#8b929c', '#737a84');
        bloc(X - 0.85, Y + 0.12, 0.25, 1.45, 12, '#c4c9d0', '#8b929c', '#737a84');
        for (let i = 0; i < 6; i++) {
          const x0 = X - 0.65 + i * 0.25, x1 = x0 + 0.25;
          poly([iso(x0, Y - 0.7), iso(x1, Y - 0.7), iso(x1, Y + 0.8), iso(x0, Y + 0.8)], i % 2 ? '#3fa34d' : '#4cb85a');
        }
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.7;
        ctx.beginPath(); const L = [iso(X - 0.6, Y - 0.62), iso(X + 0.82, Y - 0.62), iso(X + 0.82, Y + 0.72), iso(X - 0.6, Y + 0.72)];
        ctx.moveTo(L[0][0], L[0][1]); L.forEach(p => ctx.lineTo(p[0], p[1])); ctx.closePath();
        const m1 = iso(X + 0.11, Y - 0.62), m2 = iso(X + 0.11, Y + 0.72); ctx.moveTo(m1[0], m1[1]); ctx.lineTo(m2[0], m2[1]); ctx.stroke();
        const [lx, ly] = iso(X + 0.11, Y + 0.05); ctx.beginPath(); ctx.ellipse(lx, ly, 6, 3, 0, 0, 7); ctx.stroke();
        // buts
        for (const xb of [X - 0.6, X + 0.82]) { const [p1, p2] = [iso(xb, Y - 0.08), iso(xb, Y + 0.18)]; ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(p1[0]), Math.round(p1[1]) - 4, 1, 4); ctx.fillRect(Math.round(p2[0]), Math.round(p2[1]) - 4, 1, 4); ctx.fillRect(Math.round(Math.min(p1[0], p2[0])), Math.round(Math.min(p1[1], p2[1])) - 4, Math.abs(p2[0] - p1[0]) + 1, 1); }
        // joueurs et ballon
        for (let i = 0; i < 10; i++) {
          const u = (Math.sin(t * 1.3 + i * 1.7) + 1) / 2, w = (Math.cos(t * 0.9 + i * 2.3) + 1) / 2;
          const [px, py] = iso(X - 0.55 + u * 1.3, Y - 0.55 + w * 1.2);
          ctx.fillStyle = i % 2 ? '#d62828' : '#1d4ed8'; ctx.fillRect(Math.round(px), Math.round(py) - 4, 2, 3);
          ctx.fillStyle = '#f1c27d'; ctx.fillRect(Math.round(px), Math.round(py) - 5, 2, 1);
        }
        const [bx, by] = iso(X + 0.1 + Math.sin(t * 1.1) * 0.6, Y + Math.cos(t * 1.4) * 0.55); ctx.fillStyle = '#fff'; ctx.fillRect(Math.round(bx), Math.round(by) - 1, 2, 2);
        // supporters dans les gradins du fond, qui sautent
        for (let r = 0; r < 2; r++) for (let i = 0; i < 26; i++) {
          const [fx, fy] = iso(X - 0.9 + i * 0.07, Y - 0.95 + r * 0.12);
          ctx.fillStyle = ['#d62828', '#ffd60a', '#1d4ed8', '#fff', j.couleur][(i + r) % 5];
          ctx.fillRect(Math.round(fx), Math.round(fy) - 12 + r * 2 - (Math.sin(t * 7 + i * 0.8) > 0.5 ? 1 : 0), 1, 2);
        }
        for (let r = 0; r < 2; r++) for (let i = 0; i < 20; i++) {
          const [fx, fy] = iso(X - 0.95 + r * 0.12, Y - 0.6 + i * 0.07);
          ctx.fillStyle = ['#ffd60a', '#d62828', j.couleur, '#fff'][(i + r) % 4];
          ctx.fillRect(Math.round(fx), Math.round(fy) - 12 + r * 2 - (Math.sin(t * 7 + i) > 0.5 ? 1 : 0), 1, 2);
        }
        // gradins bas devant (pour voir le terrain)
        bloc(X + 0.08, Y + 0.9, 1.75, 0.18, 3, '#c4c9d0', '#8b929c', '#737a84');
        bloc(X + 0.9, Y + 0.05, 0.18, 1.5, 3, '#c4c9d0', '#8b929c', '#737a84');
        // projecteurs aux coins
        for (const [ox, oy] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]]) {
          const [px, py] = iso(X + ox, Y + oy);
          ctx.fillStyle = '#555'; ctx.fillRect(Math.round(px), Math.round(py) - 30, 1, 30);
          ctx.fillStyle = '#fff6c2'; ctx.fillRect(Math.round(px) - 2, Math.round(py) - 33, 5, 3);
        }
        break;
      }
      case 'parc': {
        losange(gx, gy, g ? '#7a5a3a' : '#5fae4e');
        if (g) { // jardin partagé : rangées de légumes et un tournesol
          for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) {
            const [x, y] = iso(gx + 0.15 + r * 0.22, gy + 0.15 + k * 0.22);
            ctx.fillStyle = ['#3f8a35', '#e63946', '#f4a261', '#3f8a35'][r]; ctx.fillRect(Math.round(x) - 1, Math.round(y) - 2, 2, 2);
          }
          const [x, y] = iso(cx + 0.25, cy - 0.2);
          ctx.fillStyle = '#3f8a35'; ctx.fillRect(Math.round(x), Math.round(y) - 9, 1, 9);
          ctx.fillStyle = '#ffd60a'; ctx.beginPath(); ctx.arc(x, y - 10, 2.5, 0, 7); ctx.fill();
        } else {
          arbre(cx - 0.2, cy - 0.15, t); arbre(cx + 0.22, cy + 0.15, t, 0.8);
          const [x, y] = iso(cx - 0.1, cy + 0.25); ctx.fillStyle = '#8b5a2b'; ctx.fillRect(Math.round(x) - 3, Math.round(y) - 2, 6, 1);
        }
        break;
      }
      default: {
        const B = window.Moteur.BATIMENTS[type];
        if (!B || !B.apparence) break;
        const A = B.apparence, h = A.hauteur, sombre = c => '#' + c.slice(1).match(/../g).map(x => Math.max(0, parseInt(x, 16) - 40).toString(16).padStart(2, '0')).join('');
        let haut;
        if (A.forme === 'arbre') { arbre(cx - 0.2, cy - 0.1, t, 1.2); arbre(cx + 0.2, cy + 0.15, t, 1); haut = iso(cx, cy); haut = [haut[0], haut[1] - 14]; }
        else if (A.forme === 'tente' || A.forme === 'dome') {
          const [x, y] = iso(cx, cy);
          if (A.forme === 'dome') { const b = bloc(cx, cy, 0.8, 0.8, 4, A.mur, A.mur, sombre(A.mur)); ctx.fillStyle = A.toit; ctx.beginPath(); ctx.ellipse(x, b.N[1] + 6, 11, h * 0.6, 0, Math.PI, 0); ctx.fill(); haut = [x, y - 4 - h * 0.6]; }
          else { const W = iso(cx - 0.4, cy + 0.4), S = iso(cx + 0.4, cy + 0.4), E = iso(cx + 0.4, cy - 0.4), A2 = [x, y - h]; poly([A2, W, S], A.mur); poly([A2, S, E], A.toit); haut = A2; }
        } else {
          const tailles = { maison: [0.62, 0.62], immeuble: [0.76, 0.76], hangar: [0.9, 0.7], tour: [0.42, 0.42] }[A.forme] || [0.8, 0.8];
          const b = bloc(cx, cy, tailles[0], tailles[1], h, A.toit, A.mur, sombre(A.mur));
          if (A.forme === 'maison') toit2pans(b, 6, A.toit, sombre(A.toit), sombre(A.mur));
          fenetres(b.Wb, b.Sb, h, Math.max(1, Math.floor(h / 7)), A.forme === 'tour' ? 1 : 3, jour);
          fenetres(b.Sb, b.Eb, h, Math.max(1, Math.floor(h / 7)), A.forme === 'tour' ? 1 : 2, jour);
          haut = b.N;
        }
        // l'emoji du bâtiment flotte au-dessus, comme une enseigne
        ctx.save(); ctx.font = '9px system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(B.emoji, haut[0], haut[1] - 3 + Math.sin(t * 2 + gx) * 1); ctx.restore();
        break;
      }
    }
  }

  // ---------- Sol ----------
  function sol(g, j, t) {
    const n = g.taille, M = 4;
    for (let s = -2 * M; s <= 2 * (n + M); s++) {
      for (let gx = -M; gx < n + M; gx++) {
        const gy = s - gx; if (gy < -M || gy >= n + M) continue;
        const dedans = gx >= 0 && gy >= 0 && gx < n && gy < n;
        const h = hash(gx, gy);
        if (!dedans) { // campagne autour
          const champ = Math.floor(hash(Math.floor(gx / 2), Math.floor(gy / 2)) * 4);
          losange(gx, gy, ['#a8894f', '#c2a35a', '#7c9a45', '#93ad55'][champ]);
          if (champ < 2) { ctx.fillStyle = '#00000014'; const [x, y] = iso(gx + 0.5, gy + 0.5); ctx.fillRect(Math.round(x) - 8, Math.round(y), 16, 1); }
          continue;
        }
        const type = g.cases[gx + ',' + gy];
        if (type === 'route') { route(g, gx, gy); continue; }
        if (type === 'stade' || (type && type[0] === '@')) { losange(gx, gy, '#9ca3af'); continue; }
        losange(gx, gy, (gx + gy) % 2 ? '#6fb35a' : '#69ad55');
        if (h > 0.6) { ctx.fillStyle = '#5a9a47'; const [x, y] = iso(gx + h, gy + 0.4); ctx.fillRect(Math.round(x), Math.round(y), 2, 1); }
      }
    }
  }
  function route(g, gx, gy) {
    losange(gx, gy, '#9aa0a6');
    poly([iso(gx + 0.08, gy + 0.08), iso(gx + 0.92, gy + 0.08), iso(gx + 0.92, gy + 0.92), iso(gx + 0.08, gy + 0.92)], '#575c63');
    const [cx, cy] = iso(gx + 0.5, gy + 0.5);
    ctx.fillStyle = '#e9e3c4';
    for (const [dx, dy] of DIRS) {
      if (g.cases[(gx + dx) + ',' + (gy + dy)] !== 'route') continue;
      const [ex, ey] = iso(gx + 0.5 + dx * 0.5, gy + 0.5 + dy * 0.5);
      for (let u = 0.25; u < 1; u += 0.5) ctx.fillRect(Math.round(cx + (ex - cx) * u), Math.round(cy + (ey - cy) * u), 2, 1);
    }
  }

  // ---------- Habitants, voitures, forces ----------
  function routesDe(g) { const r = []; for (const k in g.cases) if (g.cases[k] === 'route') { const [x, y] = k.split(',').map(Number); r.push([x, y]); } return r; }
  function voisinsRoute(g, x, y) { return DIRS.map(([dx, dy]) => [x + dx, y + dy]).filter(([a, b]) => g.cases[a + ',' + b] === 'route'); }
  function nouvelAgent(g, routes, vitesse) {
    const [x, y] = routes.length ? pick(routes) : [Math.floor(rnd(0, g.taille)), Math.floor(rnd(0, g.taille))];
    return { x: x + 0.5, y: y + 0.5, cx: x, cy: y, px: x, py: y, tx: x, ty: y, v: vitesse * rnd(0.8, 1.2), ox: rnd(-0.22, 0.22), oy: rnd(-0.22, 0.22), phase: rnd(0, 6), pause: 0 };
  }
  function avancer(a, g, dt, libre) {
    if (a.but) { // déplacement direct vers une cible (ligne de défense…)
      const dx = a.but[0] - a.x, dy = a.but[1] - a.y, d = Math.hypot(dx, dy);
      if (d < 0.03) { a.bouge = false; return; }
      const p = Math.min(d, a.v * 1.3 * dt); a.x += dx / d * p; a.y += dy / d * p; a.bouge = true; a.phase += dt * 10; a.dir = dx - dy;
      return;
    }
    if (a.pause > 0) { a.pause -= dt; a.bouge = false; return; }
    const tx = a.tx + 0.5 + a.ox, ty = a.ty + 0.5 + a.oy;
    const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
    if (d < 0.02) {
      a.px = a.cx; a.py = a.cy; a.cx = a.tx; a.cy = a.ty;
      let v = libre ? DIRS.map(([p, q]) => [a.cx + p, a.cy + q]).filter(([p, q]) => p >= 0 && q >= 0 && p < g.taille && q < g.taille) : voisinsRoute(g, a.cx, a.cy);
      if (!v.length) { const r = routesDe(g); if (r.length) { const [x, y] = pick(r); a.cx = a.tx = x; a.cy = a.ty = y; a.x = x + 0.5; a.y = y + 0.5; } return; }
      const sansRetour = v.filter(([p, q]) => p !== a.px || q !== a.py);
      [a.tx, a.ty] = pick(sansRetour.length ? sansRetour : v);
      if (Math.random() < 0.08 && !a.voiture) a.pause = rnd(0.5, 2.5);
      return;
    }
    const p = Math.min(d, a.v * dt);
    a.x += dx / d * p; a.y += dy / d * p; a.bouge = true; a.phase += dt * 10; a.dir = dx - dy; a.dgx = dx; a.dgy = dy;
  }
  function voiture(a) {
    const le = Math.abs(a.dgx || 1) > Math.abs(a.dgy || 0);
    const sx = le ? 0.34 : 0.18, sy = le ? 0.18 : 0.34;
    const b = bloc(a.x, a.y, sx, sy, 3, a.couleur, a.couleur, a.sombre);
    bloc(a.x - (le ? 0.03 : 0), a.y - (le ? 0 : 0.03), sx * 0.55, sy * 0.7, 5, '#cfe8ff', a.couleur, a.sombre);
    void b;
  }

  function personne(p, x, y, tenue) {
    ctx.save(); ctx.translate(x, y); ctx.scale(0.55, 0.55);
    if (p.type) D.dessinerPerso(p, 0, 0, p.dir >= 0 ? 1 : -1);
    else D.bonhomme(p, 0, 0, tenue);
    ctx.restore();
  }

  function synchroniser(etat, j, g, t) {
    const routes = routesDe(g);
    // habitants
    const nbH = clamp(Math.round(j.pop / 120), 6, 70);
    while (agents.length < nbH) agents.push(Object.assign(nouvelAgent(g, routes, rnd(0.5, 0.8)), { peau: pick(D.PEAUX), habit: pick(D.HABITS), jambes: pick(['#334155', '#1e293b', '#3f3f46', '#1d4ed8']) }));
    agents.length = nbH;
    agents.forEach((a, i) => { a.pancarte = j.humeur < 35 && i % 5 === 0 ? (a.pancarte || pick(D.ROUSPETE)) : null; });
    // voitures
    const nbV = routes.length ? clamp(Math.round(j.pop / 500), 2, 26) : 0;
    while (voitures.length < nbV) {
      const c = pick(['#e63946', '#f1faee', '#1d3557', '#ffb703', '#2a9d8f', '#6d6875', '#8ecae6', '#222']);
      voitures.push(Object.assign(nouvelAgent(g, routes, rnd(1.6, 2.4)), { voiture: true, couleur: c, sombre: '#0005', ox: 0, oy: 0 }));
    }
    voitures.length = nbV;
    // forces de l'ordre
    const maison = type => { const k = Object.keys(g.cases).filter(c => g.cases[c] === type); return k.length ? k[0].split(',').map(Number) : null; };
    const mairie = maison('mairie') || [g.taille / 2, g.taille / 2];
    for (const k of Object.keys(window.Moteur.UNITES)) {
      const T = D.tenueDe(j.camp, k); if (!T) continue;
      const n = Math.min(j.unites[k] || 0, T.cap);
      const l = forces[k] || (forces[k] = []);
      if (l.length && l[0].camp !== j.camp) l.length = 0;
      const base = (['soldat', 'para', 'blinde', 'rafale'].includes(k) || (window.Moteur.UNITES[k].req || [])[0] === 'caserne' ? maison('caserne') : maison('commissariat')) || mairie;
      while (l.length < n) {
        const a = nouvelAgent(g, routes.filter(([x, y]) => Math.abs(x - base[0]) + Math.abs(y - base[1]) < 6), rnd(0.5, 0.7));
        if (!routes.length) { a.x = base[0] + 0.5 + rnd(-1, 1); a.y = base[1] + 1.5; }
        Object.assign(a, { type: k, camp: j.camp, peau: pick(D.PEAUX), orbite: rnd(0, 6), drapeau: Math.random() < (T.drapeau || 0), couleurDrapeau: '#d62828', pancarte: Math.random() < (T.pancarte || 0) ? pick(D.PANCARTES_GAUCHE) : null });
        l.push(a);
      }
      l.length = n;
    }
    // menace : manif en route ou attaque qui arrive
    const attaque = etat.convois.find(c => c.vers === j.id && !c.retour && !c.renfort);
    if (j.manifAnnoncee && (!manif || manif.phase === 'fuite')) creerManif(etat, j, g, mairie, t);
    const menace = (manif && manif.phase !== 'fuite') ? manif.entree : attaque ? entreeVers(g, etat, etat.joueurs[attaque.de], j) : null;
    const toutes = Object.values(forces).flat().filter(f => f.type !== 'rafale');
    if (menace) {
      const cx = mairie[0] + 0.5, cy = mairie[1] + 0.5;
      const dx = menace[0] - cx, dy = menace[1] - cy, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      toutes.forEach((f, i) => {
        const rang = Math.floor(i / 10), pos = (i % 10) - 4.5;
        f.but = [clamp(cx + ux * (1.6 - rang * 0.3) - uy * pos * 0.28, 0, g.taille), clamp(cy + uy * (1.6 - rang * 0.3) + ux * pos * 0.28, 0, g.taille)];
      });
    } else toutes.forEach(f => { if (f.but) { f.but = null; const [x, y] = [Math.floor(f.x), Math.floor(f.y)]; f.cx = f.tx = clamp(x, 0, g.taille - 1); f.cy = f.ty = clamp(y, 0, g.taille - 1); if (!routes.some(([a, b]) => a === f.cx && b === f.cy) && routes.length) { const r = pick(routes); f.tx = r[0]; f.ty = r[1]; } } });
    return mairie;
  }
  function entreeVers(g, etat, autre, j) {
    const [ax, ay] = window.Moteur.proj(autre.ville.lon, autre.ville.lat), [bx, by] = window.Moteur.proj(j.ville.lon, j.ville.lat);
    // direction sur la carte de la région → bord de la grille (vue isométrique tournée de 45°)
    const dx = ax - bx, dy = ay - by, gx = dx / 2 + dy, gy = dy - dx / 2, d = Math.hypot(gx, gy) || 1;
    const c = g.taille / 2, R = g.taille / 2 + 3;
    return [c + gx / d * R, c + gy / d * R];
  }
  function creerManif(etat, j, g, mairie, t) {
    const bords = routesDe(g).filter(([x, y]) => x === 0 || y === 0 || x === g.taille - 1 || y === g.taille - 1);
    let entree;
    if (bords.length) { const [x, y] = pick(bords); entree = [x + 0.5 + (x === 0 ? -4 : x === g.taille - 1 ? 4 : 0), y + 0.5 + (y === 0 ? -4 : y === g.taille - 1 ? 4 : 0)]; }
    else { const a = rnd(0, 6.28); entree = [g.taille / 2 + Math.cos(a) * (g.taille / 2 + 4), g.taille / 2 + Math.sin(a) * (g.taille / 2 + 4)]; }
    const reacs = j.camp === 'gauche';
    const n = clamp(Math.round(window.Moteur.forceManif(etat, j) / 4), 10, 70);
    const membres = [];
    for (let i = 0; i < n; i++) {
      const b = { rang: Math.floor(i / 5), col: (i % 5) - 2 + rnd(-0.2, 0.2), phase: rnd(0, 6), peau: pick(D.PEAUX) };
      if (reacs) {
        if (Math.random() < 0.35) b.tenue = D.TENUES.crs;
        else Object.assign(b, { habit: pick(['#1e3a8a', '#374151', '#0f172a', '#4b5563']), jambes: pick(['#1f2937', '#111827']), pancarte: Math.random() < 0.3 ? pick(D.PANCARTES_DROITE) : null, drapeau: Math.random() < 0.15, couleurDrapeau: '#1d4ed8' });
      } else {
        const noir = Math.random() < 0.15;
        Object.assign(b, { habit: noir ? '#111' : pick(D.MANIF), jambes: noir ? '#111' : '#334155', casque: noir ? '#111' : null, pancarte: !noir && Math.random() < 0.3 ? pick(D.PANCARTES) : null, drapeau: !noir && Math.random() < 0.12 });
      }
      membres.push(b);
    }
    manif = { entree, cible: [mairie[0] + 0.5, mairie[1] + 0.5], t0: t, tArr: Math.max(j.prochaineManif, t + 3), membres, phase: 'marche', tPhase: 0 };
  }

  function lireJournal(etat, j, g) {
    const maxId = etat.journal.reduce((m, l) => Math.max(m, l.id || 0), 0);
    if (dernierId === null) { dernierId = maxId; return; }
    const nom = j.ville.nom;
    const batiments = Object.keys(g.cases).filter(k => g.cases[k] !== 'route').map(k => k.split(',').map(Number));
    for (const l of etat.journal) {
      if (l.id <= dernierId || l.pour) continue;
      if (l.txt.startsWith('✅ ' + nom + ' a tenu') && manif) { manif.phase = 'fuite'; manif.tPhase = 0; manif.membres.forEach(b => b.fuite = rnd(-0.8, 0.8)); boum(manif.cible, 5); }
      if (l.txt.startsWith('🔥 ' + nom + ' s’est') && manif) {
        manif.phase = 'casse'; manif.tPhase = 0;
        manif.membres.forEach(b => { b.vx = rnd(-2.5, 2.5); b.vy = rnd(-2.5, 2.5); });
        for (let i = 0; i < 5; i++) { const b = pick(batiments); if (b) effets.push({ type: 'feu', x: b[0] + 0.5, y: b[1] + 0.5, t: 0, dur: rnd(6, 10) }); }
      }
      if ((l.txt.startsWith('🏴') && l.txt.includes(' a pris ' + nom + ' ')) || l.txt.startsWith('🛡️ ' + nom + ' a repoussé')) {
        const m = batiments.find(b => g.cases[b[0] + ',' + b[1]] === 'mairie') || [g.taille / 2, g.taille / 2];
        boum([m[0] + 0.5, m[1] + 1.5], 10);
        if (l.txt.startsWith('🏴')) for (let i = 0; i < 4; i++) { const b = pick(batiments); if (b) effets.push({ type: 'feu', x: b[0] + 0.5, y: b[1] + 0.5, t: 0, dur: 6 }); }
      }
    }
    dernierId = maxId;
  }
  function boum(p, n) { for (let i = 0; i < n; i++) effets.push({ type: 'boum', x: p[0] + rnd(-1, 1), y: p[1] + rnd(-1, 1), t: -i * 0.15, dur: 0.9 }); }

  // ---------- Image ----------
  function frame(etat, t, idVu, outil, monId) {
    const now = performance.now(), dt = Math.min((now - dernierT) / 1000, 0.1); dernierT = now;
    if (!canvas || !etat || !etat.joueurs[idVu]) return;
    const j = etat.joueurs[idVu], g = window.Moteur.grilleDe(j);
    if (vu !== idVu || tailleVue !== g.taille) {
      if (vu !== idVu) { agents = []; voitures = []; forces = {}; manif = null; effets.length = 0; dernierId = null; }
      vu = idVu; tailleVue = g.taille; recentrer(g);
      agents.forEach(a => { a.x += 1; a.y += 1; a.cx++; a.cy++; a.tx++; a.ty++; a.px++; a.py++; });
    }
    const mairie = synchroniser(etat, j, g, t);
    lireJournal(etat, j, g);

    const W = canvas.clientWidth, H = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2) / 2; // gros pixels : style rétro
    const cw = Math.max(1, Math.round(W * dpr)), ch = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#7c9a45'; ctx.fillRect(0, 0, cw, ch);
    const z = cam.z * dpr;
    ctx.setTransform(z, 0, 0, z, Math.round(cw / 2 - cam.x * z), Math.round(ch / 2 - cam.y * z));

    sol(g, j, t);

    // tout ce qui a de la hauteur est trié par profondeur
    const liste = [];
    for (const k in g.cases) {
      const type = g.cases[k]; if (type === 'route' || type[0] === '@') continue;
      const [x, y] = k.split(',').map(Number), n = (window.Moteur.EMPRISE[type] || 1);
      liste.push([x + y + 2 * n - 1, () => batiment(type, x, y, j, t)]);
    }
    // arbres décoratifs sur l'herbe libre (et dans la campagne)
    for (let x = -3; x < g.taille + 3; x++) for (let y = -3; y < g.taille + 3; y++) {
      const dedans = x >= 0 && y >= 0 && x < g.taille && y < g.taille;
      if (dedans && g.cases[x + ',' + y]) continue;
      const h = hash(x + 50, y + 50);
      if (h < (dedans ? 0.12 : 0.22)) liste.push([x + y + 1, () => arbre(x + 0.3 + h * 2, y + 0.5, t, dedans ? 0.9 : 1.1)]);
    }
    const ajouter = (a, f) => liste.push([a.x + a.y, f]);
    for (const a of voitures) { avancer(a, g, dt); ajouter(a, () => voiture(a)); }
    for (const a of agents) {
      avancer(a, g, dt);
      const [x, y] = iso(a.x, a.y);
      ajouter(a, () => personne(a, x, y));
    }
    for (const k in forces) for (const f of forces[k]) {
      if (k === 'rafale') {
        f.orbite += dt * (f.camp === 'gauche' ? 0.3 : 0.9);
        const [x, y] = iso(mairie[0] + 0.5 + Math.cos(f.orbite) * 4, mairie[1] + 0.5 + Math.sin(f.orbite) * 4);
        liste.push([9999, () => { ctx.save(); ctx.translate(x, y - 40); ctx.scale(0.8, 0.8); if (f.camp === 'gauche') D.ballon(0, 0, f.orbite); else D.avion(0, 0, f.orbite + Math.PI / 2 + 0.5); ctx.restore(); }]);
        continue;
      }
      avancer(f, g, dt);
      const [x, y] = iso(f.x, f.y);
      ajouter(f, () => personne(f, x, y));
    }
    dessinerManif(liste, dt, t);
    dessinerColonnes(etat, j, g, mairie, liste, t);

    liste.sort((a, b) => a[0] - b[0]);
    D.avecCtx(ctx, () => { for (const [, f] of liste) f(); });

    dessinerEffets(dt);

    // case survolée en mode construction
    if (outil && survol && idVu === monId) {
      const [x, y] = survol;
      const M = window.Moteur, dans = (p, q) => p >= 0 && q >= 0 && p < g.taille && q < g.taille;
      const emprise = outil === 'route' || outil === 'detruire' ? [[x, y]] : M.casesDe(outil, x, y);
      const ok = outil === 'detruire' ? dans(x, y) && g.cases[x + ',' + y] && g.cases[x + ',' + y] !== 'mairie'
        : emprise.every(([p, q]) => dans(p, q) && !g.cases[p + ',' + q]) && (outil === 'route' || emprise.some(([p, q]) => M.auBordDuneRoute(g, p, q)));
      ctx.globalAlpha = 0.45; emprise.forEach(([p, q]) => losange(p, q, ok ? (outil === 'detruire' ? '#ff9f1c' : '#2dff6b') : '#ff2d2d')); ctx.globalAlpha = 1;
    }
  }

  function dessinerManif(liste, dt, t) {
    if (!manif) return;
    const m = manif; m.tPhase += dt;
    const dx = m.cible[0] - m.entree[0], dy = m.cible[1] - m.entree[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
    if (m.phase === 'marche') {
      const k = clamp((t - m.t0) / (m.tArr - m.t0), 0, 1);
      const tete = (L - 1.6) * k;
      if (k >= 1) { m.phase = 'bagarre'; m.tPhase = 0; }
      for (const b of m.membres) {
        const s = tete - b.rang * 0.32;
        b.x = m.entree[0] + ux * s - uy * b.col * 0.25; b.y = m.entree[1] + uy * s + ux * b.col * 0.25;
        b.bouge = k < 1; b.phase += dt * 9; b.dir = ux - uy;
      }
    } else if (m.phase === 'bagarre') {
      for (const b of m.membres) { b.bouge = true; b.phase += dt * 14; b.x += rnd(-0.02, 0.02); b.y += rnd(-0.02, 0.02); }
      if (Math.random() < dt * 3) boum([m.cible[0] - ux * 1.5, m.cible[1] - uy * 1.5], 1);
      if (m.tPhase > 12) { m.phase = 'fuite'; m.tPhase = 0; m.membres.forEach(b => b.fuite = rnd(-0.8, 0.8)); }
    } else if (m.phase === 'casse') {
      for (const b of m.membres) { b.x += b.vx * dt * 0.5; b.y += b.vy * dt * 0.5; if (Math.random() < dt) { b.vx = rnd(-2.5, 2.5); b.vy = rnd(-2.5, 2.5); } b.bouge = true; b.phase += dt * 12; }
      if (m.tPhase > 7) { m.phase = 'fuite'; m.tPhase = 0; m.membres.forEach(b => b.fuite = rnd(-1, 1)); }
    } else {
      for (const b of m.membres) { const a = Math.atan2(-uy, -ux) + b.fuite; b.x += Math.cos(a) * 2.5 * dt; b.y += Math.sin(a) * 2.5 * dt; b.bouge = true; b.phase += dt * 16; b.dir = -ux + uy; }
      if (m.tPhase > 5) { manif = null; return; }
    }
    const alpha = m.phase === 'fuite' ? clamp(1 - m.tPhase / 5, 0, 1) : 1;
    for (const b of m.membres) {
      const [x, y] = iso(b.x, b.y);
      liste.push([b.x + b.y, () => { ctx.globalAlpha = alpha; personne(b, x, y, b.tenue); ctx.globalAlpha = 1; }]);
    }
  }

  // Colonnes de troupes : celles qui partent de ma ville et celles qui arrivent pour l'attaquer
  function dessinerColonnes(etat, j, g, mairie, liste, t) {
    // la destination d'une colonne : la ville d'un maire, ou une commune du front
    const cibleDe = c => c.commune ? { ville: window.Moteur.communeDe(etat, c.commune) || j.ville } : etat.joueurs[c.vers];
    for (const c of etat.convois) {
      const k = clamp((t - c.depart) / (c.arrivee - c.depart), 0, 1);
      let depart, arrivee, k2, att = etat.joueurs[c.de];
      if (!att) continue;
      if (c.vers === j.id && !c.retour && k > 0.55) { // l'ennemi arrive
        depart = entreeVers(g, etat, att, j); arrivee = [mairie[0] + 0.5, mairie[1] + 0.5]; k2 = (k - 0.55) / 0.45;
      } else if (c.de === j.id && !c.retour && k < 0.45) { // mes troupes partent
        arrivee = entreeVers(g, etat, cibleDe(c), j); depart = [mairie[0] + 0.5, mairie[1] + 0.5]; k2 = k / 0.45;
      } else if (c.de === j.id && c.retour && k > 0.55) { // retour à la maison
        depart = entreeVers(g, etat, cibleDe(c), j); arrivee = [mairie[0] + 0.5, mairie[1] + 0.5]; k2 = (k - 0.55) / 0.45;
      } else continue;
      const types = [];
      for (const u of Object.keys(c.unites)) for (let i = 0; i < Math.min(c.unites[u] || 0, 10); i++) types.push(u);
      const dx = arrivee[0] - depart[0], dy = arrivee[1] - depart[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
      types.slice(0, 30).forEach((u, i) => {
        const rang = Math.floor(i / 2), cote = i % 2 ? 1 : -1;
        const s = clamp(k2 * (L - 1.4) - rang * 0.35, 0, L);
        const x = depart[0] + ux * s - uy * cote * 0.15, y = depart[1] + uy * s + ux * cote * 0.15;
        const p = { type: u, camp: att.camp, bouge: true, phase: t * 12 + i, peau: D.PEAUX[i % D.PEAUX.length], dir: ux - uy };
        if (i === 0) { p.drapeau = true; p.couleurDrapeau = att.couleur; }
        if (c.retour && c.butin && i % 3 === 1) p.pancarte = '💰';
        const [sx, sy] = iso(x, y);
        if (u === 'rafale') liste.push([9999, () => { ctx.save(); ctx.translate(sx, sy - 40); ctx.scale(0.8, 0.8); if (att.camp === 'gauche') D.ballon(0, 0, t); else D.avion(0, 0, Math.atan2(uy, ux) + 0.5); ctx.restore(); }]);
        else liste.push([x + y, () => personne(p, sx, sy)]);
      });
    }
  }

  function dessinerEffets(dt) {
    for (let i = effets.length - 1; i >= 0; i--) {
      const e = effets[i]; e.t += dt;
      if (e.t > e.dur) { effets.splice(i, 1); continue; }
      if (e.t < 0) continue;
      const [x, y] = iso(e.x, e.y), k = e.t / e.dur;
      if (e.type === 'feu') {
        const a = k > 0.8 ? (1 - k) * 5 : 1;
        ctx.globalAlpha = a;
        for (let f = 0; f < 5; f++) {
          const fx = x + (f - 2) * 3 + Math.sin(e.t * 9 + f) * 1, h = 6 + Math.abs(Math.sin(e.t * 7 + f * 2)) * 8;
          ctx.fillStyle = '#ff6b00'; ctx.fillRect(Math.round(fx) - 1, Math.round(y - 10 - h), 3, h);
          ctx.fillStyle = '#ffd60a'; ctx.fillRect(Math.round(fx), Math.round(y - 10 - h * 0.6), 1, h * 0.6);
        }
        ctx.fillStyle = '#4448'; ctx.beginPath(); ctx.arc(x + Math.sin(e.t) * 4, y - 26 - (e.t * 6) % 14, 4 + (e.t * 3) % 4, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y - 6, 3 + k * 8, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffb703'; ctx.beginPath(); ctx.arc(x, y - 6, 2 + k * 5, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  // position à l'écran (pixels CSS, relatifs au canevas) du centre d'une case — utile pour les tests
  function ecranDe(gx, gy) { const [x, y] = iso(gx + 0.5, gy + 0.5); return [(x - cam.x) * cam.z + canvas.clientWidth / 2, (y - cam.y) * cam.z + canvas.clientHeight / 2]; }
  window.Ville = { init, frame, zoomer, ecranDe, recentrer: () => { tailleVue = 0; } };
})();
