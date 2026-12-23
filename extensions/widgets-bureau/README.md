# Widgets de bureau

Pose la météo, l'agenda et les batteries sur le fond d'écran, comme sur Mac.

![Aperçu en mode sombre et en mode clair, avec des données fictives](apercu.jpg)

- **Météo :** le temps qu'il fait, le maximum et le minimum du jour, et les six prochaines heures. La carte prend la
  couleur du ciel. Un clic ouvre l'appli Météo de GNOME si elle est installée, sinon les réglages.
- **Agenda :** la date et tes deux prochains rendez-vous d'aujourd'hui ou de demain. Un clic ouvre l'appli Agenda.
- **Batteries :** le PC, et jusqu'à trois appareils sans fil (souris, casque...). L'anneau passe au rouge à 20 %.
  Un clic ouvre les réglages d'énergie.

Pour déplacer un widget, fais-le glisser : il se range sur une grille et garde sa place. Un clic droit permet de le
retirer, de tout remettre en place ou d'ouvrir les réglages.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer widgets-bureau
```

La première fois, ferme ta session et reconnecte-toi. Clique ensuite sur le widget Météo pour choisir ta ville.

L'agenda reprend la liste de l'extension [rendez-vous](../rendez-vous/README.md), qui doit être active. Le verre
flouté vient de l'extension [cupertino](../cupertino/README.md) ; sans elle, les cartes ont un fond uni.

## Régler

Clic droit sur un widget, puis **Réglages des widgets** : choix des widgets affichés et de la ville.

Les prévisions viennent d'[Open-Meteo.com](https://open-meteo.com/) (licence CC BY 4.0), sans compte ni clé. Seule la
position de la ville choisie est envoyée.

## Consommation

- La météo est téléchargée toutes les 30 minutes au plus, et gardée sur le disque pour les redémarrages.
- L'agenda ne relit pas les calendriers, et les batteries n'attendent que les annonces du système.
- Une carte n'est redessinée que si son contenu change. Le flou est celui que Cupertino a déjà en mémoire.
- Les cartes sont cachées tant qu'une fenêtre maximisée ou en plein écran les couvre.

Dans un essai avec GNOME 51, sans carte graphique et sans rien toucher pendant 6 secondes, les widgets n'ont fait
redessiner aucune image. Une fenêtre plus petite qui bouge juste au-dessus d'eux coûte plus cher à dessiner :
environ 16 ms de calcul par image au lieu de 8, toujours sans carte graphique.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `bureau.js` | Pose les cartes sous les fenêtres, les déplace et les cache quand elles sont couvertes |
| `meteo.js` | Télécharge les prévisions et dessine la carte |
| `agenda.js` | Choisit les deux rendez-vous à montrer |
| `batterie.js` | Suit les batteries avec UPower et dessine les anneaux |
| `elements.js` | Textes et boîtes communs aux cartes |
| `prefs.js` | La fenêtre de réglages et la recherche de ville |

## Limites

- Les widgets restent sur l'écran principal, et ne se voient pas dans la vue d'ensemble.
- Sans réseau, la météo continue avec les dernières prévisions reçues, pendant deux à trois jours.
- Une souris ou un casque n'apparaît que s'il donne son niveau de batterie à Linux.

## Retirer

```bash
./outils/extension.sh retirer widgets-bureau
```
