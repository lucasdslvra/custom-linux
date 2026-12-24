# Extensions

Une extension par dossier. Chaque dossier contient son propre `README.md`.

| Extension | À quoi ça sert | Versions de GNOME |
| --- | --- | --- |
| [airdrop](airdrop/README.md) | Envoie des fichiers à ton téléphone depuis la barre et reçoit les siens, par le Wi-Fi, avec Quick Share (Samsung, Android) ou LocalSend | 49 à 51 |
| [batterie-thinkpad](batterie-thinkpad/README.md) | Limite la charge de la batterie, la charge à fond une seule fois, et montre son usure et sa puissance en watts | 49 à 51 |
| [capture](capture/README.md) | Copie le texte d'une image, relève une couleur avec une loupe et épingle une capture au-dessus des fenêtres | 49 à 51 |
| [cupertino](cupertino/README.md) | Complète le thème : bouton clair / sombre, opacité en économie d'énergie, boutons rouge, jaune et vert | 49 à 51 |
| [dynamic-island](dynamic-island/README.md) | Une pastille autour de l'heure pour la musique, le volume, la charge et les minuteurs, qui s'ouvre en grand d'un clic | 49 à 51 |
| [ecrans-son](ecrans-son/README.md) | Change la disposition des écrans et la sortie audio depuis la barre, avec retour automatique si l'image disparaît | 49 à 51 |
| [espaces](espaces/README.md) | Enregistre un groupe de fenêtres et le rouvre d'un clic, chacune sur son écran, à sa place et à sa taille | 49 à 51 |
| [fenetres-en-grille](fenetres-en-grille/README.md) | Place une fenêtre en moitié, tiers ou quart d'écran depuis le bouton vert, ou avec `Super` + `G` | 49 à 51 |
| [github](github/README.md) | Montre tes pull requests, les tests qui échouent et tes notifications GitHub dans la barre | 49 à 51 |
| [moniteur](moniteur/README.md) | Affiche la charge et la température des composants dans la barre, et un panneau avec les infos de chacun | 49 à 51 |
| [panneau-dev](panneau-dev/README.md) | Montre les serveurs locaux, les ports ouverts et les conteneurs Podman ou Docker, avec un bouton pour les arrêter | 49 à 51 |
| [presse-papiers](presse-papiers/README.md) | Garde l'historique des textes, images et fichiers copiés, avec recherche et épingles, sans les mots de passe | 49 à 51 |
| [projets-recents](projets-recents/README.md) | Ouvre un projet récent dans son éditeur, avec un terminal dans son dossier, en un clic | 49 à 51 |
| [recherche](recherche/README.md) | Une barre façon Spotlight, avec `Super` + `Espace`, pour ouvrir une appli, un projet ou un fichier, et calculer | 49 à 51 |
| [rendez-vous](rendez-vous/README.md) | Affiche la prochaine réunion dans la barre, avec un bouton pour la rejoindre sur Meet, Teams ou Zoom | 49 à 51 |
| [selecteur](selecteur/README.md) | Remplace `Alt` + `Tab` par une rangée de grandes icônes, comme sur Mac, avec `Q` pour quitter une appli et `H` pour la masquer | 49 à 51 |
| [spotify](spotify/README.md) | Affiche le titre en cours à côté de l'heure, et un panneau avec pochette, boutons et barre de lecture | 49 à 51 |
| [thinkpad-morse](thinkpad-morse/README.md) | Fait clignoter le logo ThinkPad en morse avec ton message, avec vitesse, répétitions et messages enregistrés | 47 à 51 |
| [widgets-bureau](widgets-bureau/README.md) | Pose la météo, l'agenda et les batteries sur le fond d'écran, à déplacer où tu veux | 49 à 51 |

## Place dans la barre du haut

| Côté | Extensions |
| --- | --- |
| À gauche, les outils | `projets-recents`, `espaces`, `panneau-dev`, `github`, `presse-papiers`, `capture`, `airdrop` |
| À droite, les états du PC | `rendez-vous`, `ecrans-son`, `moniteur`, `thinkpad-morse` |

Pour changer une extension de côté, modifie la ligne `Main.panel.addToStatusArea(...)` de son `extension.js`
(`barre.js` pour `rendez-vous`) : finis-la par `, -1, 'left')` pour la gauche ou `, 0, 'right')` pour la droite.
À gauche, l'ordre suit celui où les extensions ont été activées.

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

Si l'extension a besoin de fichiers dans le système, ajoute un `systeme.sh` qui accepte `installer` et `retirer` :
`outils/extension.sh` le lance tout seul. [thinkpad-morse](thinkpad-morse/systeme.sh) sert d'exemple.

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
