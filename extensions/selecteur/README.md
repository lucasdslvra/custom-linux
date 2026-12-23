# Sélecteur d'applis

Remplace `Alt` + `Tab` par une rangée de grandes icônes, comme sur Mac.

![Le sélecteur ouvert](apercu.jpg)

Garde `Alt` enfoncé après `Alt` + `Tab`, puis :

| Touche | Effet |
| --- | --- |
| `Tab` ou `→` | Appli suivante |
| `Maj` + `Tab` ou `←` | Appli précédente |
| `Q` | Quitte l'appli choisie, sans fermer le sélecteur |
| `H` | Masque l'appli choisie, ou la fait revenir |
| `↓` | Montre ses fenêtres ; `←` et `→` en choisissent une, `W` la ferme, `↑` revient aux applis |
| `Échap` | Ferme le sélecteur sans rien changer |

Relâche `Alt` pour aller sur l'appli choisie. La souris marche aussi : survole pour choisir, clique pour ouvrir.
Un `Alt` + `Tab` rapide revient à l'appli d'avant sans rien afficher. `Super` + `Tab` fait la même chose.
Le sélecteur marche aussi dans la vue d'ensemble, par exemple juste après l'ouverture de la session.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer selecteur
```

La première fois, ferme ta session et reconnecte-toi.

Le verre flouté vient de l'extension [cupertino](../cupertino/README.md). Sans elle, le panneau garde le fond de GNOME.

## Régler

| Réglage | Rôle | Au départ |
| --- | --- | --- |
| `taille` | Taille des icônes, en pixels, de 48 à 256 | `128` |

```bash
gsettings --schemadir extensions/selecteur/schemas set org.gnome.shell.extensions.selecteur taille 96
```

Avec beaucoup d'applis ouvertes, les icônes rétrécissent pour toutes tenir sur l'écran.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Prend la place du sélecteur de GNOME, et la lui rend à l'arrêt |
| `selecteur.js` | La taille des icônes, le nom sous l'appli choisie et les touches |
| `stylesheet.css` | Les tailles et les arrondis |
| `schemas/` | Les réglages enregistrés |

## Limites

- Une appli qui demande une confirmation avant de quitter reste dans la rangée : relâche `Alt` dessus pour lui répondre.
- Une appli qui continue en arrière-plan après `Q`, comme Discord, disparaît de la rangée mais n'est pas arrêtée.
- Si `Alt` + `Tab` est réglé sur « Changer de fenêtre » dans GNOME, le sélecteur prend aussi sa place.
  Avec un autre raccourci, « Changer de fenêtre » garde le sélecteur de GNOME.

## Retirer

```bash
./outils/extension.sh retirer selecteur
```
