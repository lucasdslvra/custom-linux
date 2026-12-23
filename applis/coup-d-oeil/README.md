# Coup d'œil

`Espace` sur un fichier dans Fichiers pour le voir sans l'ouvrir, comme Coup d'œil (Quick Look) sur Mac.

![Un dossier, une archive et un fichier Markdown, avec un contenu fictif](apercu.jpg)

GNOME a déjà un outil pour ça, Sushi. Ce dossier l'installe et lui ajoute les aperçus qui lui manquent :

| Fichier | Sushi seul | Avec ce dossier |
| --- | --- | --- |
| Image, PDF, code, son, vidéo, page web, police | Aperçu complet | Pareil |
| Word, Excel, PowerPoint | Aperçu si LibreOffice est installé | Pareil |
| **Dossier** | Une icône et une taille | Son contenu, avec ses sous-dossiers à déplier |
| **Archive** (zip, tar, 7z, rar, iso, rpm) | Une icône et une taille | La liste de ses fichiers, sans rien extraire |
| **Markdown** | Le texte brut | La page mise en forme, avec tableaux et images |

La fenêtre suit le thème Cupertino et le mode clair ou sombre.

## Touches

| Touche | Effet |
| --- | --- |
| `Espace` | Ouvre et ferme l'aperçu |
| Flèches | Passe au fichier voisin, sans fermer |
| `O` | Ouvre le fichier dans son appli |
| `F2` / `Suppr` | Renomme / met à la corbeille |
| `Échap` | Ferme |

Dans un dossier ou une archive, un clic sur un sous-dossier le déplie.

## Installer

Il faut GNOME 51. Depuis la racine du dépôt :

```bash
./applis/coup-d-oeil/install.sh
```

La commande demande ton mot de passe s'il manque `sushi`, `bsdtar` (lit les archives) ou `webkitgtk6.0` (affiche le
Markdown). Pas besoin de fermer ta session.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `modules/dossier.js` | L'aperçu d'un dossier |
| `modules/archive.js` | L'aperçu d'une archive |
| `modules/markdown.js` | L'aperçu d'un fichier Markdown |
| `modules/coup-d-oeil/arbre.js` | La liste à déplier, commune aux dossiers et aux archives |
| `modules/coup-d-oeil/markdown.css` | Le style du Markdown |
| `modules/coup-d-oeil/marked.esm.js` | [marked](https://github.com/markedjs/marked) 18.4.4 (licence MIT), qui lit le Markdown |
| `install.sh`, `uninstall.sh` | Relient ou retirent les modules dans `~/.local/share/sushi/plugins-1` |

Après une modification, `pkill -f NautilusPreviewer` suffit : le prochain aperçu reprend le nouveau code.

## Limites

- L'aperçu marche dans Fichiers, pas sur le bureau ni dans les fenêtres « Ouvrir un fichier ».
- Les fichiers cachés d'un dossier ne sont pas listés, mais ils comptent dans sa taille.
- Une archive s'arrête à ses 5 000 premiers fichiers. Son contenu ne peut pas être ouvert depuis l'aperçu.
- Dans le Markdown, les images venues d'Internet ne s'affichent pas et aucun script ne tourne. Un lien web s'ouvre dans
  le navigateur, un lien vers un autre fichier ne fait rien.

## Retirer

```bash
./applis/coup-d-oeil/uninstall.sh
```
