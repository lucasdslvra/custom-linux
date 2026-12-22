# Spotify

Affiche ce que tu écoutes à côté de la date et de l'heure, et un panneau complet dans les notifications.

![Aperçu avec un titre fictif](apercu.jpg)

- **Barre du haut :** la pochette en petit, le titre et l'artiste. En pause, le texte s'estompe.
  Rien ne s'affiche quand Spotify est fermé.
- **Panneau :** la pochette, le titre, les boutons précédent, pause et suivant, et la barre de lecture.
  Il s'ouvre d'un clic sur le titre ou sur l'heure.
- **Barre de lecture :** clique, fais glisser ou utilise la molette pour avancer dans le morceau.
- **Clic sur la pochette :** ouvre Spotify.

Avec l'extension [dynamic-island](../dynamic-island/README.md), le titre passe dans la pastille et disparaît d'ici.
Le panneau, lui, reste.

Le panneau remplace la petite carte que GNOME affiche pour Spotify. Les autres lecteurs gardent la leur.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer spotify
```

La première fois, ferme ta session et reconnecte-toi.

Il faut l'application Spotify (paquet, Flatpak ou Snap). Spotify dans un navigateur n'est pas pris en compte.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `lecteur.js` | Parle à Spotify : titre, position, commandes |
| `pochette.js` | Télécharge la pochette et en tire le fond flou du panneau |
| `titre.js` | Le titre à côté de l'heure |
| `panneau.js` | Le panneau dans les notifications |
| `stylesheet.css` | Les tailles et les couleurs |

## Régler

Dans `stylesheet.css` :

- `.spotify-titre-texte` : `max-width` est la largeur maximale du titre dans la barre.
- `.spotify-contenu` : `background-color` assombrit plus ou moins le fond du panneau.

## Limites

- Sur l'écran verrouillé, c'est la carte de GNOME qui s'affiche.
- Une très ancienne version de Spotify, qui ne donne pas la position, affiche une position estimée.

## Retirer

```bash
./outils/extension.sh retirer spotify
```
