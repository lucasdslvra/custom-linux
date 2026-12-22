# Recherche

Une barre au centre de l'écran, façon Spotlight, pour trouver et ouvrir ce que tu veux sans la souris.

![Aperçu avec des fichiers fictifs](apercu.jpg)

`Super` + `Espace` l'ouvre et la ferme. Tape directement :

| Tu cherches | Exemple | `Entrée` | `Ctrl` + `Entrée` |
| --- | --- | --- | --- |
| Une appli | `fire`, ou ses initiales : `vsc` | L'ouvre, ou y revient si elle est déjà lancée | Ouvre une nouvelle fenêtre |
| Un projet | `boutique` | L'ouvre dans ton éditeur | Ouvre son dossier |
| Un fichier ou un dossier | `budget`, `ecole budget` | L'ouvre | Le montre dans son dossier |
| Un calcul | `128,50 * 3 + 20%` | Copie le résultat | |

Les flèches ou `Tab` changent de résultat. `Échap` ou un clic à côté ferme la barre. Les accents et les majuscules
ne comptent pas.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer recherche
```

La première fois, ferme ta session et reconnecte-toi.

GNOME utilise aussi `Super` + `Espace` pour changer de clavier. Si tu en as plusieurs, `Super` + `Maj` + `Espace`
continue de le faire.

## Ce qui est cherché

- **Fichiers :** les noms, pas le contenu, dans tout ton dossier personnel. Les fichiers récents remontent.
- **Projets :** les dossiers avec un dépôt git, ou un fichier comme `package.json`, `pyproject.toml` ou `Cargo.toml`.
- **Ignorés :** les fichiers cachés, `node_modules` et les autres dossiers fabriqués par les outils, les clés USB et
  les disques réseau.
- **Calculs :** `+ - * / ^ %`, les parenthèses, `racine`, `sin`, `cos`, `tan` (en radians), `ln`, `log`, `pi`.
  `150 + 20%` donne 180 et `20% de 150` donne 30.

La toute première recherche parcourt ton dossier personnel, ce qui peut prendre quelques secondes. Ensuite, seuls les
dossiers modifiés sont relus à l'ouverture. La liste des noms est gardée dans `~/.cache/recherche`, lisible seulement par
ton compte. Rien ne part sur Internet.

## Régler

Les commandes se lancent depuis la racine du dépôt.

Changer le raccourci :

```bash
gsettings --schemadir extensions/recherche/schemas set org.gnome.shell.extensions.recherche raccourci "['<Control><Alt>space']"
```

Choisir l'éditeur des projets (sinon, c'est celui que tu utilises le plus) :

```bash
gsettings --schemadir extensions/recherche/schemas set org.gnome.shell.extensions.recherche editeur "code.desktop"
```

Ne pas chercher dans certains dossiers, par nom ou par chemin :

```bash
gsettings --schemadir extensions/recherche/schemas set org.gnome.shell.extensions.recherche dossiers-ignores "['Archives', '~/Documents/Privé']"
```

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, raccourci |
| `barre.js` | La barre, les résultats et ce que fait chaque touche |
| `applis.js` | Trouve les applis et l'éditeur |
| `fichiers.py` | Trouve les fichiers et les projets, dans un programme à part |
| `fichiers.js` | Fait le lien entre la barre et `fichiers.py` |
| `calcul.js` | Fait les calculs |
| `texte.js` | Retire les accents et les majuscules |
| `stylesheet.css` | Les tailles et les couleurs |
| `schemas/` | Les réglages enregistrés |

## Retirer

```bash
./outils/extension.sh retirer recherche
rm -r ~/.cache/recherche    # supprime aussi la liste des noms de fichiers
```
