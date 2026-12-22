# Moniteur

Surveille les composants du PC depuis la barre du haut.

Un clic ouvre un panneau : la liste des composants à gauche, et les infos de celui que tu choisis à droite,
avec une courbe des deux dernières minutes. Passe la souris sur la courbe pour lire une valeur précise.

| Composant | Ce qu'il montre |
| --- | --- |
| Processeur | Charge, température, fréquence, charge de chaque cœur |
| GPU | Charge, température, mémoire, fréquence, consommation, selon ce que donne le pilote |
| Mémoire | Utilisation, mémoire disponible, cache et swap |
| SSD, disque dur, clé USB | Espace utilisé, température, vitesse de lecture et d'écriture |
| Réseau | Réception, envoi, nom et signal du Wi-Fi, adresse IP |
| Batterie | Niveau, consommation, temps restant, santé, cycles de charge |
| Ventilateurs | Vitesse de chaque ventilateur et températures de tous les capteurs |

Seuls les composants présents dans le PC apparaissent.

## Choisir ce qui s'affiche dans la barre

Ouvre un composant, puis active les mesures voulues sous « Afficher dans la barre ». Au départ, la barre montre la charge
et la température du processeur. Si tu désactives tout, il reste une petite icône pour ouvrir le panneau.

Une température devient rouge à partir de 90 °C (75 °C pour un disque), et le niveau de la batterie à 15 % ou moins.

Pour revenir au réglage de départ :

```bash
gsettings --schemadir extensions/moniteur/schemas reset org.gnome.shell.extensions.moniteur barre
```

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer moniteur
```

Ferme ta session et reconnecte-toi. Rien d'autre à installer : tout est lu dans Linux, sans mot de passe.
Une carte NVIDIA a besoin de son pilote officiel, qui fournit `nvidia-smi`.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension |
| `composants.js` | Trouve les composants et lit leurs mesures |
| `fichiers.js` | Lit `/proc` et `/sys`, met en forme les valeurs |
| `moniteur.js` | Décide quoi lire et quand : toutes les secondes panneau ouvert, toutes les 2 secondes fermé |
| `barre.js` | Les mesures dans la barre du haut |
| `panneau.js` | La liste et la page de chaque composant |
| `graphique.js` | La courbe et les barres des cœurs |
| `schemas/` | Le réglage enregistré : les mesures de la barre |

## Limites

- Intel ne donne pas la charge de sa puce graphique : elle est calculée à partir de son temps de repos.
  Sa température est celle du processeur, car c'est la même puce.
- Une carte graphique en veille n'est pas réveillée : elle affiche « En veille » et quitte la barre pendant ce temps.
- Garder une carte NVIDIA dans la barre peut l'empêcher de se mettre en veille, donc user la batterie.
- La consommation du processeur n'est pas affichée : Linux la réserve à l'administrateur.

## Retirer

```bash
./outils/extension.sh retirer moniteur
```
