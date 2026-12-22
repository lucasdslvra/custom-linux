# ThinkPad Morse

Fait clignoter en morse la LED du logo ThinkPad, sur le capot, avec le message de ton choix.

![Le menu et les réglages](apercu.jpg)

Une icône ronde s'ajoute dans la barre du haut. Écris ton message, puis appuie sur Entrée ou clique sur
« Envoyer en morse ». L'icône reste rouge pendant l'envoi, et « Remettre la LED normale » l'arrête.
Les accents sont convertis : « été » est envoyé comme « ete ».

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre l'extension et le raccourci clavier |
| `menu.js` | L'icône et son menu dans la barre du haut |
| `led.js` | Lance les messages et suit celui en cours |
| `prefs.js`, `schemas/` | La fenêtre de réglages et les valeurs par défaut |
| `systeme/thinkpad-morse` | Traduit le message en morse et pilote la LED, copié dans `/usr/local/bin` |
| `systeme/local.lucas.thinkpad-morse.policy` | Règle polkit : permet d'envoyer un message sans mot de passe, copiée dans `/usr/share/polkit-1/actions` |
| `systeme.sh` | Pose ou retire ces deux derniers fichiers |

## Installer

Il faut un ThinkPad dont le logo est piloté par Linux. Pour le vérifier, cette commande doit afficher un dossier :

```bash
ls -d /sys/class/leds/tpacpi::lid_logo_dot
```

Puis, depuis la racine du dépôt :

```bash
./outils/extension.sh installer thinkpad-morse
```

Le mot de passe est demandé une fois, pour les deux fichiers du système. Ferme ensuite ta session et reconnecte-toi.
Relance la même commande après une mise à jour de l'extension, ou si tu modifies un fichier de `systeme/`.

## Réglages

Clique sur l'icône, puis sur « Réglages ».

| Réglage | Effet | Au départ |
| --- | --- | --- |
| Durée d'un point | Vitesse du morse, de 50 à 2000 ms | 200 ms |
| Nombre d'envois | De 1 à 100, puis la LED redevient normale. 0 : en boucle | 0 |
| Reprendre après un redémarrage | Relance à la connexion le message qui tournait en boucle | Non |
| Raccourci clavier | Envoie le dernier message, ou arrête celui en cours | Aucun |
| Messages enregistrés | Proposés dans le menu, un clic les envoie | SOS |

Un raccourci déjà utilisé par GNOME ne peut pas être choisi. Si tu verrouilles l'écran, un message en boucle continue ;
un message à nombre d'envois limité s'arrête.

## Depuis un terminal

```bash
pkexec thinkpad-morse "SOS"        # vitesse normale : 200 ms par point
pkexec thinkpad-morse "SOS" 100    # deux fois plus vite, de 50 à 2000 ms
pkexec thinkpad-morse "SOS" 200 3  # trois fois, puis la LED reste éteinte jusqu'à --stop
pkexec thinkpad-morse --stop       # LED normale
```

## Limites

- Seuls les lettres et les chiffres sont envoyés, la ponctuation est ignorée. Depuis un terminal, écris sans accents.
- Environ 80 caractères par message : au-delà, la LED refuse la séquence et une notification te prévient.

## Retirer

```bash
./outils/extension.sh retirer thinkpad-morse
```
