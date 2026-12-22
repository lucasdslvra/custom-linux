# Capture

Copie le texte d'une image, relève une couleur et épingle une capture au-dessus des fenêtres.

![La loupe, une capture épinglée et le menu, avec un contenu fictif](apercu.jpg)

| Outil | Raccourci | Ce qu'il fait |
| --- | --- | --- |
| **Copier le texte** | `Super` + `Maj` + `T` | Entoure une zone : son texte arrive dans le presse-papiers |
| **Relever une couleur** | `Super` + `Maj` + `C` | Une loupe suit la souris, un clic copie la couleur |
| **Épingler** | `Super` + `Maj` + `E` | Entoure une zone : elle reste affichée par-dessus tout |

Les trois outils sont aussi dans l'icône de la barre du haut, et dans l'outil de capture de GNOME (`Impr. écran`),
où ils s'appliquent à la zone, à l'écran ou à la fenêtre choisie.

L'écran est figé pendant que tu choisis : tu peux donc viser un menu ouvert ou une vidéo. `Échap` annule.

## Texte

La lecture se fait sur ton PC avec Tesseract, rien n'est envoyé sur Internet. Elle connaît le français et l'anglais.
Une notification montre le début du texte copié.

## Couleur

- Les flèches du clavier déplacent la loupe d'un pixel, ou de dix avec `Maj`. `Entrée` choisit.
- Le menu garde les 8 dernières couleurs : un clic sur l'une d'elles la copie de nouveau.
- `HEX`, `RGB` et `HSL`, dans le menu, changent l'écriture copiée : `#3a7bd5`, `rgb(58, 123, 213)` ou `hsl(215, 65%, 53%)`.

## Épingles

- **Déplacer :** glisse la capture.
- **Agrandir ou réduire :** molette de la souris.
- **Boutons au survol :** copier l'image, copier son texte, fermer.
- **Tout fermer :** dans le menu de la barre.

Elles sont cachées dans la vue Activités, reviennent après le verrouillage de l'écran et disparaissent quand tu fermes
ta session. Elles apparaissent aussi dans tes captures et tes partages d'écran.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer capture
```

La commande demande ton mot de passe si Tesseract manque, pour l'installer. La première fois, ferme ta session et
reconnecte-toi.

## Régler

Changer un raccourci (`raccourci-texte`, `raccourci-couleur` ou `raccourci-epingle`) :

```bash
gsettings --schemadir extensions/capture/schemas set org.gnome.shell.extensions.capture raccourci-texte "['<Super><Shift>o']"
```

Ajouter une langue, ici l'espagnol :

```bash
sudo dnf install tesseract-langpack-spa
gsettings --schemadir extensions/capture/schemas set org.gnome.shell.extensions.capture langues "['fra', 'eng', 'spa']"
```

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, relie les outils au presse-papiers |
| `selection.js` | L'écran figé : choix d'une zone et loupe |
| `image.js` | Prend l'image de l'écran et la découpe |
| `texte.js` | Lit le texte avec Tesseract |
| `couleur.js` | Écrit une couleur en HEX, RGB ou HSL |
| `epingles.js` | Les captures épinglées |
| `capture-gnome.js` | Ajoute les boutons à l'outil de capture de GNOME |
| `menu.js` | L'icône de la barre et son menu |
| `systeme.sh` | Installe Tesseract |
| `stylesheet.css` | Les tailles et les couleurs |
| `schemas/` | Les réglages enregistrés |

## Limites

- Le texte est bien lu quand il est net. L'écriture à la main et les polices décoratives passent mal.
- Dans du code, les espaces en début de ligne sont perdus et quelques symboles peuvent changer : relis avant d'utiliser.

## Retirer

```bash
./outils/extension.sh retirer capture
```
