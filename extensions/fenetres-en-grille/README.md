# Fenêtres en grille

Place une fenêtre en moitié, tiers ou quart d'écran depuis le bouton vert, comme sur Mac.

![Le menu ouvert sous le bouton vert](apercu.jpg)

- **À la souris :** laisse la souris sur le bouton vert, puis choisis un découpage. Un clic sur le bouton vert agrandit toujours la fenêtre.
- **Au clavier :** `Super` + `G` ouvre le menu pour la fenêtre active. Les flèches choisissent, `Entrée` valide, `Échap` ferme.
- **Remplir l'écran :** agrandit la fenêtre.
- **Taille précédente :** remet la fenêtre comme elle était avant d'être placée.

| Découpage | Choix |
| --- | --- |
| Moitiés | gauche, droite, haut, bas |
| Tiers | gauche, centre, droite, et deux tiers à gauche ou à droite |
| Quarts | les quatre coins |

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer fenetres-en-grille
```

La première fois, ferme ta session et reconnecte-toi.

Le bouton vert vient du [thème Cupertino](../../themes/cupertino/README.md) et de l'extension
[cupertino](../cupertino/README.md), qui le peint sur les applis comme Claude ou Firefox. Sans eux, il reste `Super` + `G`.

## Régler

| Réglage | Rôle | Au départ |
| --- | --- | --- |
| `marge` | Espace autour des fenêtres placées, en pixels (`0` pour les coller) | `8` |
| `delai` | Temps de survol avant l'ouverture du menu, en millisecondes | `400` |
| `raccourci` | Raccourci clavier | `['<Super>g']` |

```bash
gsettings --schemadir extensions/fenetres-en-grille/schemas set org.gnome.shell.extensions.fenetres-en-grille marge 0
```

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, raccourci clavier |
| `detection.js` | Repère à l'image les boutons rouge, jaune et vert |
| `boutons-verts.js` | Retient la place du bouton vert de chaque fenêtre |
| `survol.js` | Ouvre et ferme le menu selon la souris |
| `palette.js` | Le menu et ses dessins |
| `placement.js` | Calcule les zones, place la fenêtre et retient sa taille d'avant |
| `stylesheet.css` | Les tailles et les couleurs |
| `schemas/` | Les réglages enregistrés |

## Limites

- Une fenêtre de taille fixe n'a pas de menu.
- Une appli qui refuse d'être aussi étroite garde sa taille minimale, calée contre son bord : elle peut recouvrir sa voisine.
- Déplacer à la main une fenêtre placée ne lui rend pas sa taille d'avant. Passe d'abord par « Taille précédente ».
- Si l'extension Cupertino ne reconnaît pas les boutons d'une appli, le survol ne marche pas non plus : utilise `Super` + `G`.

## Retirer

```bash
./outils/extension.sh retirer fenetres-en-grille
```
