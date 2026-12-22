# Cupertino (extension)

Complète le [thème Cupertino](../../themes/cupertino/README.md) là où un thème seul ne suffit pas.

| Fichier | Ce qu'il fait |
| --- | --- |
| `apparence.js` | Le bouton « Style sombre » de GNOME change tout le thème : barre, menus, dock, icônes et applis |
| `opacite.js` | Quand le flou est coupé (économie d'énergie), la barre, les menus et le dock deviennent presque opaques |
| `boutons.js` | Peint les boutons rouge, jaune et vert sur toutes les applis qui dessinent les leurs (Claude, Firefox...) |
| `detection.js` | Repère à l'image une croix, un trait et un carré alignés, sans liste d'applis à tenir à jour |

## Installer

`themes/cupertino/install.sh` l'installe déjà. Pour l'installer seule, depuis la racine du dépôt :

```bash
./outils/extension.sh installer cupertino
```

## Limites

- Les couleurs vont là où l'appli met ses boutons : si elle les place à droite, ils restent à droite.
- Il faut les trois boutons. Une fenêtre qui n'a qu'une croix n'est pas modifiée.
- Une barre de titre en dégradé ou en image peut empêcher de repérer les boutons.
- Les symboles n'apparaissent pas au survol sur ces applis.

## Retirer

```bash
./outils/extension.sh retirer cupertino
```
