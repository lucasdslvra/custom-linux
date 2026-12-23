# AirDrop

Envoie des photos, des PDF ou n'importe quel fichier à ton téléphone depuis la barre du haut, et reçois les siens,
par le Wi-Fi. Le téléphone utilise [LocalSend](https://localsend.org), une appli gratuite et libre pour iPhone et Android.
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

## Recevoir

1. Ouvre le panneau et allume **Recevoir**. Le réglage est gardé, même après un redémarrage.
2. Sur le téléphone, ouvre LocalSend, onglet **Envoyer** : ton PC est dans la liste, sous le nom affiché en haut du panneau.
3. Choisis tes fichiers et touche ton PC. Une notification te demande si tu acceptes.

Les fichiers vont dans ton dossier Téléchargements. Rien n'est écrit sans ton accord, et un fichier du même nom n'est
jamais remplacé : le nouveau s'appelle « photo (2).jpg ». Clique sur la notification de fin pour les voir dans Fichiers.

Un texte ou un lien envoyé depuis LocalSend arrive dans une notification, avec un bouton **Copier**.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer airdrop
```

Lance aussi cette commande après une mise à jour. Ferme ensuite ta session et reconnecte-toi. Si OpenSSL manque, l'installation l'ajoute avec `sudo`.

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
- **Recevoir** éteint, le PC n'est visible des autres appareils que quand le panneau est ouvert ou qu'un envoi est en
  cours, et il n'accepte aucun fichier.
- **Recevoir** allumé, tous ceux qui sont sur le même Wi-Fi voient le nom du PC et peuvent te proposer un fichier.
  Éteins-le sur un Wi-Fi public.
- Le nom affiché dans une demande est choisi par l'appareil qui envoie : n'accepte que ce que tu attends.
- La clé du PC est dans `~/.local/share/airdrop`, que toi seul peux lire.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, affiche la barre et les notifications |
| `panneau.js` | Le panneau, les appareils et leur anneau |
| `fichiers.js` | La fenêtre de choix et les fichiers copiés |
| `suivi.js` | Lance le programme ci-dessous et garde l'état des transferts |
| `service/` | Le programme séparé qui s'occupe du réseau, pour qu'un gros transfert ne ralentisse pas GNOME |
| `systeme.sh` | Installe OpenSSL s'il manque |

## Limites

- Quand l'écran est verrouillé, le PC n'est plus visible. Une réception déjà acceptée se termine.
- Une demande sans réponse est refusée au bout de 3 minutes.
- Pour l'envoyer, un dossier doit d'abord être compressé dans Fichiers.
- Un envoi et une réception à la fois.
- Si l'écran se verrouille, l'envoi en cours se termine, mais ne peut plus être annulé depuis le PC.
- AirDrop d'Apple n'est pas compatible : l'iPhone a besoin de LocalSend.

## Retirer

```bash
./outils/extension.sh retirer airdrop
```

Pour effacer aussi la clé du PC : `rm -r ~/.local/share/airdrop`.
