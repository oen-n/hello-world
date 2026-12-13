# Relevé de chantier

Appli pour tablette ou téléphone : prise de cotes au laser, photos, vidéos, notes vocales et notes écrites, rangées pièce par pièce. Export vers les logiciels de plan.

En ligne : `https://oen-n.github.io/hello-world/releve/`. Pour l'installer, ouvrir ce lien sur la tablette, puis « Ajouter à l'écran d'accueil ».
Une fois ouverte, elle marche sans internet. Les chantiers restent **sur l'appareil** : rien n'est envoyé sur internet.

## Sur le chantier

1. **Créer le chantier** : nom, adresse, client.
2. **En entrant dans chaque pièce**, la créer (boutons Cuisine, Chambre…). L'heure d'entrée est notée.
3. **Prendre les cotes** : longueur (murs A et C), largeur (murs B et D), hauteur sous plafond.
   Avec un laser Bluetooth en « mode clavier » (HID), toucher le champ et mesurer : la valeur s'écrit
   et l'appli passe au champ suivant. On peut aussi taper `2,345`, `234,5 cm` ou `2345 mm`.
   **Pièce en L, décrochements, murs en biais** : choisir **Croquis libre**, dessiner le tour de la pièce
   d'un trait avec le doigt (les murs sont redressés) ou toucher chaque coin, puis mesurer les murs 1, 2, 3…
   Le mur à mesurer s'allume sur le croquis. Un ou deux murs sans mesure sont calculés,
   et l'appli indique l'écart de fermeture : un gros écart veut dire qu'une cote est fausse.
   **Mur courbe ou angle arrondi** : sous les murs, toucher « ⌒ » et le numéro du mur. Mesurer au laser la corde
   (d'un coin à l'autre, en ligne droite) dans « Mur », puis la flèche (l'écart entre la corde et le mur, au milieu),
   et dire s'il est bombé vers l'extérieur ou l'intérieur. Surface, périmètre, métré et DXF (entité ARC) en tiennent compte.
   Pour un angle arrondi : dessiner un petit mur qui coupe l'angle, puis l'arrondir.
4. **Ouvertures** : portes, fenêtres, radiateurs… avec le mur, la distance depuis le coin gauche
   (vu de l'intérieur), la largeur, la hauteur et l'allège.
5. **Équipements** : sous le croquis, choisir Prise, Interrupteur, Point lumineux, Arrivée d'eau,
   Évacuation, Gaz, VMC… puis toucher le croquis à l'endroit voulu. Près d'un mur, le repère se colle au mur
   (distance depuis le coin gauche estimée d'après le dessin) ; au milieu, c'est un plafonnier ou un point au sol.
   Toucher un repère pour noter sa hauteur, sa distance exacte au laser, une note, ou le supprimer.
   Ils sortent dans le rapport, le DXF (calque EQUIPEMENTS) et le tableau des cotes.
6. **Dessins libres** : « Nouvelle feuille » dans le chantier ou dans une pièce ouvre une feuille blanche
   (détail, coupe, façade, escalier, schéma électrique…). Crayon en 5 couleurs et 3 épaisseurs, trait droit,
   gomme, annuler. Avec un stylet, la paume posée sur l'écran ne dessine pas. Les feuilles sont dans le rapport
   et en SVG dans le dossier pour le bureau (`dessins/`).
7. **Photos, vidéos, notes vocales** avec les boutons en bas, ou **Dicter** une note écrite.
8. **Cocher la checklist** « À ne pas oublier » de chaque pièce et celle du chantier.
9. **Avant de partir**, toucher **J'ai fini la visite** (en haut du chantier) : l'appli liste ce qui manque,
   pièce par pièce. En rouge ce qui est indispensable (mur pas mesuré, pièce qui ne se referme pas,
   ouverture sans mur), en orange ce qui est à vérifier (hauteur sous plafond, cotes d'ouverture,
   pièce sans photo, checklist), en gris ce qui peut se faire au bureau. « Ouvrir » mène à la pièce.

## Lunettes connectées

Filmer et photographier pendant la visite en disant le nom de la pièce en y entrant.
Ensuite, dans le chantier : **Importer et ranger automatiquement**. Chaque photo ou vidéo est rangée
dans la pièce où on se trouvait à son heure de prise. Le reste va dans « Non classés »,
à ranger en touchant le fichier.

## Transcription de la parole

Dans le chantier : **Transcrire**. Ce qui est dit dans les vidéos et les notes vocales est écrit en texte
et ajouté aux notes de la pièce. Si on dit le nom d'une pièce en début de phrase
(« Cuisine. Fenêtre côté jardin… », « On passe à la chambre 2 »), la suite va dans cette pièce,
même si la vidéo en traverse plusieurs. Une vidéo non classée est rangée dans la première pièce nommée.

La transcription se fait **sur la tablette** (Whisper, via transformers.js) : rien n'est envoyé.
La première fois, l'appli télécharge le modèle (environ 210 Mo pour la version rapide). Ensuite, il reste en cache.

## Au bureau

**Dossier pour le bureau** (page du chantier) : tout le chantier dans un seul fichier ZIP, à envoyer avec
« Envoyer » vers Google Drive, OneDrive ou Dropbox (le dossier partagé du bureau). Il suit le classement du bureau
(voir `bureau/`) : un dossier `N°_CLIENT_Commune` (ex. `2026-014_DUPONT_Mende`, n° pris dans le registre du bureau)
avec `00_FICHE_CHANTIER.html` (client, adresse, métré, liens vers tout) et les 9 sous-dossiers du chantier.
Le relevé est dans `01_Releve_Etat_des_lieux` : `rapport.html` (relevé complet avec croquis, photos et métré,
à imprimer en PDF), `plan_mm.dxf`, `metre.csv` et `cotes.csv` (Excel), `transcriptions.txt`, `medias/`
(un dossier par pièce, fichiers renommés `Cuisine_01_10h42.jpg`) et `donnees_chantier.json`.
Au bureau : « Extraire tout » avec comme destination `LEFORT\01_CHANTIERS\<année>`.

**Faire le devis** (page du chantier) : ouvre l'appli Devis (`../devis/`) avec le client, le n° de chantier, la commune et le métré.

**Métré** : sol, plafond, murs nets (périmètre × hauteur − portes et fenêtres), plinthes (périmètre − portes
et passages), nombre de portes, fenêtres et radiateurs, par pièce et au total.


- **Plan DXF** (mm, cm ou m) : une pièce rectangulaire par pièce, avec les ouvertures et les cotes,
  sur des calques séparés (MURS, OUVERTURES, EQUIPEMENTS, COTES, TEXTES). S'ouvre dans AutoCAD, ArchiCAD, Revit, SketchUp, DraftSight, LibreCAD.
- **Rapport PDF** : toutes les pièces avec croquis, cotes, notes, photos et points non vérifiés
  (dans la fenêtre d'impression, choisir « Enregistrer en PDF »).
- **Tableau CSV** : toutes les cotes, à ouvrir dans Excel.
- **Sauvegarde complète** : le chantier avec ses médias, à réimporter sur un autre appareil.

## Limites de cette première version

- En croquis libre, les angles viennent du dessin (angles droits redressés) : pour un mur en biais, mesurer aussi une diagonale dans « Autres mesures ».
- Le classement automatique se base sur l'heure enregistrée dans chaque fichier : il faut que l'heure des lunettes et celle de la tablette soient bonnes.
- Les données ne sont que sur l'appareil : faire une **sauvegarde** de chaque chantier.
