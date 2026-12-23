# Cupertino : thème GNOME façon macOS Tahoe

![Aperçu](apercu.jpg)

Écrit de zéro, par-dessus le style par défaut de GNOME. Usage personnel.

Les commandes de ce guide se lancent depuis ce dossier : `cd themes/cupertino`.

## Tout installer

    ./tout-installer.sh sombre      # ou : clair

Il lance trois scripts, que tu peux aussi lancer séparément :

| Script | Ce qu'il installe |
| --- | --- |
| `./install.sh sombre` | Thème, bordures, flou, icônes de la barre, [extension Cupertino](../../extensions/cupertino/README.md), barre de titre de VS Code et de Spotify, accès des applis Flatpak au thème |
| `./icones.sh sombre` | Icônes et curseurs (pack libre MacTahoe, GPL 3) |
| `./polices.sh` | SF Pro, SF Mono, New York et les autres, depuis le site d'Apple |

`polices.sh` demande 7-Zip (`sudo dnf install 7zip`) et télécharge plusieurs centaines de Mo.
La licence d'Apple limite ces polices à la création de maquettes pour ses systèmes :
https://developer.apple.com/fonts/

Ensuite, le bouton « Style sombre » de GNOME fait passer tout le thème du clair au sombre.

Après avoir installé une nouvelle appli, relance `./icones.sh` pour lui donner une icône au format Mac.

## Extensions

Pour la barre du haut et les menus, il faut l'extension User Themes :

    sudo dnf install gnome-shell-extension-user-theme

Le verre flouté de la barre, des menus et du dock vient de l'[extension Cupertino](../../extensions/cupertino/README.md),
installée par `./install.sh`. Blur my Shell n'est plus utile. Si elle est active, elle garde la main ; pour la couper :

    gnome-extensions disable blur-my-shell@aunetx

Pour voir les applis en arrière-plan à côté de la pomme, il faut l'extension AppIndicator :

    sudo dnf install gnome-shell-extension-appindicator

`./barre.sh` la règle : icônes à gauche, à leur taille normale.

Ferme ensuite ta session, reconnecte-toi et relance `./install.sh`.

## Revenir en arrière

    ./uninstall.sh

Le script remet le thème, le mode clair ou sombre, la place des boutons et le
fichier `~/.config/gtk-4.0/gtk.css` que tu avais avant, ainsi que les réglages de Blur my Shell, les icônes, les curseurs et les polices.
Il range ce qu'il retire dans `~/.local/state/cupertino-theme/retire` au lieu de l'effacer. Tes autres thèmes ne sont pas touchés.

## Modifier

| Pour changer | Fichier |
| --- | --- |
| Barre du haut, menus, dock, notifications | `src/gnome-shell.scss` (réglages en haut du fichier) |
| Applis récentes | `src/gtk-4.0.css` |
| Flou des fenêtres (GNOME 51) | `src/gtk-4.0-flou.css` |
| Applis plus anciennes | `src/gtk-3.0.scss` |
| Pomme de la barre | `src/assets/` |

Ensuite : `./build.sh && ./install.sh` (`build.sh` demande `sudo dnf install sassc`).

## Aller plus loin

- **Régler le verre** : teinte des menus, du dock et de la vue d'ensemble avec `$verre-menu`, `$verre-dock` et `$verre-vue`, en haut de `src/gnome-shell.scss`. Force du flou avec `FORCE`, dans `extensions/cupertino/images.js`.
- **Barre du haut** : plus sombre ou plus claire avec `$verre-barre`, au même endroit.
- **Garder Blur my Shell** : `./flou.sh sombre` (ou `clair`) lui donne le même style.
- **VS Code et ses dérivés** : `./editeurs.py` active leur barre de titre native. `./editeurs.py annuler` remet leur barre d'origine.
- **Spotify (Flatpak)** : `./spotify.sh` remplace sa barre bleue par celle du thème, en le lançant avec X11. `./spotify.sh annuler` revient en arrière.
- **Barre de titre** : son épaisseur est `min-height`, sous `default-decoration` dans `src/gtk-3.0.scss` et `src/gtk-4.0.css`.
- **Économie d'énergie** : les fonds opaques sont `$solid`, `$solid-dock` et `$solid-bar`, en haut de `src/gnome-shell.scss`.
- **Dock toujours visible** : extension Dash to Dock. Le thème prévoit son style.
- **Applis Flatpak** : `./flatpak.sh` leur permet de lire le thème. `./flatpak.sh annuler` retire cette autorisation.

## Limites connues

- Avec un affichage agrandi (125 %, 150 %...), Spotify peut être un peu moins net, car il passe par X11.
- Le flou des fenêtres demande GNOME 51. Avant, elles restent opaques.
- Les couleurs GTK4 sombres demandent GNOME 49 ou plus récent.
- Une appli dont le raccourci donne le chemin complet de son icône (souvent une AppImage) garde son icône.
