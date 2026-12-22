# Espaces de travail

Enregistre un groupe de fenêtres, puis le rouvre d'un clic : chaque appli revient sur son écran, à sa place et à sa taille.

![Aperçu avec des fenêtres fictives](apercu.jpg)

## Utiliser

1. Ouvre tes applis et place les fenêtres comme tu les aimes.
2. Clique sur l'icône en forme de fenêtres dans la barre du haut, puis sur **Enregistrer les fenêtres ouvertes**.
3. Donne un nom. Clique sur une fenêtre de la liste pour ne pas la garder.

Ensuite, un clic sur le nom de l'espace rouvre tout. Les applis déjà ouvertes sont reprises et remises en place,
celles qui manquent sont lancées. Si une appli ne s'ouvre pas, une notification te dit laquelle.

| Élément | Effet |
| --- | --- |
| Crayon | Renomme l'espace, retire une fenêtre ou supprime l'espace |
| **Reprendre les fenêtres ouvertes** | Dans la fiche d'un espace, remplace sa liste par les fenêtres du moment |
| **Réduire les autres fenêtres** | À l'ouverture d'un espace, réduit les fenêtres qui n'en font pas partie |

L'extension retient l'écran, la position, la taille, le bureau, l'ordre des fenêtres, et si une fenêtre est agrandie,
en plein écran ou réduite. « Bureau 2 » désigne ici le deuxième espace de travail de GNOME.

Sur un écran d'une autre taille, les proportions sont gardées. Si un écran externe est absent, ses fenêtres vont sur
un autre écran externe, sinon sur l'écran principal.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer espaces
```

La première fois, ferme ta session et reconnecte-toi.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, prévient si une appli manque |
| `panneau.js` | La liste des espaces et la fiche pour les modifier |
| `releve.js` | Décrit les fenêtres ouvertes et reconnaît les écrans |
| `ouverture.js` | Lance les applis et attribue chaque fenêtre à sa place |
| `placement.js` | Déplace et redimensionne une fenêtre |
| `stockage.js` | Enregistre les espaces |

Les espaces sont dans `~/.local/share/espaces/espaces.json`, que toi seul peux lire. Ce fichier contient les titres
des fenêtres, donc parfois le nom d'un document ou d'une page.

## Limites

- L'extension rouvre les applis, pas leur contenu. VS Code ou Firefox ne retrouvent leur projet ou leurs onglets que
  s'ils sont réglés pour reprendre la session précédente. Un terminal s'ouvre dans son dossier de départ.
- Deux fenêtres d'une même appli sont reconnues à leur titre. Si les titres ont trop changé, elles peuvent être inversées.
- Une appli lancée sans raccourci dans le menu des applis ne peut pas être enregistrée. La fiche l'indique.
- Une appli qui met plus d'une minute à s'ouvrir n'est plus placée.

## Retirer

```bash
./outils/extension.sh retirer espaces
```

Tes espaces restent enregistrés. Pour les effacer aussi : `rm -r ~/.local/share/espaces`.
