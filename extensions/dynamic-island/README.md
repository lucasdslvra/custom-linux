# Dynamic Island

Une pastille noire autour de l'heure, comme sur iPhone. Elle réunit la musique, le volume, la charge et les minuteurs,
et s'ouvre en grand d'un clic.

![Aperçu avec un titre fictif](apercu.jpg)

| Ce qui se passe | Ce que montre la pastille |
| --- | --- |
| Musique (Spotify, navigateur, vidéo…) | La pochette, le titre et l'artiste, avec des ondes à la couleur de l'album |
| Volume, micro ou luminosité | Une barre et le pourcentage, à la place du grand indicateur de GNOME |
| PC branché ou débranché, batterie pleine ou faible | L'état et le pourcentage, pendant quelques secondes |
| Minuteur | Le temps restant, puis « Terminé » et une sonnerie |

Quand il n'y a rien à montrer, la pastille disparaît et l'heure reste comme avant.

## Utiliser

- **Ouvrir en grand :** clique à gauche ou à droite de l'heure, ou `Super` + `Maj` + `I`.
- **Notifications et calendrier :** clique sur l'heure, comme d'habitude.
- **Fermer :** `Échap`, ou un clic à côté.
- **Quand la pastille est cachée :** passe la souris sur l'heure, elle réapparaît avec une icône de minuteur.

En pause, la musique s'estompe, puis la pastille se retire au bout de 5 minutes. Si plusieurs lecteurs jouent,
Spotify passe en premier.

Quand les icônes de la barre s'approchent, le titre et l'artiste se raccourcissent, puis disparaissent : il reste la
pochette et les ondes. Ils reviennent dès qu'il y a de la place.

## Minuteurs

Ouvre la pastille et clique sur une durée, ou tape la tienne puis `Entrée` :

| Tu tapes | Durée |
| --- | --- |
| `12` | 12 minutes |
| `1:30` | 1 minute 30 |
| `90s` | 90 secondes |
| `1h20` | 1 heure 20 |

Un clic sur la pastille arrête la sonnerie, qui se tait seule après une minute. Les minuteurs continuent sur l'écran
verrouillé. Une mise en veille ne les décale pas : s'ils finissent pendant ce temps, ils sonnent au réveil du PC.

## Avec l'extension Spotify

Les deux marchent ensemble. La pastille montre le titre, donc [spotify](../spotify/README.md) retire le sien à côté de
l'heure et garde son panneau dans les notifications. Si tu désactives la pastille, son titre revient.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer dynamic-island
```

Ferme ensuite ta session et reconnecte-toi.

## Régler

```bash
gnome-extensions prefs dynamic-island@lucasdslvra.github.io
```

La fenêtre permet de réduire la pastille à la pochette et aux ondes, de rendre le volume à GNOME, de couper les messages
de batterie et de choisir les durées proposées.

Changer le raccourci :

```bash
gsettings --schemadir extensions/dynamic-island/schemas set org.gnome.shell.extensions.dynamic-island raccourci "['<Super>i']"
```

Dans `stylesheet.css`, `max-width` de `.ile-texte` est la largeur maximale du titre et de l'artiste.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `ile.js` | La pastille : ce qu'elle montre, sa taille, les clics |
| `carte.js` | La pastille ouverte |
| `musique.js` | Choisit le lecteur à montrer |
| `lecteur.js` | Parle à un lecteur : titre, position, commandes |
| `pochette.js` | Télécharge la pochette et en tire la couleur des ondes |
| `minuteurs.js` | Les minuteurs et leur sonnerie |
| `charge.js` | Suit la batterie |
| `niveaux.js` | Prend la place de l'indicateur de volume et de luminosité |
| `dessins.js` | Les ondes et l'anneau |
| `prefs.js` | La fenêtre de réglages |
| `schemas/` | Les réglages enregistrés |

## Limites

- La pastille n'est que sur l'écran principal. Les autres gardent l'indicateur de volume de GNOME.
- En plein écran elle est cachée : le volume s'affiche comme avant, et un minuteur terminé envoie une notification.
- La sonnerie suit le réglage « Sons système » de GNOME : s'il est coupé, la pastille devient seulement orange.
- En économie d'énergie, ou sans animations, les ondes ne bougent pas.
- Si une autre extension déplace l'heure, la pastille reste au centre, sans l'heure et toujours visible.

## Retirer

```bash
./outils/extension.sh retirer dynamic-island
```
