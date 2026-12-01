// « Le Monde » : une seule grande partie permanente, partagée par tous les joueurs.
// Chacun s'installe dans une grande ville de France, choisit son camp, vote pour son maire et son président,
// ouvre une boutique ou habite juste là. Tout repart à zéro à chaque présidentielle (une « saison »).
(function () {
  'use strict';
  const M = window.Moteur;
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(n).toLocaleString('fr-FR');
  const C = window.MONDE_CONFIG || {};
  const CAMPS = { gauche: { nom: 'Gauche', emoji: '🌹', coul: '#e11d48' }, droite: { nom: 'Droite', emoji: '🔵', coul: '#1d4ed8' } };
  const autreCamp = c => c === 'gauche' ? 'droite' : 'gauche';
  const slug = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const texte = (t, n) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, n);

  const VILLES = M.VILLES.map(v => ({ ...v, cle: slug(v.nom) }));
  const VILLE = Object.fromEntries(VILLES.map(v => [v.cle, v]));
  const COMMERCES = {
    boulangerie: ['🥖', 'Boulangerie'], kebab: ['🥙', 'Kebab'], bar: ['🍺', 'Bar'], cafe: ['☕', 'Café'], coiffeur: ['💇', 'Coiffeur'],
    librairie: ['📚', 'Librairie'], garage: ['🔧', 'Garage'], fleuriste: ['💐', 'Fleuriste'], foodtruck: ['🚚', 'Food-truck'], sport: ['🏋️', 'Salle de sport'],
    pizzeria: ['🍕', 'Pizzeria'], jeux: ['🎮', 'Boutique de jeux vidéo'], friperie: ['👕', 'Friperie'], asso: ['🤝', 'Association'], autre: ['🏪', 'Autre'],
  };
  const BOUTIQUE = [
    { k: 'badge', emoji: '⭐', nom: 'Badge soutien', prix: '2 €', desc: 'Une étoile à côté de ton pseudo, partout dans le Monde.' },
    { k: 'dore', emoji: '👑', nom: 'Pseudo doré', prix: '5 €', desc: 'Ton pseudo s’affiche en or : tout le monde voit que t’es un pilier du camp.' },
    { k: 'statue', emoji: '🗽', nom: 'Statue dans ta ville', prix: '10 €', desc: 'Ta statue sur la carte de France, dans ta ville, pour toute la saison.' },
    { k: 'don', emoji: '💝', nom: 'Don libre', prix: 'au choix', desc: 'Pour soutenir le jeu (serveur, nouvelles idées). Ajoute ⭐ à ton camp dans la jauge.' },
  ];

  // ---------- Saison ----------
  const saison = M.saisonActuelle();
  const racine = 'saisons/' + slug(saison.nom);
  const S = window.Stockage.ouvrir(racine);
  $('#m-saison').innerHTML = `🗳️ <b>${esc(saison.nom)}</b> : le Monde repart à zéro au second tour (${esc(saison.date)}). <b>Encore ${Math.ceil((saison.fin - Date.now()) / 864e5)} jours.</b>`;
  $('#m-demo').hidden = S.enLigne;

  // ---------- Données partagées ----------
  const D = { joueurs: {}, votes: {}, candidats: {}, commerces: {}, villes: {}, annonces: {}, soutiens: {} };
  let chatVille = {}, chatCamp = {}, offChatV = null, offChatC = null;
  let moi = null, monId = null;
  let vueVille = null;          // ville affichée dans l'onglet Ville
  let onglet = 'ville';
  let calc = null;

  // ---------- Calculs : qui est maire, président, scores ----------
  function election(votes, cands, eligible) {
    const ids = Object.keys(cands || {}).filter(eligible);
    if (!ids.length) return { elu: null, compte: {} };
    const compte = Object.fromEntries(ids.map(i => [i, 0]));
    for (const [votant, choix] of Object.entries(votes || {})) if (eligible(votant) && choix in compte) compte[choix]++;
    ids.sort((a, b) => compte[b] - compte[a] || (cands[a].depuis || 0) - (cands[b].depuis || 0));
    return { elu: ids[0], compte, ordre: ids };
  }
  function calculer() {
    const J = D.joueurs || {};
    const villes = {};
    for (const v of VILLES) villes[v.cle] = { ...v, habitants: [], n: { gauche: 0, droite: 0 }, maire: null, election: null, commerces: [] };
    for (const [id, j] of Object.entries(J)) { const v = villes[j.ville]; if (!v || !CAMPS[j.camp]) continue; v.habitants.push(id); v.n[j.camp]++; }
    const res = { villes, presidents: {}, electionsP: {}, score: {}, membres: { gauche: 0, droite: 0 }, soutiens: { gauche: 0, droite: 0 } };
    for (const [id, j] of Object.entries(J)) if (CAMPS[j.camp]) res.membres[j.camp]++;
    for (const v of Object.values(villes)) {
      const e = election((D.votes.mairie || {})[v.cle], (D.candidats.mairie || {})[v.cle], id => J[id] && J[id].ville === v.cle);
      v.election = e; v.maire = e.elu;
      v.camp = v.maire ? J[v.maire].camp : v.n.gauche > v.n.droite ? 'gauche' : v.n.droite > v.n.gauche ? 'droite' : null;
      for (const [id, c] of Object.entries((D.commerces || {})[v.cle] || {})) if (J[id] && J[id].ville === v.cle && COMMERCES[c.type]) v.commerces.push({ id, ...c });
    }
    for (const camp of ['gauche', 'droite']) {
      const e = election((D.votes.presidence || {})[camp], (D.candidats.presidence || {})[camp], id => J[id] && J[id].camp === camp);
      res.electionsP[camp] = e; res.presidents[camp] = e.elu;
    }
    for (const [id, s] of Object.entries(D.soutiens || {})) if (J[id] && CAMPS[J[id].camp] && (s.badge || s.dore || s.statue || s.don)) res.soutiens[J[id].camp]++;
    for (const camp of ['gauche', 'droite']) {
      const gouv = Object.values(villes).filter(v => v.maire && J[v.maire].camp === camp);
      const boutiques = Object.values(villes).reduce((n, v) => n + v.commerces.filter(c => c.statut === 'ouvert' && J[c.id].camp === camp).length, 0);
      res.score[camp] = { membres: res.membres[camp], villes: gouv.length, boutiques, total: res.membres[camp] + 10 * gouv.length + 2 * boutiques };
    }
    return res;
  }
  const roleDe = id => {
    if (!calc || !D.joueurs[id]) return [];
    const j = D.joueurs[id], r = [];
    if (calc.presidents[j.camp] === id) r.push(`🎖️ Président${j.camp === 'gauche' ? '·e' : ''} de la ${CAMPS[j.camp].nom.toLowerCase()}`);
    const v = calc.villes[j.ville];
    if (v && v.maire === id) r.push(`🏛️ Maire de ${v.nom}`);
    const c = v && v.commerces.find(x => x.id === id && x.statut === 'ouvert');
    if (c) r.push(`${COMMERCES[c.type][0]} ${esc(c.nom || COMMERCES[c.type][1])}`);
    if (!r.length) r.push(`🏠 Habitant${''} de ${v ? v.nom : '?'}`);
    return r;
  };
  const soutienDe = id => (D.soutiens || {})[id] || {};
  function nomJoueur(id, avecCamp) {
    const j = D.joueurs[id]; if (!j) return '?';
    const s = soutienDe(id);
    return `<span class="pseudo${s.dore ? ' dore' : ''}">${avecCamp ? CAMPS[j.camp].emoji + ' ' : ''}${esc(j.pseudo)}${s.badge || s.don ? ' ⭐' : ''}</span>`;
  }

  // ---------- Démarrage ----------
  S.demarrer().then(uid => {
    monId = uid;
    for (const k of Object.keys(D)) S.ecouter(k, v => { D[k] = v || {}; majTout(); });
    setInterval(() => { if (moi) S.maj('joueurs/' + monId, { vu: Date.now() }); }, 60000);
    majTout();
  }).catch(e => { $('#m-msg').textContent = 'Connexion au serveur impossible : ' + (e.message || e); });

  calc = calculer();

  // ---------- Accueil ----------
  const choix = { camp: null, ville: null };
  $('#m-pseudo').value = localStorage.getItem('mlm-nom') || '';
  document.querySelectorAll('#m-accueil .camps button').forEach(b => b.onclick = () => { choix.camp = b.dataset.camp; majAccueil(); });
  $('#m-ville').onchange = () => { choix.ville = $('#m-ville').value || null; majAccueil(); };
  $('#m-mini').addEventListener('click', e => { const g = e.target.closest('[data-ville]'); if (g) { choix.ville = g.dataset.ville; majAccueil(); } });
  function majAccueil() {
    document.querySelectorAll('#m-accueil .camps button').forEach(b => b.classList.toggle('actif', b.dataset.camp === choix.camp));
    if (!calc) return;
    $('#m-nb-gauche').textContent = `${calc.membres.gauche} joueur(s) · ${calc.score.gauche.villes} ville(s) gouvernée(s)`;
    $('#m-nb-droite').textContent = `${calc.membres.droite} joueur(s) · ${calc.score.droite.villes} ville(s) gouvernée(s)`;
    const sel = $('#m-ville');
    const opts = '<option value="">— Choisis ta ville —</option>' + [...VILLES].sort((a, b) => a.nom.localeCompare(b.nom)).map(v => { const c = calc.villes[v.cle]; return `<option value="${v.cle}">${esc(v.nom)} (${c.habitants.length} hab.${c.maire ? ' · maire ' + esc(D.joueurs[c.maire].pseudo) : ''})</option>`; }).join('');
    if (sel.dataset.h !== opts) { sel.innerHTML = opts; sel.dataset.h = opts; }
    sel.value = choix.ville || '';
    dessinerCarte($('#m-mini'), { choisie: choix.ville, mini: true });
  }
  $('#m-entrer').onclick = async () => {
    const pseudo = texte($('#m-pseudo').value, 20).replace(/[<>]/g, '');
    const msg = t => { $('#m-msg').textContent = t; };
    if (!monId) return msg('Connexion en cours… réessaie dans une seconde.');
    if (!pseudo) return msg('Choisis un pseudo.');
    if (!choix.camp) return msg('Choisis ton camp : gauche ou droite.');
    if (!choix.ville) return msg('Choisis ta ville sur la carte ou dans la liste.');
    localStorage.setItem('mlm-nom', pseudo);
    await S.ecrire('joueurs/' + monId, { pseudo, camp: choix.camp, ville: choix.ville, depuis: Date.now(), vu: Date.now() });
    await S.ajouter('chat/ville/' + choix.ville, { de: monId, pseudo, camp: choix.camp, txt: `🏠 ${pseudo} s’installe en ville !`, t: Date.now(), info: true });
  };

  // ---------- Affichage général ----------
  let dernierEtat = '';
  function majTout() {
    calc = calculer();
    moi = monId ? D.joueurs[monId] || null : null;
    $('#m-accueil').hidden = !!moi; $('#jeu').hidden = !moi;
    if (!moi) { majAccueil(); return; }
    if (!vueVille || !VILLE[vueVille]) vueVille = moi.ville;
    // abonnements aux chats de ma ville / mon camp
    const etat = vueVille + '|' + moi.camp;
    if (etat !== dernierEtat) {
      dernierEtat = etat;
      if (offChatV) offChatV(); if (offChatC) offChatC();
      offChatV = S.ecouterDerniers('chat/ville/' + vueVille, 40, v => { chatVille = v || {}; if (onglet === 'ville') rendreVille(); });
      offChatC = S.ecouterDerniers('chat/camp/' + moi.camp, 40, v => { chatCamp = v || {}; if (onglet === 'parti') rendreParti(); });
    }
    $('#m-h-pseudo').innerHTML = nomJoueur(monId, true);
    $('#m-h-role').innerHTML = ' ' + roleDe(monId).join(' · ');
    $('#m-h-nb').textContent = Object.keys(D.joueurs).length;
    $('#m-tab-admin').hidden = !(C.admins || []).includes(monId);
    rendreJauge(); rendreAnnonce();
    dessinerCarte($('#m-carte'), { choisie: vueVille });
    rendreOnglet();
  }
  const majTemps = () => { const ms = Math.max(0, saison.fin - Date.now()); $('#m-h-temps').textContent = ms > 864e5 ? `J-${Math.floor(ms / 864e5)} 🗳️` : `${Math.floor(ms / 36e5)}h${String(Math.floor(ms / 6e4) % 60).padStart(2, '0')} 🗳️`; };
  majTemps(); setInterval(majTemps, 1000);

  function rendreJauge() {
    const g = calc.score.gauche, d = calc.score.droite, tot = Math.max(1, g.total + d.total), pg = Math.round(100 * g.total / tot);
    $('#m-jauge').innerHTML = `<div class="fg" style="width:${Math.max(pg, 12)}%"><b>🌹 ${fmt(g.total)}</b><small>${g.villes} villes · ${g.membres} joueurs${calc.soutiens.gauche ? ` · ⭐${calc.soutiens.gauche}` : ''}</small></div><div class="fd" style="width:${Math.max(100 - pg, 12)}%"><small>${calc.soutiens.droite ? `⭐${calc.soutiens.droite} · ` : ''}${d.membres} joueurs · ${d.villes} villes</small><b>${fmt(d.total)} 🔵</b></div>`;
  }
  function rendreAnnonce() {
    const a = (D.annonces || {})[moi.camp], el = $('#m-annonce');
    const valide = a && a.par === calc.presidents[moi.camp] && a.txt;
    el.hidden = !valide;
    if (valide) el.innerHTML = `🎖️ <b>${esc(D.joueurs[a.par].pseudo)}</b>, président${moi.camp === 'gauche' ? '·e' : ''} de ton camp : « ${esc(a.txt)} »${a.cible && VILLE[a.cible] ? ` <button class="mini" data-act="voir" data-ville="${a.cible}">🎯 Objectif : ${esc(VILLE[a.cible].nom)}</button>` : ''}`;
  }

  // ---------- Carte de France ----------
  const P = v => M.proj(v.lon, v.lat);
  const pts = l => l.map(([a, b]) => M.proj(a, b).map(n => n.toFixed(1)).join(',')).join(' ');
  const fond = `<rect x="-2000" y="-2000" width="5000" height="5000" fill="#a9d4ef"/>
    <polygon points="${pts(M.GEO.FRANCE)}" class="terre"/><polygon points="${pts(M.GEO.CORSE)}" class="terre"/>
    ${M.GEO.FLEUVES.map(f => `<polyline points="${pts(f)}" class="fleuve"/>`).join('')}
    ${M.GEO.REGIONS.map(([n, lo, la]) => { const [x, y] = M.proj(lo, la); return `<text x="${x}" y="${y}" class="dept">${n}</text>`; }).join('')}`;
  function dessinerCarte(svg, { choisie, mini }) {
    const cibles = {};
    for (const camp of ['gauche', 'droite']) { const a = (D.annonces || {})[camp]; if (a && a.cible && a.par === calc.presidents[camp]) cibles[a.cible] = (cibles[a.cible] || []).concat(camp); }
    let h = fond;
    const triees = Object.values(calc.villes).sort((a, b) => a.habitants.length - b.habitants.length);
    for (const v of triees) {
      const [x, y] = P(v), n = v.habitants.length, r = 7 + 4 * Math.sqrt(n);
      const coul = v.camp ? CAMPS[v.camp].coul : '#9ca3af';
      const statues = v.habitants.filter(id => soutienDe(id).statue).length;
      const moiIci = moi && moi.ville === v.cle;
      h += `<g class="m-ville${v.maire ? ' gouv' : ''}${choisie === v.cle ? ' choisie' : ''}${moiIci ? ' moi' : ''}" data-ville="${v.cle}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})">
        ${(cibles[v.cle] || []).map((c, i) => `<circle r="${r + 9 + i * 6}" class="cible-camp" stroke="${CAMPS[c].coul}"/>`).join('')}
        <circle r="${r}" fill="${coul}" fill-opacity="${v.maire ? 0.85 : n ? 0.4 : 0.25}" stroke="${v.maire ? '#fff' : coul}" stroke-width="${v.maire ? 2.5 : 1.2}"/>
        ${v.maire ? `<text y="${(r * 0.35).toFixed(1)}" class="couronne" style="font-size:${Math.max(9, r * 0.9).toFixed(1)}px">👑</text>` : n ? `<text y="4" class="nb">${n}</text>` : ''}
        ${statues ? `<text x="${(r * 0.8).toFixed(1)}" y="${(-r * 0.6).toFixed(1)}" class="statue">🗽</text>` : ''}
        ${!mini || n ? `<text y="${(-r - 4).toFixed(1)}" class="nom-v">${moiIci ? '⭐ ' : ''}${esc(v.nom)}</text>` : ''}
      </g>`;
    }
    svg.innerHTML = h;
  }
  $('#m-carte').addEventListener('click', e => { const g = e.target.closest('[data-ville]'); if (g) { vueVille = g.dataset.ville; choisirOnglet('ville'); majTout(); } });

  // ---------- Onglets ----------
  document.querySelectorAll('#jeu .onglets button').forEach(b => b.onclick = () => choisirOnglet(b.dataset.onglet));
  function choisirOnglet(o) {
    onglet = o;
    document.querySelectorAll('#jeu .onglets button').forEach(b => b.classList.toggle('actif', b.dataset.onglet === o));
    document.querySelectorAll('#jeu .onglet').forEach(d => d.hidden = d.id !== 'o-' + o);
    rendreOnglet();
  }
  function rendreOnglet() {
    const focus = document.activeElement;
    if (focus && focus.closest('#panneau') && /INPUT|SELECT|TEXTAREA/.test(focus.tagName) && focus.value) return; // ne pas effacer ce qu'on tape
    if (onglet === 'ville') rendreVille();
    else if (onglet === 'parti') rendreParti();
    else if (onglet === 'france') rendreFrance();
    else if (onglet === 'boutique') rendreBoutique();
    else if (onglet === 'admin') rendreAdmin();
  }
  const enLigne = id => D.joueurs[id] && Date.now() - (D.joueurs[id].vu || 0) < 150000;
  const pastille = id => `<i class="point${enLigne(id) ? ' on' : ''}" title="${enLigne(id) ? 'en ligne' : 'hors ligne'}"></i>`;

  function blocElection(e, cands, votes, monVote, type, cle, peutVoter, peutCandidater, jeSuis) {
    let h = '<div class="liste">';
    if (!e.ordre || !e.ordre.length) h += `<p class="petit">Personne ne s’est encore présenté. ${peutCandidater ? 'Lance-toi !' : ''}</p>`;
    for (const id of e.ordre || []) {
      const c = cands[id] || {};
      h += `<div class="ligne${id === e.elu ? ' moi' : ''}"><div class="ico">${id === e.elu ? '👑' : '🗳️'}</div><div class="txt"><b>${nomJoueur(id)}</b> ${pastille(id)} <span class="niv">${e.compte[id]} voix</span>${c.programme ? `<small>« ${esc(c.programme)} »</small>` : ''}</div>
        ${peutVoter ? `<button data-act="voter" data-type="${type}" data-cle="${cle}" data-id="${id}" ${monVote === id ? 'disabled' : ''}>${monVote === id ? '✅ Ton vote' : 'Voter'}</button>` : ''}</div>`;
    }
    h += '</div>';
    if (peutCandidater) h += jeSuis
      ? `<button class="secondaire" data-act="retirer" data-type="${type}" data-cle="${cle}">Retirer ma candidature</button>`
      : `<form class="choix" data-form="candidater" data-type="${type}" data-cle="${cle}"><input name="programme" maxlength="80" placeholder="Ton programme en une phrase (facultatif)"><button>🙋 Me présenter</button></form>`;
    return h;
  }
  function blocChat(messages, formNom, placeholder) {
    const l = Object.values(messages || {}).sort((a, b) => b.t - a.t);
    return `<form class="choix" data-form="${formNom}"><input name="txt" maxlength="200" placeholder="${placeholder}" autocomplete="off"><button>Envoyer</button></form>
      <div class="m-chat">${l.map(m => `<p class="${m.info ? 'info-chat' : ''}"><b style="color:${CAMPS[m.camp] ? CAMPS[m.camp].coul : '#333'}">${D.joueurs[m.de] ? nomJoueur(m.de) : esc(m.pseudo)}</b> ${esc(m.txt)}</p>`).join('') || '<p class="petit">Pas encore de message.</p>'}</div>`;
  }

  function rendreVille() {
    const v = calc.villes[vueVille]; if (!v) return;
    const J = D.joueurs, ici = moi.ville === v.cle, jeSuisMaire = v.maire === monId;
    const slogan = (D.villes || {})[v.cle];
    let h = `<div class="entete-ville"><span class="photo-vide" style="background:${v.camp ? CAMPS[v.camp].coul : '#ccc'}">${v.maire ? '👑' : '🏙️'}</span><div><b>${esc(v.nom)}</b>${ici ? ' <span class="camp-tag ' + moi.camp + '">⭐ Ta ville</span>' : ''}<br>
      <small>${v.habitants.length} habitant(s) · 🌹 ${v.n.gauche} · 🔵 ${v.n.droite}</small></div></div>`;
    h += v.maire ? `<p class="info">🏛️ Maire : <b>${nomJoueur(v.maire, true)}</b>${slogan && slogan.par === v.maire && slogan.slogan ? `<br><i>« ${esc(slogan.slogan)} »</i>` : ''}</p>` : `<p class="info">🏛️ Pas encore de maire : ${v.habitants.length ? 'les habitants peuvent se présenter et voter !' : 'installe-toi et deviens le premier maire !'}</p>`;
    if (!ici) h += `<button class="gros" data-act="demenager" data-ville="${v.cle}">🏠 Déménager à ${esc(v.nom)}</button>`;
    // Commerces
    const ouverts = v.commerces.filter(c => c.statut === 'ouvert');
    h += `<h3>🏪 Commerces (${ouverts.length})</h3>`;
    h += ouverts.length ? `<div class="commerces">${ouverts.map(c => `<span class="commerce">${COMMERCES[c.type][0]} <b>${esc(c.nom || COMMERCES[c.type][1])}</b><small>${nomJoueur(c.id)}</small></span>`).join('')}</div>` : '<p class="petit">Aucune boutique pour l’instant.</p>';
    if (ici) {
      const mien = v.commerces.find(c => c.id === monId);
      if (mien && mien.statut === 'ouvert') h += `<p class="petit">✅ Ta boutique est ouverte. <button class="mini secondaire" data-act="fermer">Fermer</button></p>`;
      else if (mien && mien.statut === 'demande') h += `<p class="petit">⏳ Ta demande (${COMMERCES[mien.type][0]} ${esc(mien.nom)}) attend la réponse du maire. <button class="mini secondaire" data-act="fermer">Annuler</button></p>`;
      else {
        if (mien && mien.statut === 'refuse') h += `<p class="petit">🙅 Le maire a refusé ta dernière demande. Tu peux en faire une autre.</p>`;
        h += `<form class="choix boutique-form" data-form="commerce"><select name="type">${Object.entries(COMMERCES).map(([k, [e, n]]) => `<option value="${k}">${e} ${n}</option>`).join('')}</select><input name="nom" maxlength="30" placeholder="Nom de ta boutique"><button>📝 ${v.maire && !jeSuisMaire ? 'Demander au maire' : 'Ouvrir'}</button></form>`;
      }
    }
    if (jeSuisMaire) {
      const demandes = v.commerces.filter(c => c.statut === 'demande');
      h += `<h3>🏛️ Bureau du maire</h3><form class="choix" data-form="slogan"><input name="slogan" maxlength="80" placeholder="Slogan de la ville" value="${esc(slogan && slogan.par === monId ? slogan.slogan : '')}"><button>Changer</button></form>`;
      h += demandes.length ? '<div class="liste">' + demandes.map(c => `<div class="ligne"><div class="ico">${COMMERCES[c.type][0]}</div><div class="txt"><b>${esc(c.nom || COMMERCES[c.type][1])}</b><small>demandé par ${nomJoueur(c.id, true)}</small></div><div class="btns"><button data-act="valider" data-id="${c.id}">✅ Oui</button><button class="secondaire" data-act="refuser" data-id="${c.id}">Non</button></div></div>`).join('') + '</div>' : '<p class="petit">Aucune demande de boutique en attente.</p>';
    }
    // Élection du maire
    const cands = ((D.candidats.mairie || {})[v.cle]) || {}, votes = ((D.votes.mairie || {})[v.cle]) || {};
    h += `<h3>🗳️ Élection du maire</h3><p class="petit">Seuls les habitants votent. Tu peux changer ton vote quand tu veux : le maire, c’est celui qui a le plus de voix.</p>`;
    h += blocElection(v.election, cands, votes, votes[monId], 'mairie', v.cle, ici, ici, !!cands[monId]);
    // Habitants
    h += `<h3>👥 Habitants</h3><div class="habitants">${v.habitants.sort((a, b) => (D.joueurs[b].vu || 0) - (D.joueurs[a].vu || 0)).slice(0, 60).map(id => `<span>${pastille(id)}${nomJoueur(id, true)}</span>`).join('') || '<span class="petit">Personne… pour l’instant !</span>'}</div>`;
    h += `<h3>💬 Place du marché</h3>` + (ici ? blocChat(chatVille, 'chat-ville', `Parler aux habitants de ${v.nom}…`) : `<div class="m-chat">${Object.values(chatVille).sort((a, b) => b.t - a.t).slice(0, 8).map(m => `<p><b>${esc(m.pseudo)}</b> ${esc(m.txt)}</p>`).join('') || '<p class="petit">Calme plat.</p>'}</div>`);
    $('#o-ville').innerHTML = h;
  }

  function rendreParti() {
    const camp = moi.camp, K = CAMPS[camp], pres = calc.presidents[camp], e = calc.electionsP[camp];
    const cands = ((D.candidats.presidence || {})[camp]) || {}, votes = ((D.votes.presidence || {})[camp]) || {};
    const sc = calc.score[camp];
    let h = `<div class="entete-ville"><span class="photo-vide" style="background:${K.coul}">${K.emoji}</span><div><b>La ${K.nom}</b><br><small>${sc.membres} joueurs · ${sc.villes} villes gouvernées · ${sc.boutiques} boutiques · score ${fmt(sc.total)}</small></div></div>`;
    h += pres ? `<p class="info">🎖️ Président${camp === 'gauche' ? '·e' : ''} : <b>${nomJoueur(pres)}</b> ${pastille(pres)}</p>` : '<p class="info">🎖️ Pas encore de président : présente-toi !</p>';
    if (pres === monId) {
      const a = (D.annonces || {})[camp] || {};
      h += `<h3>🎖️ Ton QG de président</h3><form class="choix colonne" data-form="annonce"><input name="txt" maxlength="140" placeholder="Annonce à tout ton camp" value="${esc(a.par === monId ? a.txt || '' : '')}">
        <select name="cible"><option value="">🎯 Pas de ville objectif</option>${VILLES.map(v => `<option value="${v.cle}" ${a.cible === v.cle && a.par === monId ? 'selected' : ''}>🎯 ${esc(v.nom)}</option>`).join('')}</select><button>📣 Publier</button></form>`;
    }
    h += `<h3>🗳️ Élection du président</h3><p class="petit">Tous les joueurs ${camp === 'gauche' ? 'de gauche' : 'de droite'} votent. Le président publie les annonces et fixe la ville objectif du camp.</p>`;
    h += blocElection(e, cands, votes, votes[monId], 'presidence', camp, true, true, !!cands[monId]);
    // Villes du camp
    const villes = Object.values(calc.villes).filter(v => v.camp === camp).sort((a, b) => b.habitants.length - a.habitants.length).slice(0, 12);
    h += `<h3>🏙️ Nos villes</h3><div class="cibles">${villes.map(v => `<button data-act="voir" data-ville="${v.cle}">${v.maire ? '👑 ' : ''}${esc(v.nom)}<small>${v.habitants.length} hab. ${v.maire ? '· maire ' + esc(D.joueurs[v.maire].pseudo) : '· sans maire'}</small></button>`).join('') || '<p class="petit">Aucune ville encore : à vous de jouer !</p>'}</div>`;
    h += `<h3>💬 QG du camp (privé)</h3>` + blocChat(chatCamp, 'chat-camp', `Message secret à la ${K.nom.toLowerCase()}…`);
    h += `<p class="petit"><button class="mini secondaire" data-act="changer-camp">Changer de camp (${CAMPS[autreCamp(camp)].emoji} ${CAMPS[autreCamp(camp)].nom})</button></p>`;
    $('#o-parti').innerHTML = h;
  }

  function rendreFrance() {
    const villes = Object.values(calc.villes).filter(v => v.habitants.length).sort((a, b) => b.habitants.length - a.habitants.length);
    let h = `<p class="petit">Score d’un camp = 1 point par joueur + <b>10 par ville gouvernée</b> + 2 par boutique ouverte. Plus vous êtes nombreux dans une ville, plus vous avez de chances d’y élire votre maire !</p>`;
    h += `<h3>🏆 Les villes les plus peuplées</h3><div class="liste">` + (villes.map((v, i) => `<div class="ligne${moi.ville === v.cle ? ' moi' : ''}"><div class="ico">${['🥇', '🥈', '🥉'][i] || i + 1 + '.'}</div><div class="txt"><b>${esc(v.nom)}</b> ${v.camp ? `<span class="camp-tag ${v.camp}">${CAMPS[v.camp].emoji} ${CAMPS[v.camp].nom}</span>` : ''}<small>${v.habitants.length} hab. (🌹 ${v.n.gauche} · 🔵 ${v.n.droite}) · ${v.maire ? '👑 ' + esc(D.joueurs[v.maire].pseudo) : 'sans maire'} · 🏪 ${v.commerces.filter(c => c.statut === 'ouvert').length}</small></div><button class="secondaire" data-act="voir" data-ville="${v.cle}">👀</button></div>`).join('') || '<p class="petit">Le Monde est encore vide.</p>') + '</div>';
    $('#o-france').innerHTML = h;
  }

  function rendreBoutique() {
    const s = soutienDe(monId);
    let h = `<p class="petit">Les achats donnent <b>des bonus visuels</b>, jamais d’avantage pour gagner : ça reste juste entre les camps. 🔞 Si tu es mineur, demande d’abord à tes parents.</p><div class="liste">`;
    for (const it of BOUTIQUE) {
      const lien = (C.stripe || {})[it.k];
      const a = s[it.k];
      h += `<div class="ligne"><div class="ico">${it.emoji}</div><div class="txt"><b>${it.nom}</b> <span class="niv">${it.prix}</span>${a ? ' <span class="tag-ia">✅ à toi</span>' : ''}<small>${it.desc}</small></div>
        ${lien ? `<a class="bouton" href="${esc(lien + (lien.includes('?') ? '&' : '?') + 'client_reference_id=' + encodeURIComponent(monId))}" target="_blank" rel="noopener">Payer</a>` : '<button disabled>Bientôt</button>'}</div>`;
    }
    h += `</div><p class="petit">Après le paiement, ton bonus est activé à la main par l’organisateur (en général dans la journée). Ton identifiant de joueur, à donner en cas de souci : <code>${esc(monId)}</code></p>`;
    $('#o-boutique').innerHTML = h;
  }

  function rendreAdmin() {
    if (!(C.admins || []).includes(monId)) return;
    const q = ($('#adm-q') && $('#adm-q').value || '').toLowerCase();
    const liste = Object.entries(D.joueurs).filter(([id, j]) => !q || id.toLowerCase().includes(q) || j.pseudo.toLowerCase().includes(q)).slice(0, 50);
    let h = `<p class="petit">Après un paiement Stripe, cherche le joueur (pseudo ou identifiant, visible dans Stripe en « client_reference_id ») et active son bonus.</p>
      <input id="adm-q" placeholder="Chercher…" value="${esc(q)}"><div class="liste">`;
    for (const [id, j] of liste) {
      const s = soutienDe(id);
      h += `<div class="ligne"><div class="txt"><b>${nomJoueur(id, true)}</b><small><code>${esc(id)}</code> · ${esc(VILLE[j.ville] ? VILLE[j.ville].nom : '?')}</small></div><div class="btns">${BOUTIQUE.map(it => `<button class="${s[it.k] ? '' : 'secondaire'}" data-act="admin-bonus" data-id="${id}" data-k="${it.k}" title="${it.nom}">${it.emoji}</button>`).join('')}</div></div>`;
    }
    $('#o-admin').innerHTML = h + '</div>';
  }
  $('#o-admin').addEventListener('input', e => { if (e.target.id === 'adm-q') { const p = e.target.selectionStart; rendreAdmin(); const n = $('#adm-q'); n.focus(); n.setSelectionRange(p, p); } });

  // ---------- Actions ----------
  const ici = () => calc.villes[moi.ville];
  $('#jeu').addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const d = b.dataset;
    try {
      if (d.act === 'voir') { vueVille = d.ville; choisirOnglet('ville'); majTout(); }
      else if (d.act === 'demenager') {
        if (!confirm(`Déménager à ${VILLE[d.ville].nom} ? Tu quittes ${VILLE[moi.ville].nom} (et ta boutique ou ta candidature là-bas).`)) return;
        const ancienne = moi.ville;
        await S.suppr(`commerces/${ancienne}/${monId}`); await S.suppr(`candidats/mairie/${ancienne}/${monId}`); await S.suppr(`votes/mairie/${ancienne}/${monId}`);
        await S.maj('joueurs/' + monId, { ville: d.ville });
        await S.ajouter('chat/ville/' + d.ville, { de: monId, pseudo: moi.pseudo, camp: moi.camp, txt: `🏠 ${moi.pseudo} emménage en ville !`, t: Date.now(), info: true });
        toast(`🏠 Bienvenue à ${VILLE[d.ville].nom} !`);
      } else if (d.act === 'voter') {
        await S.ecrire(`votes/${d.type}/${d.cle}/${monId}`, d.id); toast('🗳️ A voté !');
      } else if (d.act === 'retirer') {
        await S.suppr(`candidats/${d.type}/${d.cle}/${monId}`); await S.suppr(`votes/${d.type}/${d.cle}/${monId}`);
      } else if (d.act === 'fermer') await S.suppr(`commerces/${moi.ville}/${monId}`);
      else if (d.act === 'valider' || d.act === 'refuser') {
        if (ici().maire !== monId) return;
        await S.maj(`commerces/${moi.ville}/${d.id}`, { statut: d.act === 'valider' ? 'ouvert' : 'refuse', par: monId });
        if (d.act === 'valider') await S.ajouter('chat/ville/' + moi.ville, { de: monId, pseudo: moi.pseudo, camp: moi.camp, txt: `🎉 Nouvelle boutique en ville : ${(D.commerces[moi.ville] || {})[d.id].nom || 'une boutique'} !`, t: Date.now(), info: true });
      } else if (d.act === 'changer-camp') {
        const nv = autreCamp(moi.camp);
        if (!confirm(`Passer ${nv === 'gauche' ? 'à gauche 🌹' : 'à droite 🔵'} ? Tu perds ta candidature et ton vote de président.`)) return;
        await S.suppr(`candidats/presidence/${moi.camp}/${monId}`); await S.suppr(`votes/presidence/${moi.camp}/${monId}`);
        await S.maj('joueurs/' + monId, { camp: nv });
      } else if (d.act === 'admin-bonus') {
        const s = soutienDe(d.id);
        await S.ecrire(`soutiens/${d.id}/${d.k}`, s[d.k] ? null : Date.now());
      }
    } catch (err) { toast('⚠️ Refusé par le serveur : ' + (err.message || err), true); }
  });
  $('#jeu').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, d = f.dataset, val = n => f.elements[n] ? f.elements[n].value : '';
    try {
      if (d.form === 'candidater') {
        await S.ecrire(`candidats/${d.type}/${d.cle}/${monId}`, { depuis: Date.now(), programme: texte(val('programme'), 80) });
        await S.ecrire(`votes/${d.type}/${d.cle}/${monId}`, monId);
        toast('🙋 Candidature déposée ! Fais campagne pour avoir des voix.');
      } else if (d.form === 'commerce') {
        const v = ici(), auto = !v.maire || v.maire === monId;
        await S.ecrire(`commerces/${moi.ville}/${monId}`, { type: val('type'), nom: texte(val('nom'), 30) || COMMERCES[val('type')][1], statut: auto ? 'ouvert' : 'demande', par: auto ? monId : null, t: Date.now() });
        toast(auto ? '🎉 Ta boutique est ouverte !' : '📝 Demande envoyée au maire.');
      } else if (d.form === 'slogan') await S.ecrire(`villes/${moi.ville}`, { slogan: texte(val('slogan'), 80), par: monId, t: Date.now() });
      else if (d.form === 'annonce') await S.ecrire(`annonces/${moi.camp}`, { txt: texte(val('txt'), 140), cible: val('cible') || null, par: monId, t: Date.now() });
      else if (d.form === 'chat-ville' || d.form === 'chat-camp') {
        const txt = texte(val('txt'), 200); if (!txt) return;
        await S.ajouter(d.form === 'chat-ville' ? 'chat/ville/' + moi.ville : 'chat/camp/' + moi.camp, { de: monId, pseudo: moi.pseudo, camp: moi.camp, txt, t: Date.now() });
      }
      f.reset(); document.activeElement && document.activeElement.blur(); rendreOnglet();
    } catch (err) { toast('⚠️ Refusé par le serveur : ' + (err.message || err), true); }
  });
  $('#m-partager').onclick = async () => {
    const url = location.origin + location.pathname;
    const txt = `🌍 Rejoins-moi dans le Monde de « Monsieur le Maire » : je suis ${moi.camp === 'gauche' ? 'à gauche 🌹' : 'à droite 🔵'} à ${VILLE[moi.ville].nom}. Viens voter, ouvrir ta boutique ou juste habiter là ! ${url}`;
    try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(txt); toast('Lien copié !'); } catch (e) { prompt('Copie ce message :', txt); }
  };

  function toast(txt, mauvais) {
    const el = document.createElement('div');
    el.className = 'toast' + (mauvais ? ' mauvais' : ''); el.textContent = txt;
    $('#toasts').appendChild(el);
    setTimeout(() => el.classList.add('part'), 3500); setTimeout(() => el.remove(), 4000);
  }
})();
