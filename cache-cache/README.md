# Cache-cache en ville

Jeu pour un groupe (prévu pour 11), chacun avec son téléphone : `https://oen-n.github.io/hello-world/cache-cache/`

1. Une personne crée la partie, place la zone sur la carte, règle les durées et envoie le lien.
2. Les chercheurs sont choisis ou tirés au sort. Les autres se cachent pendant 10 min.
3. Toutes les 5 min, la position des cachés apparaît chez les chercheurs. Hors zone plus de 30 s : visible en direct.
4. Un caché trouvé appuie sur « On m'a trouvé » et devient chercheur (ou est éliminé, au choix).

Chaque caché a deux atouts : un brouillage (signal sauté) et un leurre (fausse position).

## Technique

- Aucun serveur ni compte : messages chiffrés (AES-GCM, clé tirée du code de partie) via trois relais MQTT publics gratuits, sans garantie de service. Un seul suffit. Liste : `RELAIS` dans `app.js`.
- Qui a le lien peut voir la partie : ne pas le publier.
- Le navigateur coupe le GPS quand l'écran est verrouillé : garder l'appli ouverte.
- `vendor/` : Leaflet 1.9.4 (BSD-2) et MQTT.js 5.18.1 (MIT). Fond de carte © OpenStreetMap.
