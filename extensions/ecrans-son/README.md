# Écrans et son

Change la disposition des écrans et la sortie audio depuis la barre du haut. Pratique avec une station d'accueil.

![Aperçu avec un écran fictif](apercu.jpg)

- **Écrans :** PC seul, étendu, dupliqué ou écran externe seul. En étendu, tu choisis aussi le côté de l'écran externe
  et l'écran principal.
- **Mes dispositions :** enregistre tes écrans et ta sortie audio sous un nom, par exemple « Bureau ». Un clic remet
  les deux. Enregistrer avec un nom déjà pris remplace l'ancienne disposition.
- **Sortie audio :** haut-parleurs, casque, écran, Bluetooth. La coche montre celle qui est utilisée.

L'étendu retrouve la dernière place, la définition et l'échelle de chaque écran.

## Si l'écran devient noir

Attends 20 secondes : sans réponse, l'ancienne disposition revient toute seule. La touche Échap revient tout de suite.
C'est GNOME qui compte ce délai, donc il marche même si l'extension plante.

La question « Garder ? » s'affiche :

- la première fois que tu utilises une disposition ;
- à chaque fois que l'écran que tu regardes risque de s'éteindre, par exemple du PC vers l'écran externe seul.

Les autres changements se font sans question.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer ecrans-son
```

La première fois, ferme ta session et reconnecte-toi.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, relie le panneau aux écrans et au son |
| `ecrans.js` | Lit et applique les dispositions, avec retour automatique |
| `dispositions.js` | Calcule la place, la définition et l'échelle de chaque écran |
| `confirmation.js` | La question « Garder ? » et son compte à rebours |
| `son.js` | Les sorties audio |
| `panneau.js` | Le panneau |

## Limites

- « Dupliqué » demande une définition que tous les écrans acceptent. Sinon, le bouton est grisé.
- PC fermé, son écran ne peut pas s'allumer : les choix qui l'utilisent sont grisés.
- Une disposition est grisée tant que ses écrans ne sont pas branchés.
- Brancher la station n'applique rien tout seul : GNOME remet la dernière disposition gardée avec ces écrans.
- Pour la définition, l'échelle ou la rotation, passe par Paramètres, puis Écrans. L'extension les reprend ensuite.

## Retirer

```bash
./outils/extension.sh retirer ecrans-son
```
