# Prochain rendez-vous

Affiche ta prochaine réunion dans la barre du haut, avec un bouton pour la rejoindre.

![Aperçu avec des rendez-vous fictifs](apercu.jpg)

- **Barre du haut :** l'heure, le nom et le temps restant du prochain rendez-vous des 12 heures à venir.
  Pendant une réunion, le temps qu'il lui reste.
- **Bouton Rejoindre :** apparaît 10 minutes avant une réunion en ligne et ouvre son lien dans le navigateur.
  Après un clic, il disparaît de la barre ; le panneau garde le sien.
- **Panneau :** un clic sur l'icône montre le rendez-vous en grand, puis ceux des sept prochains jours.
  La caméra rejoint la réunion de la ligne, et le bouton à côté de « Rejoindre » copie le lien.

Liens reconnus : Google Meet, Teams, Zoom, Webex, Whereby, Jitsi, Discord, Slack, FaceTime, GoTo, Visio et
Webinaire de l'État. Tout autre lien `https` marche s'il est écrit dans le champ « lieu ».

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer rendez-vous
```

La première fois, ferme ta session et reconnecte-toi.

## Relier ton calendrier

L'extension lit les calendriers cochés dans l'appli Agenda de GNOME. Rien n'est envoyé ailleurs.

| Ton calendrier | Comment le relier |
| --- | --- |
| Google | **Paramètres > Comptes en ligne > Google**, puis laisse « Agenda » coché |
| Nextcloud ou autre serveur CalDAV | **Paramètres > Comptes en ligne**, puis le type de compte |
| Microsoft 365 | `sudo dnf install evolution evolution-ews`, puis ajoute le compte dans l'appli Evolution |
| Lien `.ics` | Appli Agenda, menu des calendriers, puis l'ajout d'un calendrier par son adresse |

Le bouton **Relier un compte** du panneau ouvre directement les comptes en ligne. Il disparaît une fois un
calendrier en ligne relié.

Pour Microsoft 365, une entreprise ou une école peut bloquer les applis extérieures : il faut alors l'accord de
son service informatique.

## Régler

Le bouton **Réglages** du panneau permet de :

- cacher le nom du rendez-vous dans la barre, par exemple quand tu partages ton écran ;
- ne montrer dans la barre que les réunions en ligne ;
- choisir combien de minutes à l'avance le bouton Rejoindre apparaît.

Pour ignorer un calendrier, décoche-le dans l'appli Agenda.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `agenda.js` | Programme à part qui lit les calendriers de GNOME |
| `liens.js` | Trouve le lien de la réunion ; la liste `SERVICES` se complète facilement |
| `source.js` | Lance `agenda.js`, reçoit la liste et le relance s'il s'arrête |
| `horaires.js` | Choisit le rendez-vous à montrer et écrit les heures |
| `barre.js` | L'heure et le bouton dans la barre |
| `panneau.js` | Le panneau |
| `prefs.js` | La fenêtre de réglages |

## Limites

- GNOME ne synchronise les calendriers en ligne que de temps en temps. Ouvrir le panneau demande une mise à jour.
- Les réunions annulées, et celles que tu as refusées, ne sont pas montrées. Pour les refus, il faut que le
  calendrier donne ton adresse, ce que font Google et Microsoft en général.
- Les événements sur la journée entière restent dans le panneau.
- S'il manque la bibliothèque des calendriers : `sudo dnf install evolution-data-server`. Fedora l'installe
  normalement avec GNOME.

## Retirer

```bash
./outils/extension.sh retirer rendez-vous
```
