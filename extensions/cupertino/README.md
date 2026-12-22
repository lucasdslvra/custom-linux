# Cupertino (extension)

Complète le [thème Cupertino](../../themes/cupertino/README.md) là où un thème seul ne suffit pas.

| Fichier | Ce qu'il fait |
| --- | --- |
| `apparence.js` | Le bouton « Style sombre » de GNOME change tout le thème : barre, menus, dock, icônes et applis |
| `opacite.js` | Quand le flou est coupé (économie d'énergie), la barre, les menus et le dock deviennent presque opaques |
| `boutons.js` | Peint les boutons rouge, jaune et vert sur les applis qui dessinent des boutons ronds gris, comme Claude |
| `detection.js` | Repère ces boutons gris à l'image, sans liste d'applis à tenir à jour |

## Installer

`themes/cupertino/install.sh` l'installe déjà. Pour l'installer seule, depuis la racine du dépôt :

```bash
./outils/extension.sh installer cupertino
```

## Limites

- Seuls les boutons ronds gris placés à gauche, à la façon de GNOME, sont repérés.
- Une appli qui dessine d'autres boutons dans sa propre page n'est pas modifiée. Si elle propose une barre
  de titre native, active-la : le thème colore alors ses boutons. Pour VS Code, Cursor et
  Antigravity, `themes/cupertino/editeurs.py` le fait tout seul.
- Les symboles n'apparaissent pas au survol sur ces applis.

## Retirer

```bash
./outils/extension.sh retirer cupertino
```
