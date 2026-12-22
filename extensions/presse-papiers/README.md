# Presse-papiers

Garde l'historique de ce que tu copies : textes, images et fichiers.

![Aperçu avec des éléments fictifs](apercu.jpg)

- **Ouvrir :** `Super` + `Maj` + `V`, ou un clic sur l'icône dans la barre du haut.
- **Reprendre un élément :** clique dessus, puis colle-le où tu veux avec `Ctrl` + `V`.
- **Chercher :** tape directement. Les accents et les majuscules ne comptent pas, et le nom de l'appli marche aussi.
- **Épingler :** l'épingle garde un élément pour de bon, même après un redémarrage.
- **Mettre en pause :** plus rien n'est enregistré jusqu'à « Reprendre ». L'icône de la barre s'estompe.

Au clavier : `Entrée` prend le premier résultat, les flèches parcourent la liste, `Suppr` supprime la ligne choisie.

## Mots de passe

| Cas | Ce qui se passe |
| --- | --- |
| Copie marquée comme mot de passe (KeePassXC, appli Bitwarden, gestionnaire de Firefox) | Jamais enregistrée |
| Copie depuis un gestionnaire de mots de passe connu | Jamais enregistrée |
| Texte qui ressemble à un mot de passe généré ou à une clé d'accès | Masqué par des points, jamais écrit sur le disque, oublié après 1 minute |
| Presse-papiers vidé par une appli dans les 6 minutes | La dernière copie est oubliée |

L'extension d'un gestionnaire de mots de passe dans le navigateur ne marque pas ses copies : seules les deux dernières
lignes s'appliquent. Un mot de passe simple, comme un mot suivi de chiffres, ou une suite de mots n'est pas reconnu.
Active alors l'effacement automatique du presse-papiers dans ton gestionnaire, ou mets l'historique en pause.

Épingler un élément masqué l'affiche et l'enregistre en clair.

## Où c'est gardé

- **Récents :** en mémoire vive (`/run/user`), effacés quand tu fermes ta session. Au plus 100 éléments et 100 Mo d'images.
- **Épinglés :** dans `~/.local/share/presse-papiers`, lisibles seulement par ton compte.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer presse-papiers
```

La première fois, ferme ta session et reconnecte-toi.

## Régler

Utiliser `Super` + `V`, que GNOME réserve aux notifications (elles gardent `Super` + `M`) :

```bash
gsettings set org.gnome.shell.keybindings toggle-message-tray "['<Super>m']"
gsettings --schemadir extensions/presse-papiers/schemas set org.gnome.shell.extensions.presse-papiers raccourci "['<Super>v']"
```

Voir la liste des applis jamais enregistrées, puis la changer avec `set` :

```bash
gsettings --schemadir extensions/presse-papiers/schemas get org.gnome.shell.extensions.presse-papiers applis-exclues
```

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, icône et raccourci |
| `ecoute.js` | Lit ce qui est copié et remet un élément dans le presse-papiers |
| `secrets.js` | Reconnaît les mots de passe |
| `historique.js` | La liste, les limites et les épingles |
| `stockage.js` | Écrit la liste et les images |
| `panneau.js` | Le panneau |
| `stylesheet.css` | Les tailles et les couleurs |
| `schemas/` | Les réglages enregistrés |

## Limites

- Un texte repris perd sa mise en forme (gras, liens).
- Des fichiers coupés puis repris dans l'historique sont copiés, pas déplacés.
- Un texte de plus d'un million de caractères ou une image de plus de 25 Mo n'est pas gardé.

## Retirer

```bash
./outils/extension.sh retirer presse-papiers
rm -r ~/.local/share/presse-papiers    # supprime aussi les éléments épinglés
```
