# Panneau dev

Montre ce qui tourne sur le PC quand tu développes, et l'arrête d'un clic.

![Aperçu avec des projets fictifs](apercu.jpg)

Dans la barre du haut, le nombre à côté de `</>` est celui de tes serveurs lancés. Un clic ouvre le panneau :

- **Serveurs :** tes serveurs locaux (Vite, Next.js, Django, Laravel, PostgreSQL…), avec le nom du projet, le port et la durée.
- **Conteneurs :** ceux de Podman et de Docker, lancés ou arrêtés, avec leur image et leurs ports.
- **Autres ports ouverts :** les applis et le système. Clique sur le titre pour déplier la liste.

« Ouvert au réseau » veut dire que le programme accepte aussi les connexions venant d'autres appareils,
si le pare-feu les laisse passer.

## Boutons

| Bouton | Effet |
| --- | --- |
| Flèche | Ouvre la page dans le navigateur |
| Carré rouge | Arrête le serveur ou le conteneur |
| Triangle | Démarre un conteneur arrêté |
| **Forcer** | Apparaît si un serveur ne s'est pas fermé au bout de 3 secondes, et le coupe net |
| **Arrêter ?** | Pour une appli, un deuxième clic confirme, car elle peut contenir du travail non enregistré |

Arrêter un conteneur ne le supprime pas, sauf s'il a été lancé avec `--rm`.

## Installer

Depuis la racine du dépôt :

```bash
./outils/extension.sh installer panneau-dev
```

La première fois, ferme ta session et reconnecte-toi. Podman et Docker sont facultatifs : sans eux, la partie
Conteneurs disparaît.

Docker n'accepte que l'administrateur et le groupe `docker`. Si le panneau dit qu'il refuse l'accès :

```bash
sudo usermod -aG docker "$USER"
```

Redémarre ensuite le PC. Attention, ce groupe donne les mêmes pouvoirs que l'administrateur.

## Fichiers

| Fichier | Ce qu'il fait |
| --- | --- |
| `extension.js` | Démarre et arrête l'extension, affiche le nombre dans la barre |
| `surveillance.js` | Décide quoi lire et quand, suit les arrêts en cours |
| `ports.js` | Trouve les ports ouverts et arrête un programme |
| `programmes.js` | Reconnaît l'outil et le projet derrière un port |
| `conteneurs.js` | Parle à Podman et à Docker |
| `commandes.js` | Lance les commandes sans bloquer GNOME |
| `panneau.js` | Le panneau et ses lignes |

Pour qu'un outil inconnu affiche son vrai nom, ajoute-le à la liste `OUTILS` de `programmes.js`.

## Limites

- Seuls les ports TCP sont montrés.
- Les programmes du système et des autres comptes n'ont pas de bouton : il faudrait le mot de passe administrateur.
- Les conteneurs lancés avec `sudo podman` n'apparaissent pas, pour la même raison.
- Si Docker est arrêté, le panneau le dit sans le démarrer. Pour le lancer : `sudo systemctl start docker`.
- La flèche ouvre toujours une adresse en `http://`.

## Retirer

```bash
./outils/extension.sh retirer panneau-dev
```
