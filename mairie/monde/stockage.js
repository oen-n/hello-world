// Stockage partagé du Monde : Firebase (en ligne, pour tout le monde) ou démo locale (cet appareil).
// Même petite interface dans les deux cas : demarrer, ecouter, ecouterDerniers, ecrire, maj, ajouter, suppr.
(function () {
  'use strict';
  const params = new URLSearchParams(location.search);

  // ---------- Démo locale : localStorage + BroadcastChannel entre onglets ----------
  function demo(racine) {
    const cle = 'mlm-monde-' + racine;
    const canal = 'BroadcastChannel' in window ? new BroadcastChannel(cle) : null;
    let arbre = lire();
    const ecouteurs = new Set();
    function lire() { try { return JSON.parse(localStorage.getItem(cle)) || {}; } catch (e) { return {}; } }
    const morceaux = c => String(c).split('/').filter(Boolean);
    function valeur(c) { let n = arbre; for (const m of morceaux(c)) { if (n == null || typeof n !== 'object') return null; n = n[m]; } return n === undefined ? null : n; }
    function poser(c, v) {
      const ms = morceaux(c); let n = arbre;
      for (const m of ms.slice(0, -1)) { if (!n[m] || typeof n[m] !== 'object') n[m] = {}; n = n[m]; }
      if (v === null || v === undefined) delete n[ms[ms.length - 1]]; else n[ms[ms.length - 1]] = JSON.parse(JSON.stringify(v));
    }
    function prevenir() { for (const e of ecouteurs) e(); }
    function sauver() { localStorage.setItem(cle, JSON.stringify(arbre)); if (canal) canal.postMessage(1); setTimeout(prevenir, 0); }
    if (canal) canal.onmessage = () => { arbre = lire(); prevenir(); };
    // l'identifiant : un par onglet en mode test (?local), sinon un par appareil
    const stock = params.has('local') ? sessionStorage : localStorage;
    let uid = stock.getItem('mlm-monde-uid');
    if (!uid) { uid = 'u' + Math.random().toString(36).slice(2, 12); stock.setItem('mlm-monde-uid', uid); }
    return {
      enLigne: false,
      async demarrer() { return uid; },
      ecouter(c, cb) { const f = () => cb(valeur(c)); ecouteurs.add(f); f(); return () => ecouteurs.delete(f); },
      ecouterDerniers(c, n, cb) {
        const f = () => { const v = valeur(c) || {}; const cles = Object.keys(v).sort().slice(-n); const o = {}; cles.forEach(k => { o[k] = v[k]; }); cb(o); };
        ecouteurs.add(f); f(); return () => ecouteurs.delete(f);
      },
      async ecrire(c, v) { poser(c, v); sauver(); },
      async maj(c, o) { for (const k in o) poser(c + '/' + k, o[k]); sauver(); },
      async ajouter(c, v) { const k = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); poser(c + '/' + k, v); sauver(); return k; },
      async suppr(c) { poser(c, null); sauver(); },
    };
  }

  // ---------- Firebase Realtime Database ----------
  function firebase(racine, config) {
    const F = window.FirebaseMonde;
    const app = F.initializeApp(config);
    const auth = F.getAuth(app), db = F.getDatabase(app);
    const r = c => F.ref(db, racine + '/' + c);
    return {
      enLigne: true,
      demarrer() {
        return new Promise((ok, ko) => {
          const stop = F.onAuthStateChanged(auth, u => { if (u) { stop(); ok(u.uid); } });
          F.signInAnonymously(auth).catch(ko);
        });
      },
      ecouter(c, cb) { return F.onValue(r(c), s => cb(s.val()), e => console.warn('lecture refusée', c, e)); },
      ecouterDerniers(c, n, cb) { return F.onValue(F.query(r(c), F.limitToLast(n)), s => cb(s.val() || {}), e => console.warn('lecture refusée', c, e)); },
      ecrire(c, v) { return F.set(r(c), v); },
      maj(c, o) { return F.update(r(c), o); },
      async ajouter(c, v) { const p = F.push(r(c)); await F.set(p, v); return p.key; },
      suppr(c) { return F.remove(r(c)); },
    };
  }

  window.Stockage = {
    ouvrir(racine) {
      const C = window.MONDE_CONFIG || {};
      if (C.firebase && window.FirebaseMonde && !params.has('local')) return firebase(racine, C.firebase);
      return demo(racine);
    },
  };
})();
