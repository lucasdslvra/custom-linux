# Batterie ThinkPad

Limite la charge pour ménager la batterie, la charge à fond quand tu en as besoin, et montre son état.

![À gauche une limite à 80 %, à droite une charge complète en cours](apercu.jpg)

Un bouton « Batterie » s'ajoute aux réglages rapides, le menu en haut à droite de l'écran. Il est bleu quand une
limite est active. Rien ne s'ajoute dans la barre, où GNOME montre déjà la batterie. Pour y voir les watts en
permanence, utilise [moniteur](../moniteur/README.md).

## Utiliser

Clique sur la flèche du bouton pour ouvrir le menu :

| Élément | Effet |
| --- | --- |
| **60 %**, **80 %**, **100 %** | Limites toutes prêtes. 100 % enlève la limite |
| **Reprend sous**, **S'arrête à** | Tes propres seuils, de 5 en 5 |
| **Charge complète** | Charge à 100 % une seule fois. La limite revient toute seule une fois la batterie pleine, avec une notification |
| **Consommation** ou **Charge** | Puissance qui sort de la batterie, ou qui y entre |
| **Usure** | Part de la capacité perdue depuis l'état neuf |

Un clic sur le bouton lui-même lance la charge complète, et un autre remet la limite.

Avec « Reprend sous 75 % » et « S'arrête à 80 % », la batterie s'arrête à 80 %, puis attend de descendre sous 75 %
pour se recharger. Un PC branché à 78 % ne charge donc pas : c'est normal.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer batterie-thinkpad
```

Le mot de passe est demandé une fois, pour les deux fichiers du système. Ferme ensuite ta session et reconnecte-toi.
Au départ, l'extension garde la limite déjà réglée sur le PC.

Pour vérifier que Linux sait limiter la charge de ta batterie, cette commande doit afficher un nombre :

```bash
cat /sys/class/power_supply/BAT0/charge_control_end_threshold
```

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, choisit quand lire la batterie |
| `batterie.js` | Lit le niveau, les watts et l'usure |
| `limite.js` | Applique la limite, et la remet après une charge complète ou un redémarrage |
| `tuile.js` | Le bouton et son menu |
| `schemas/` | Les valeurs gardées en mémoire |
| `systeme/batterie-thinkpad` | Écrit les seuils, copié dans `/usr/local/bin` |
| `systeme/io.github.lucasdslvra.batterie-thinkpad.policy` | Règle polkit : permet de changer la limite sans mot de passe, copiée dans `/usr/share/polkit-1/actions` |
| `systeme.sh` | Pose ou retire ces deux derniers fichiers |

## Limites

- Branché et charge en pause, la consommation affiche « – » : le courant vient du secteur, la batterie ne le mesure pas.
- Une limite plus basse que le niveau actuel ne vide pas la batterie : elle descend quand tu débranches.
- « Préserver la santé de la batterie », dans les Paramètres de GNOME, utilise ses propres seuils. Si tu le changes
  là-bas, l'extension suit.
- Si TLP est installé et règle aussi la charge, choisis l'un des deux.
- Avec deux batteries, la limite s'applique aux deux, mais le menu ne montre que la première.
- Si la batterie est pleine pendant que l'écran est verrouillé, la limite revient au déverrouillage.

## Retirer

```bash
./outils/extension.sh retirer batterie-thinkpad
```

La limite est enlevée en même temps : la batterie se recharge de nouveau jusqu'à 100 %.
