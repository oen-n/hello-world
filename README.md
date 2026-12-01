# ⛽ Carbu Malin – Prix des carburants partout en France

Application pour téléphone (s'installe depuis le navigateur, Android et iPhone) :

- **Partout en France** : on choisit sa ville (ou sa position GPS) et un rayon de 5 à 30 km ;
- **les stations les moins chères** autour de soi, avec itinéraire Maps / Waze ;
- **⭐ sa station préférée** : son prix, son classement, l'économie possible ailleurs ;
- **le conseil du jour** pour son département : *Attends, ça baisse encore* / *Bientôt le prix le plus bas* / *Fais le plein maintenant* / *Ça remonte* ;
- l'évolution des prix (1 mois, 3 mois, 1 an), la durée habituelle des baisses et des hausses, le jour le moins cher ;
- **des notifications** sans autre appli (OneSignal) : le bon moment dans son département et/ou les changements de prix de sa station préférée (≥ 2 ct).

Données : prix officiels du Ministère de l'Économie (prix-carburants.gouv.fr / data.economie.gouv.fr, Licence Ouverte : réutilisation commerciale autorisée en citant la source).

## Comment ça marche

| Fichier | Rôle |
|---|---|
| `index.html`, `style.css`, `app.js` | L'application (aucun serveur) |
| `analysis.js` | Détection des baisses / creux / hausses et conseil |
| `config.js` | **Tes réglages** : notifications, dons, partenaires, publicité, statistiques |
| `data/dep/<dép>.json` | Historique quotidien de chaque département (depuis le 1er janvier de l'année précédente) |
| `scripts/build_france.py` | Reconstruit ces fichiers depuis les archives officielles |
| `scripts/notify.mjs` | Envoie les notifications OneSignal |
| `.github/workflows/build-data.yml` | 3 fois par jour : données + notification « bon moment » |
| `.github/workflows/station-alerts.yml` | Toutes les 2 h : alertes « ma station préférée » |

Secret de dépôt nécessaire : `ONESIGNAL_API_KEY` (Settings → Secrets and variables → Actions).
Notification de test : Actions → *Mise à jour des prix (France)* → *Run workflow* → cocher « test ».

## Gagner de l'argent

Tout se règle dans **`config.js`** (sur GitHub : ouvrir le fichier → crayon ✏️ → modifier → *Commit changes*). Un réglage vide = rien n'apparaît.

| Moyen | Réglage | Remarque |
|---|---|---|
| Dons | `donUrl` | Lien Buy Me a Coffee, Tipeee, PayPal.me… |
| Partenaires locaux | `partenaires` (+ `departements` pour cibler) et `contactPartenaire` | Un garage, un lavage auto… paie pour être affiché aux automobilistes de son département. Marqué « Partenaire ». |
| Publicité Google | `adsenseClient`, `adsenseSlot` | Nécessite **ton propre nom de domaine** (Google refuse `github.io`) et le message de consentement de Google activé dans AdSense (obligatoire en Europe). |

Pense à déclarer les revenus. Si l'appli devient une vraie activité, GitHub Pages n'est pas fait pour un usage commercial : la même appli peut être hébergée gratuitement sur Cloudflare Pages ou Netlify.

## Statistiques (toi seul les vois)

- **Visites** : Cloudflare Web Analytics (gratuit, sans cookie, donc sans bandeau). Mets le *token* dans `cloudflareAnalyticsToken`. Les chiffres sont sur ton tableau de bord Cloudflare, accessible à toi seul.
- **Abonnés aux notifications** : tableau de bord OneSignal (Audience).

## Avertissement

Les conseils viennent de l'historique et des tendances du département : personne ne peut prédire
les prix à coup sûr. Choisir la station la moins chère reste le plus gros gain.

---

# 🛒 Chariot Malin – Tes courses au meilleur prix (dossier `courses/`)

Deuxième appli, dans `courses/` (en ligne : `https://oen-n.github.io/hello-world/courses/`) :

1. **On indique où on habite** (ville, code postal ou GPS) ;
2. **on entre sa liste** avec les quantités (recherche, ajout rapide, ou « coller une liste » : `2 lait`, `1,5 kg pommes`, `pâtes x3`…) ;
3. **l'appli compare le panier entier** dans les supermarchés autour (5, 10 ou 20 km, trajet en voiture compté si on veut) et dit **lequel est le moins cher** ;
   - ou **🍽️ Mes menus** : on choisit ses plats de la semaine (midi et/ou soir, nombre de personnes, modifiable plat par plat), ou « 🎲 Compléter la semaine » ; les ingrédients sont additionnés sur la semaine et arrondis au paquet, puis ajoutés à la liste en un geste (sans doublon si on change le menu) ; chaque plat a sa fiche recette et le menu peut s'envoyer par SMS / WhatsApp ;
4. ensuite, au choix :
   - **🚗 Drive** : lien vers le site de l'enseigne + un bouton « Trouver » par article qui ouvre directement la recherche, à cocher au fur et à mesure (si le magasin n'a pas de drive, l'appli propose le drive le moins cher) ;
   - **📝 En magasin** : la liste **dans l'ordre des rayons** (le frais et le surgelé à la fin), à cocher, écran qui reste allumé, et à envoyer par SMS / WhatsApp.

| Fichier | Rôle |
|---|---|
| `courses/catalog.js` | Rayons, ~150 produits avec prix moyen estimé, enseignes avec leur niveau de prix et leur drive |
| `courses/recettes.js` | 35 recettes (quantités pour 4, préparation, tags rapide / enfants / végé / poisson / four) |
| `courses/app.js` | L'application |

**Installation** : comme Carbu Malin, un bandeau « Installe l'appli » s'affiche à l'ouverture sur téléphone (fenêtre d'installation sur Android, étapes Safari sur iPhone, « Plus tard » = masqué 3 jours), plus un bouton permanent en bas de page. Carbu Malin affiche un encart « 🛒 Nouveau : Chariot Malin » et Chariot Malin renvoie vers Carbu Malin.

**Pub** : `courses/promo/` contient l'affiche, la story et l'image d'aperçu des liens (PNG prêts à publier, avec QR code vers l'appli), leurs sources HTML, et `textes-a-publier.md` (WhatsApp, Facebook, TikTok, communiqué de presse…).

Données : magasins © contributeurs OpenStreetMap (ODbL), villes geo.api.gouv.fr.

**Limites à connaître**
- Les prix sont **estimés** (prix moyen × niveau de prix de l'enseigne) : aucune enseigne ne publie ses prix en données ouvertes. Quand l'utilisateur touche un prix pour mettre celui qu'il a vu, c'est son prix qui compte ensuite. Pour des prix réels, il faudra une source de données (partenariat, relevés, ou la base collaborative Open Prices d'Open Food Facts).
- Les sites de drive ne permettent pas à une autre appli de remplir le panier : l'appli prépare tout (recherche article par article) mais l'ajout se fait sur le site de l'enseigne.

---

# ✨ Les Applis Malines (Instagram, TikTok et toutes les applis)

Une marque commune pour toutes les applis, présente sur Instagram et TikTok.

| Fichier | Rôle |
|---|---|
| `reseaux.js` | **Tes comptes** (`instagram`, `tiktok`, sans @) et **la liste de tes applis** (`APPLIS`). Rempli = boutons « Suis-nous » dans toutes les applis. |
| `applis/` | Page « Toutes nos applis » = **le lien à mettre en bio** : `https://oen-n.github.io/hello-world/applis/` |
| `promo/reseaux/guide-reseaux.md` | Créer les comptes pas à pas, bios prêtes, programme du premier mois, scripts vidéo |
| `promo/reseaux/*.png` | Photo de profil, post de présentation, couvertures de vidéos, modèle « nouvelle appli » (sources HTML à côté) |

Nouvelle appli : ajouter une ligne dans `APPLIS` (`reseaux.js`).

---

# 🏛️ Monsieur le Maire – Gauche contre Droite (dossier `mairie/`)

Jeu entre potes, en ligne : `https://oen-n.github.io/hello-world/mairie/`

**Le principe : deux équipes, la gauche 🌹 et la droite 🔵, se battent pour la France.** À la fin du mandat, le camp qui tient le plus de territoire gagne.

- **🗳️ Saisons** : par défaut une partie dure jusqu'à la prochaine présidentielle (second tour le 2 mai 2027, à 20 h). Ce soir-là la saison se termine, le camp vainqueur est annoncé et tout repart à zéro (les sauvegardes de l'ancienne saison sont effacées). La partie vit chez l'hôte : elle avance quand sa page est ouverte et reprend avec « Reprendre ma partie » ;
- **🚩 Le front** : 84 villes de France (Paris, Marseille, Lyon, Lille, Bordeaux, Ajaccio…) sont à conquérir. On y envoie des troupes en campagne (onglet ⚔️ Front ou en touchant la commune sur la carte) : tant qu'elles y restent (30 s), la commune penche vers leur camp, jusqu'à basculer. Si l'autre camp tient déjà la place : **bataille** ;
- une **jauge Gauche / Droite** en haut de l'écran montre qui gagne en direct (communes + 2 par ville de joueur + 3 par trophée) ;
- **🔥 points chauds** réguliers (élection anticipée, grand débat, finale de foot…) : le camp qui tient la commune au bout de 90 s gagne un trophée et 400 € pour chacun de ses maires ;
- chaque commune tenue donne **+3 % d'impôts à tous les maires du camp** : on joue vraiment en équipe ;
- **chat « Mon camp »** pour s'organiser, écran de mission au début, écran de victoire du camp à la fin (avec le meilleur maire) et bouton pour partager le résultat ;
- les robots complètent les équipes (ils rejoignent le camp le moins nombreux) et font campagne eux aussi.

Et autour :

- Chacun crée sa ville n'importe où en France : son nom, **sa photo** (affichée sur la carte, en affiche géante sur la mairie et dans le classement), l'endroit sur la carte (ou une vraie commune), sa couleur, son emblème ;
- chacun choisit son camp : **gauche** (militants, syndicats, étudiants, black bloc, camion sono, montgolfière) ou **droite** (police, CRS, gendarmes, armée, blindés, Rafale) ;
- chaque camp se fait attaquer par celui d'en face (gauchos d'un côté ; préfet, identitaires, promoteurs de l'autre), et attaquer le camp adverse donne +20 % ;
- **vue « Ma ville »** en 3D isométrique style pixel : on démarre avec une mairie, un commissariat et deux routes, puis on construit soi-même routes, logements, parcs, caserne… case par case, avec habitants, voitures et forces de l'ordre qui circulent, et les manifs / attaques qui débarquent dans la ville ;
- la carte de France est remplie de petits bonhommes animés : habitants, policiers, CRS, soldats, blindés, manifestants avec pancartes, colonnes de troupes en marche (zoom avec la molette ou ＋／－) ;
- après 3 minutes de trêve, on peut envoyer ses troupes piller les villes des autres ;
- **🤖 l'IA du jeu** : dans l'onglet « 🤖 Infos » (ou « @ia … » dans le chat), chacun demande ce qu'il veut — un hôpital, des pompiers, une manif de licornes, une canicule… — et ça s'ajoute au jeu pour tout le monde (bâtiment à construire, troupe à recruter, événement, nouvelle manif). Les chiffres sont bornés par le moteur pour garder la partie équilibrée ;
- **🤝 alliances** entre villes du même camp (onglet Alliés, 4 villes max) : pas d'attaque entre alliés, renforts automatiques (20 % de la défense de chaque allié) quand l'un d'eux se fait attaquer ou manifester dessus, dons d'argent, chat secret, nom d'alliance et score d'alliance ;
- le camp avec le plus de territoire gagne, et le meilleur maire est désigné.

### Brancher Claude (facultatif)

Sans réglage, une petite IA intégrée comprend les demandes courantes. Pour une IA qui invente vraiment tout ce qu'on lui demande, **l'hôte** colle une clé API Claude (console.anthropic.com) dans l'onglet 🏆 Score → « Le cerveau de l'IA ». La clé reste dans le navigateur de l'hôte (jamais envoyée aux autres joueurs) et part directement chez Anthropic ; chaque demande coûte quelques centimes. Comme toute clé utilisée dans un navigateur, ne la mets que sur ton propre appareil, et crée-en une dédiée au jeu avec une limite de dépenses dans la console.

Un joueur crée la partie (son navigateur sert de serveur, il garde la page ouverte), les autres entrent le code à 5 caractères. Connexion en pair-à-pair (PeerJS, `mairie/vendor/`). Pour tester seul dans plusieurs onglets : ajouter `?local` à l'adresse.

| Fichier | Rôle |
|---|---|
| `mairie/engine.js` | Règles du jeu (économie, manifs, combats, front et points chauds, robots) |
| `mairie/ville.js` | Vue « Ma ville » isométrique (construction, habitants, voitures, manifs) |
| `mairie/anim.js` | Petits bonhommes sur la carte de la région |
| `mairie/ia.js` | L'IA du jeu (Claude via le SDK officiel `mairie/vendor/anthropic-sdk.js`, ou IA simple sans clé) |
| `mairie/net.js` | Réseau (hôte / joueurs) |
| `mairie/app.js`, `index.html`, `style.css` | Interface et carte |

## 🌍 Le Monde (dossier `mairie/monde/`)

Une **seule grande partie permanente** pour tous les joueurs : `https://oen-n.github.io/hello-world/mairie/monde/`

- chacun choisit son camp (🌹 gauche / 🔵 droite) et **s'installe dans une des 84 grandes villes** de France ;
- **élections par les joueurs** : un **président** par camp (élu par les membres du camp) et un **maire** par ville (élu par les habitants). On peut se présenter avec un programme et changer son vote à tout moment : l'élu, c'est celui qui a le plus de voix ;
- le **maire** valide les demandes de **boutique** (boulangerie, kebab, bar, coiffeur, asso…) et choisit le slogan de la ville ; le **président** publie des annonces et fixe une **ville objectif** pour son camp ;
- on peut aussi **juste habiter** une ville ; place du marché (chat de la ville) et QG secret du camp ;
- la **carte de France** montre en direct qui gouverne quoi (couleur du camp, 👑 quand il y a un maire, taille selon le nombre d'habitants) et la jauge Gauche / Droite (1 point par joueur, 10 par ville gouvernée, 2 par boutique) ;
- **saison** : tout repart à zéro à la présidentielle (second tour le 2 mai 2027) ;
- **⭐ boutique en argent réel** (bonus visuels uniquement, jamais d'avantage pour gagner) : badge soutien, pseudo doré, statue sur la carte, don libre. Paiement par liens Stripe ; l'organisateur active le bonus dans l'onglet 🛠️ Admin.

| Fichier | Rôle |
|---|---|
| `mairie/monde/monde.js` | Le jeu (élections, boutiques, carte, chats, boutique de bonus, admin) |
| `mairie/monde/stockage.js` | Données partagées : Firebase, ou démo locale sans configuration |
| `mairie/monde/config.js` | Réglages : configuration Firebase, admins, liens Stripe |
| `mairie/monde/database.rules.json` | Règles de sécurité à coller dans Firebase |
| `mairie/vendor/firebase.js` | SDK Firebase (app, auth, database) regroupé |

### Mettre le Monde en ligne (une seule fois)

Sans réglage, le Monde tourne en **mode démo** (sur un seul appareil). Pour que tout le monde joue ensemble :

1. Sur https://console.firebase.google.com : « Créer un projet » (Google Analytics pas nécessaire).
2. **Build → Authentication → Commencer → Anonyme → Activer.**
3. **Build → Realtime Database → Créer une base** (région Europe), en mode verrouillé.
4. Onglet **Règles** : colle le contenu de `mairie/monde/database.rules.json` et publie.
5. **Paramètres du projet → Vos applications → Web (`</>`)** : copie l'objet `firebaseConfig` dans `mairie/monde/config.js` (à la place de `firebase: null`). Ces valeurs ne sont pas secrètes.
6. Ouvre le Monde, installe-toi, va dans ⭐ Boutique et copie ton identifiant : mets-le dans `admins` de `config.js` et à la place de `TON_IDENTIFIANT_ADMIN` dans les règles (republie-les).

### Brancher les paiements (facultatif)

Il faut un compte Stripe à ton nom (majeur, avec un statut pour déclarer les revenus, ex. micro-entreprise) :

1. Stripe → **Liens de paiement** : un lien par article (badge 2 €, pseudo doré 5 €, statue 10 €, don à montant libre).
2. Colle les liens dans `stripe` de `mairie/monde/config.js`. Le jeu ajoute automatiquement l'identifiant du joueur (`client_reference_id`).
3. À chaque paiement, retrouve le joueur dans l'onglet 🛠️ Admin (par pseudo ou identifiant) et active son bonus.
