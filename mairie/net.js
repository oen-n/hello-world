// Réseau : l'hôte de la partie fait office de serveur, les copains s'y connectent
// en pair-à-pair (PeerJS / WebRTC). Avec « ?local » dans l'adresse, tout passe par
// BroadcastChannel (plusieurs onglets du même navigateur), pratique pour tester.
(function () {
  'use strict';
  const LOCAL = new URLSearchParams(location.search).has('local');
  const prefixe = 'monsieur-le-maire-v1-';

  function peerOpts() { return { debug: 0 }; }

  function heberger(code, { onMessage, onDeconnexion, onPret, onErreur }) {
    if (LOCAL) {
      const bc = new BroadcastChannel(prefixe + code);
      bc.onmessage = e => { const m = e.data; if (m.vers === 'hote') onMessage(m.de, m.msg); };
      setTimeout(onPret, 0);
      return {
        envoyer(peer, msg) { bc.postMessage({ vers: peer, msg }); },
        diffuser(msg) { bc.postMessage({ vers: '*', msg }); },
        fermer() { bc.close(); },
      };
    }
    const conns = new Map();
    let peer, essais = 0, ferme = false;
    function demarrer() {
      peer = new Peer(prefixe + code, peerOpts());
      peer.on('open', () => onPret());
      peer.on('connection', c => {
        c.on('open', () => conns.set(c.peer, c));
        c.on('data', d => onMessage(c.peer, d));
        c.on('close', () => { conns.delete(c.peer); onDeconnexion && onDeconnexion(c.peer); });
        c.on('error', () => {});
      });
      peer.on('disconnected', () => { if (!ferme) setTimeout(() => { try { peer.reconnect(); } catch (e) {} }, 2000); });
      peer.on('error', err => {
        // Après un rechargement, l'ancien identifiant met quelques secondes à se libérer.
        if (err.type === 'unavailable-id' && essais++ < 8) { peer.destroy(); setTimeout(demarrer, 3000); return; }
        if (['network', 'server-error', 'socket-error', 'socket-closed', 'unavailable-id', 'browser-incompatible'].includes(err.type)) onErreur && onErreur(err);
      });
    }
    demarrer();
    return {
      envoyer(p, msg) { const c = conns.get(p); if (c && c.open) c.send(msg); },
      diffuser(msg) { for (const c of conns.values()) if (c.open) c.send(msg); },
      fermer() { ferme = true; peer.destroy(); },
    };
  }

  function rejoindre(code, { onMessage, onOuvert, onFerme, onErreur }) {
    if (LOCAL) {
      const moi = 'onglet-' + Math.random().toString(36).slice(2, 9);
      const bc = new BroadcastChannel(prefixe + code);
      bc.onmessage = e => { const m = e.data; if (m.vers === moi || m.vers === '*') onMessage(m.msg); };
      setTimeout(onOuvert, 0);
      return { envoyer(msg) { bc.postMessage({ vers: 'hote', de: moi, msg }); }, fermer() { bc.close(); } };
    }
    let peer, conn, ferme = false, ouvert = false;
    function connecter() {
      conn = peer.connect(prefixe + code, { reliable: true });
      conn.on('open', () => { ouvert = true; onOuvert(); });
      conn.on('data', d => onMessage(d));
      conn.on('close', () => { if (!ferme) { ouvert = false; onFerme && onFerme(); setTimeout(connecter, 3000); } });
    }
    peer = new Peer(peerOpts());
    peer.on('open', connecter);
    peer.on('error', err => {
      if (err.type === 'peer-unavailable') { onErreur && onErreur(err, ouvert); if (!ferme) setTimeout(connecter, 4000); return; }
      onErreur && onErreur(err, ouvert);
    });
    return { envoyer(msg) { if (conn && conn.open) conn.send(msg); }, fermer() { ferme = true; peer.destroy(); } };
  }

  window.Reseau = { heberger, rejoindre, LOCAL };
})();
