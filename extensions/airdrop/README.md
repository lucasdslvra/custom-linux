# AirDrop

Envoie des photos, des PDF ou n'importe quel fichier à ton téléphone depuis la barre du haut, par le Wi-Fi.
Le téléphone les reçoit avec [LocalSend](https://localsend.org), une appli gratuite et libre pour iPhone et Android.
Rien à installer d'autre sur le PC : l'extension parle directement à LocalSend.

![Aperçu avec des appareils fictifs](apercu.jpg)

## Préparer le téléphone

1. Installe **LocalSend** depuis l'App Store ou le Play Store.
2. Ouvre-le. Sur iPhone, accepte l'accès au réseau local, sinon le PC ne le verra jamais.
3. Mets le téléphone sur le même Wi-Fi que le PC.

## Envoyer

1. Clique sur l'icône AirDrop dans la barre du haut.
2. Choisis tes fichiers :
   - **Choisir…** ouvre la fenêtre de Fichiers ;
   - **Fichiers copiés** reprend ceux que tu viens de copier avec `Ctrl` + `C`.
3. Clique sur ton téléphone, puis accepte sur son écran.

Tu peux aussi cliquer d'abord sur le téléphone : les fichiers partent dès que tu les as choisis.

L'anneau autour de l'appareil montre l'avancée, et la barre du haut le pourcentage. Tu peux fermer le panneau pendant
l'envoi : une notification te dit quand c'est fini. Si LocalSend demande un code, un champ apparaît pour le taper.

LocalSend doit être ouvert à l'écran du téléphone pour qu'il apparaisse dans la liste.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer airdrop
```

La première fois, ferme ta session et reconnecte-toi. Si OpenSSL manque, l'installation l'ajoute avec `sudo`.

## Le téléphone n'apparaît pas

- Vérifie que LocalSend est ouvert et que les deux appareils sont sur le même Wi-Fi, sans VPN.
- Clique sur **Chercher adresse par adresse** : certains réseaux bloquent les annonces. Ce bouton essaie les
  254 adresses voisines, en 15 secondes environ. Évite-le sur le réseau d'une entreprise ou d'une école, où cela peut
  passer pour une intrusion.
- Un Wi-Fi public ou invité empêche souvent les appareils de se voir. Dans ce cas, utilise le partage de connexion du téléphone.
- Le pare-feu de Fedora Workstation laisse passer les réponses par défaut. Si tu l'as durci, autorise les connexions
  entrantes au-dessus du port 1024.

## Sécurité

- Les envois sont chiffrés, et vérifiés : si un autre appareil prend l'adresse du téléphone choisi, rien ne part.
  « Non chiffré » s'affiche sous un appareil qui a coupé le chiffrement dans LocalSend.
- Le PC n'est visible des autres appareils que quand le panneau est ouvert ou qu'un envoi est en cours, et il n'accepte
  aucun fichier.
- La clé du PC est dans `~/.local/share/airdrop`, que toi seul peux lire.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, affiche la barre et les notifications |
| `panneau.js` | Le panneau, les appareils et leur anneau |
| `fichiers.js` | La fenêtre de choix et les fichiers copiés |
| `suivi.js` | Lance le programme ci-dessous et garde l'état de l'envoi |
| `service/` | Le programme séparé qui s'occupe du réseau, pour qu'un gros envoi ne ralentisse pas GNOME |
| `systeme.sh` | Installe OpenSSL s'il manque |

## Limites

- L'extension envoie, elle ne reçoit pas. Pour l'autre sens, installe aussi LocalSend sur le PC.
- Un dossier doit d'abord être compressé dans Fichiers.
- Un envoi à la fois.
- Si l'écran se verrouille, l'envoi en cours se termine, mais ne peut plus être annulé depuis le PC.
- AirDrop d'Apple n'est pas compatible : l'iPhone a besoin de LocalSend.

## Retirer

```bash
./outils/extension.sh retirer airdrop
```

Pour effacer aussi la clé du PC : `rm -r ~/.local/share/airdrop`.
