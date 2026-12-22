# Extensions

Une extension par dossier. Chaque dossier contient son propre `README.md`.

| Extension | À quoi ça sert | Versions de GNOME |
| --- | --- | --- |
| [cupertino](cupertino/README.md) | Complète le thème : bouton clair / sombre, opacité en économie d'énergie, boutons rouge, jaune et vert | 49 à 51 |

## Créer une extension

Depuis la racine du dépôt :

```bash
./outils/extension.sh creer mon-horloge "Mon horloge" "Affiche les secondes dans la barre"
./outils/extension.sh installer mon-horloge
```

Le nom ne contient que des minuscules, des chiffres et des tirets. Le dossier créé contient :

| Fichier | Rôle |
| --- | --- |
| `metadata.json` | Nom, description et versions de GNOME acceptées |
| `extension.js` | Le code : `enable()` au démarrage, `disable()` à l'arrêt |
| `stylesheet.css` | Le style, facultatif |
| `README.md` | Ce que fait l'extension et comment la régler |

## Tester une modification

GNOME lit l'extension directement dans ce dépôt, mais ne recharge le code qu'à l'ouverture de session.
Après un changement, ferme ta session et reconnecte-toi.

Pour voir les erreurs :

```bash
journalctl --user -f -o cat _COMM=gnome-shell
```

## Après une mise à jour de GNOME

Si une extension est marquée incompatible, vérifie qu'elle marche encore, puis ajoute la nouvelle version
à `shell-version` dans son `metadata.json`.
