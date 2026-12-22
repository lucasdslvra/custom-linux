# Projets récents

Ouvre un projet dans son éditeur, avec un terminal dans son dossier, en un clic.

![Aperçu avec des projets fictifs](apercu.jpg)

Clique sur le dossier dans la barre du haut, ou appuie sur **Super + Maj + P**. Tape quelques lettres pour
filtrer, puis **Entrée** ouvre le premier projet de la liste.

L'icône à gauche d'un projet est celle de l'éditeur qui va s'ouvrir : le dernier que tu as utilisé pour ce projet.
Si le terminal ou l'éditeur est déjà ouvert sur le projet, l'extension y revient au lieu d'en ouvrir un autre.

## Boutons

Ils apparaissent au survol. Au clavier, les flèches haut et bas changent de projet, gauche et droite vont aux boutons.

| Bouton | Effet |
| --- | --- |
| Terminal | Ouvre seulement le terminal |
| Dossier | Ouvre le dossier dans Fichiers |
| Épingle | Garde le projet en haut de la liste |

## D'où viennent les projets

- **Des éditeurs :** VS Code et ses dérivés (VSCodium, Cursor, Windsurf, Antigravity…), Zed et les éditeurs JetBrains.
- **De Git :** tous les dépôts de ton dossier personnel, jusqu'à 4 dossiers de profondeur.

La liste se met à jour à chaque ouverture. Les projets supprimés du disque disparaissent tout seuls.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer projets-recents
```

La première fois, ferme ta session et reconnecte-toi.

## Réglages

La roue dentée, à côté de la recherche, permet de choisir :

- un éditeur unique pour tous les projets ;
- le terminal, ou de ne pas en ouvrir ;
- le raccourci clavier.

Sans réglage, le terminal est celui de tes favoris, sinon Ptyxis. Terminaux reconnus : Ptyxis, Console,
GNOME Terminal, Ghostty, Kitty, Alacritty, WezTerm, Foot, Konsole et Tilix.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, relie les morceaux |
| `projets.py` | Cherche les projets, dans un programme à part pour ne pas bloquer GNOME |
| `liste.js` | Lit `projets.py`, ajoute les épingles et les dates d'ouverture |
| `applis.js` | Trouve les éditeurs et les terminaux installés |
| `lanceur.js` | Ouvre l'éditeur, le terminal et le dossier |
| `panneau.js` | Le panneau, la recherche et les lignes |
| `prefs.js` | La page de réglages |

Pour un autre terminal, ajoute sa commande à la liste `TERMINAUX` de `applis.js`.

## Limites

- Les projets distants (SSH, conteneurs) n'apparaissent pas.
- Un terminal que tu as ouvert toi-même n'est pas reconnu : l'extension en ouvre un autre.
- Zed peut ouvrir le projet dans sa fenêtre existante, selon son réglage `cli_default_open_behavior`.

## Retirer

```bash
./outils/extension.sh retirer projets-recents
```
