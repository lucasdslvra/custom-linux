# Custom Linux

Mon Fedora personnalisé : mon thème GNOME et mes extensions, rangés au même endroit.

![Aperçu du thème Cupertino](themes/cupertino/apercu.jpg)

## Contenu

| Élément | À quoi ça sert | Guide |
| --- | --- | --- |
| **Cupertino** (thème) | Donne à GNOME le style de macOS Tahoe : verre flouté, fenêtres arrondies, icônes, curseurs et polices | [themes/cupertino](themes/cupertino/README.md) |
| **Extensions** | Mes extensions GNOME Shell : `airdrop` échange des fichiers avec ton téléphone, `batterie-thinkpad` limite la charge de la batterie et montre son usure, `capture` copie le texte d'une image, relève une couleur et épingle une capture, `cupertino` complète le thème, `dynamic-island` réunit la musique, le volume, la charge et les minuteurs dans une pastille autour de l'heure, `ecrans-son` change la disposition des écrans et la sortie audio, `espaces` rouvre un groupe d'applis, chacune à sa place, `fenetres-en-grille` place les fenêtres depuis le bouton vert, `github` montre tes PR, les tests qui échouent et tes notifications, `moniteur` surveille les composants du PC, `panneau-dev` montre et arrête les serveurs locaux et les conteneurs, `presse-papiers` garde l'historique des copies, `projets-recents` ouvre un projet dans son éditeur avec un terminal, `recherche` ouvre applis, projets et fichiers façon Spotlight, `rendez-vous` montre ta prochaine réunion et la rejoint d'un clic, `selecteur` remplace `Alt` + `Tab` par de grandes icônes façon Mac, `spotify` affiche la musique en cours, `thinkpad-morse` fait clignoter le logo ThinkPad en morse, `widgets-bureau` pose la météo, l'agenda et les batteries sur le fond d'écran | [extensions](extensions/README.md) |
| **Coup d'œil** | `Espace` sur un fichier dans Fichiers pour le voir sans l'ouvrir, y compris les dossiers, les archives et le Markdown | [applis/coup-d-oeil](applis/coup-d-oeil/README.md) |
| **Outils** | Créer, installer et retirer une extension | [voir plus bas](#outils) |

```
custom-linux/
├── themes/
│   └── cupertino/          le thème, ses sources et ses scripts
├── applis/                 des ajouts aux applis de GNOME, comme Fichiers
│   └── coup-d-oeil/        l'aperçu avec Espace
├── extensions/             une extension par dossier
└── outils/
    ├── extension.sh        créer, installer ou retirer une extension
    └── modele-extension/   base copiée pour chaque nouvelle extension
```

## Récupérer le dépôt

```bash
git clone https://github.com/lucasdslvra/custom-linux.git
cd custom-linux
```

Garde ce dossier : les extensions installées pointent vers lui. Si tu le déplaces, relance
`./outils/extension.sh installer NOM` pour chacune, puis ferme ta session et reconnecte-toi.

## Installer le thème

1. Installe ce dont il a besoin :

   ```bash
   sudo dnf install gnome-shell-extension-user-theme gnome-shell-extension-appindicator 7zip
   ```

2. Si tu utilises Blur my Shell, coupe-la : le thème a son propre flou, bien plus léger.
3. Ferme ta session et reconnecte-toi.
4. Lance l'installation :

   ```bash
   ./themes/cupertino/tout-installer.sh sombre    # ou : clair
   ```

5. Ferme ta session et reconnecte-toi une dernière fois, pour démarrer l'extension Cupertino.

Pour revenir en arrière : `./themes/cupertino/uninstall.sh`.

Le [guide du thème](themes/cupertino/README.md) explique chaque script, les réglages et les limites.

## Installer une extension

```bash
./outils/extension.sh installer NOM
```

`NOM` est le nom du dossier dans `extensions/`. La première fois, ferme ta session et reconnecte-toi :
l'extension démarre toute seule.

## Installer Coup d'œil

```bash
./applis/coup-d-oeil/install.sh
```

Pas besoin de fermer ta session. Le [guide de Coup d'œil](applis/coup-d-oeil/README.md) liste ses touches et ses limites.

## Outils

| Commande | Effet |
| --- | --- |
| `./outils/extension.sh liste` | Affiche les extensions du dépôt |
| `./outils/extension.sh creer NOM "Titre" "Description"` | Crée `extensions/NOM` à partir du modèle |
| `./outils/extension.sh installer NOM` | Relie l'extension à GNOME et l'active |
| `./outils/extension.sh retirer NOM` | Désactive l'extension sans toucher au dépôt |

## Ajouter quelque chose

- **Une extension :** `./outils/extension.sh creer NOM ...`, puis une ligne dans le tableau de [extensions/README.md](extensions/README.md).
- **Un ajout à une appli :** un dossier dans `applis/` avec son propre `README.md`, puis une ligne dans le tableau Contenu.
- **Un thème :** un dossier dans `themes/` avec son propre `README.md`, puis une ligne dans le tableau Contenu.
