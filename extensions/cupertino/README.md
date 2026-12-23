# Cupertino (extension)

Complète le [thème Cupertino](../../themes/cupertino/README.md) là où un thème seul ne suffit pas.

| Fichier | Ce qu'il fait |
| --- | --- |
| `apparence.js` | Le bouton « Style sombre » de GNOME change tout le thème : barre, menus, dock, icônes et applis |
| `flou.js` | Verre flouté sous la barre, le dock, les menus, le sélecteur `Alt` + `Tab`, les widgets de bureau et la vue d'ensemble |
| `images.js` | Photographie l'écran en petit et le floute une seule fois |
| `verre.js` | Dessine le morceau d'image flouté sous un élément, avec la teinte et l'arrondi du thème |
| `opacite.js` | En économie d'énergie, remplace le verre par des fonds presque opaques. Laisse la main à Blur my Shell si elle est active |
| `boutons.js` | Peint les boutons rouge, jaune et vert sur toutes les applis qui dessinent les leurs (Claude, Firefox...) |
| `detection.js` | Repère à l'image une croix, un trait et un carré alignés, sans liste d'applis à tenir à jour |

## Le flou et la batterie

Le flou n'est jamais recalculé en continu :

- la barre, le dock, les widgets de bureau et la vue d'ensemble montrent le fond d'écran, flouté une fois puis gardé en mémoire. Il est refait si le fond ou les écrans changent ;
- un menu ou le sélecteur `Alt` + `Tab` montre ce qu'il y avait derrière lui à son ouverture. L'image est libérée à sa fermeture.

Essai dans GNOME 51 sans carte graphique, avec une fenêtre qui bouge sans arrêt (temps de calcul par image) :

| Flou | Temps |
| --- | --- |
| Aucun | 8,2 ms |
| Cupertino | 7,9 ms, soit pareil à la marge d'erreur près |
| Blur my Shell 78 | 21,1 ms |
| Blur my Shell 78, avec le flou des applis | 55,2 ms |

## Installer

`themes/cupertino/install.sh` l'installe déjà. Pour l'installer seule, depuis la racine du dépôt :

```bash
./outils/extension.sh installer cupertino
```

## Limites

- Une fenêtre qui passe derrière le dock ou la barre ne se voit pas à travers : c'est le fond d'écran qui apparaît.
- L'image derrière un menu ouvert ne bouge pas, même si une vidéo joue dessous.
- Les couleurs vont là où l'appli met ses boutons : si elle les place à droite, ils restent à droite.
- Il faut les trois boutons. Une fenêtre qui n'a qu'une croix n'est pas modifiée.
- Une barre de titre en dégradé ou en image peut empêcher de repérer les boutons.
- Les symboles n'apparaissent pas au survol sur ces applis.

## Retirer

```bash
./outils/extension.sh retirer cupertino
```
