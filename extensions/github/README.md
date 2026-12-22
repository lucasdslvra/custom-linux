# GitHub

Tes pull requests (PR), les tests qui échouent et tes notifications GitHub, dans la barre du haut.

![Aperçu avec des projets fictifs](apercu.jpg)

Dans la barre, le nombre est celui des notifications non lues. Un point rouge veut dire que des tests échouent.
Un clic ouvre le panneau :

- **Tests en échec :** sur tes PR ouvertes, et sur la branche principale de tes dépôts.
- **Tes PR :** celles que tu as ouvertes, avec l'avis reçu, les conflits et l'état des tests.
- **À relire :** les PR où ton avis est demandé.
- **Notifications :** celles que tu n'as pas lues.

La couleur d'une PR donne l'état de ses tests : vert réussis, orange en cours, rouge en échec, sans couleur s'il n'y en a pas.

Clique sur une ligne pour ouvrir la page dans le navigateur. Ouvrir une notification la marque comme lue sur GitHub ;
le bouton ✓ fait la même chose sans l'ouvrir. Quand des tests se mettent à échouer, GNOME te prévient une fois.

## Installer

1. Installe `gh`, l'outil officiel de GitHub, et connecte ton compte :

   ```bash
   sudo dnf install gh
   gh auth login -h github.com -p https -w
   ```

2. Depuis la racine du dépôt :

   ```bash
   ./outils/extension.sh installer github
   ```

3. Ferme ta session et reconnecte-toi.

## Accès à ton compte

C'est `gh` qui garde l'accès à ton compte, dans le trousseau de GNOME. L'extension lui demande les infos,
sans jamais lire ni enregistrer ton jeton, et rien n'est écrit dans ce dépôt. Elle ne modifie qu'une chose
sur GitHub : l'état « lu » de tes notifications.

Pour savoir où l'accès est rangé : `gh auth status`. Pour le retirer du PC : `gh auth logout`.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, affiche la barre et les alertes |
| `suivi.js` | Décide quand interroger GitHub et repère les nouveaux échecs |
| `github.js` | Pose les questions à GitHub avec `gh` et range les réponses |
| `commandes.js` | Lance les commandes sans bloquer GNOME |
| `panneau.js` | Le panneau et ses lignes |
| `icons/` | Icônes [Octicons](https://github.com/primer/octicons) de GitHub, sous licence MIT |

## Limites

- Les infos sont relues toutes les 2 minutes, ou chaque minute quand un test tourne.
- Les tests de la branche principale sont suivis sur les 25 dépôts mis à jour en dernier, s'ils ont changé depuis moins
  de 30 jours. Les copies (forks) et les dépôts d'une organisation où tu n'es pas invité directement n'y sont pas.
- Un test annulé ne compte pas comme un échec.
- Au-delà de 50 notifications, la barre affiche `50+`.
- Seul github.com est pris en charge, avec le compte actif dans `gh`.

## Retirer

```bash
./outils/extension.sh retirer github
```
