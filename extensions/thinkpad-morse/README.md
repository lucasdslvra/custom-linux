# ThinkPad Morse

Fait clignoter en morse la LED du logo ThinkPad, sur le capot, avec le message de ton choix.

Une icône ronde s'ajoute dans la barre du haut. Écris ton message, puis appuie sur Entrée ou clique sur
« Envoyer en morse » : il tourne en boucle jusqu'à ce que tu cliques sur « Remettre la LED normale ».

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | L'icône et son menu dans la barre du haut |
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
Relance la même commande si tu modifies un fichier de `systeme/`.

## Depuis un terminal

```bash
pkexec thinkpad-morse "SOS"        # vitesse normale : 200 ms par point
pkexec thinkpad-morse "SOS" 100    # deux fois plus vite, de 50 à 2000 ms
pkexec thinkpad-morse --stop       # LED normale
```

## Limites

- Seuls les lettres sans accent et les chiffres sont envoyés. Le reste est ignoré : « été » devient « t ».
- Environ 80 caractères par message : au-delà, la LED refuse la séquence et une notification te prévient.

## Retirer

```bash
./outils/extension.sh retirer thinkpad-morse
```
