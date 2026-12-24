#!/usr/bin/env python3
"""Transferts Quick Share (Android, Samsung), à part pour profiter du chiffrement rapide de python3-cryptography.

Reçoit des ordres et répond par des lignes de JSON, comme principal.js qui le lance et s'occupe des annonces.
"""
import asyncio
import errno
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import shutil
import socket
import struct
import sys
import time
import unicodedata
from pathlib import Path
from urllib.parse import unquote, urlparse

try:
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    from cryptography.hazmat.primitives.padding import PKCS7
except ImportError:
    print(json.dumps({'type': 'absent'}), flush=True)
    sys.exit(1)

MORCEAU = 512 * 1024
TRAME_MAX = 5 * 1024 * 1024
# Avant le chiffrement, n'importe qui sur le réseau peut écrire : on accepte peu.
TRAME_CLAIRE_MAX = 64 * 1024
MESSAGE_MAX = 1024 * 1024
FICHIERS_MAX = 5000
CONNEXIONS_MAX = 8
# En secondes.
DELAI_CONNEXION = 10
DELAI_POIGNEE = 20
DELAI_ACCORD = 180
DELAI_SILENCE = 60
PERIODE_VIE = 10

PROTOCOLE = b'AES_256_CBC-HMAC_SHA256'
P256 = 100
# Types des trames, voir offline_wire_formats.proto et wire_format.proto de Google.
DEMANDE, REPONSE, TRANSFERT, VIE, FIN = 1, 2, 3, 5, 6
OCTETS, FICHIER = 1, 2
INTRODUCTION, DECISION, CLES, CLES_RESULTAT, ANNULATION = 1, 2, 3, 4, 6
ACCEPTE, REFUSE, PLEIN, INCONNU, TROP_TARD = 1, 2, 3, 4, 5
IMPOSSIBLE = 3
REFUS = {REFUSE: 'Refusé', PLEIN: 'Pas assez de place sur l’appareil',
         INCONNU: 'L’appareil n’accepte pas ce type de fichier', TROP_TARD: 'Pas de réponse'}


class Echec(Exception):
    """Un problème à dire tel quel à la personne."""


def dire(message):
    print(json.dumps(message), flush=True)


# --- Format protobuf, réduit à ce que Quick Share utilise ---

def varint(n):
    n &= (1 << 64) - 1
    sortie = bytearray()
    while n > 127:
        sortie.append(n & 127 | 128)
        n >>= 7
    sortie.append(n)
    return bytes(sortie)


def ecrire(*champs):
    """Chaque champ est (numéro, entier, texte ou octets) ; None est sauté."""
    sortie = []
    for numero, valeur in champs:
        if valeur is None:
            continue
        if isinstance(valeur, int):
            sortie += [varint(numero << 3), varint(valeur)]
        else:
            octets = valeur.encode() if isinstance(valeur, str) else valeur
            sortie += [varint(numero << 3 | 2), varint(len(octets)), octets]
    return b''.join(sortie)


class Message:
    """Un message lu : m[3] donne le dernier champ 3, m.tous(3) les donne tous."""

    def __init__(self, octets):
        self._champs = {}
        i = 0
        while i < len(octets):
            cle, i = self._varint(octets, i)
            numero, genre = cle >> 3, cle & 7
            if genre == 0:
                valeur, i = self._varint(octets, i)
            else:
                if genre == 2:
                    longueur, i = self._varint(octets, i)
                elif genre in (1, 5):
                    longueur = 8 if genre == 1 else 4
                else:
                    raise ValueError('champ inconnu')
                if i + longueur > len(octets):
                    raise ValueError('message coupé')
                valeur, i = octets[i:i + longueur], i + longueur
            self._champs.setdefault(numero, []).append(valeur)

    @staticmethod
    def _varint(octets, i):
        n = decalage = 0
        while True:
            if i >= len(octets) or decalage > 63:
                raise ValueError('message coupé')
            octet = octets[i]
            i += 1
            n |= (octet & 127) << decalage
            decalage += 7
            if octet < 128:
                return n, i

    def tous(self, numero, genre=bytes):
        valeurs = self._champs.get(numero, [])
        if not all(isinstance(v, genre) for v in valeurs):
            raise ValueError('champ inattendu')
        return valeurs

    def entier(self, numero):
        valeurs = self.tous(numero, int)
        return valeurs[-1] if valeurs else 0

    def octets(self, numero):
        valeurs = self.tous(numero)
        return bytes(valeurs[-1]) if valeurs else b''

    def texte(self, numero):
        return self.octets(numero).decode('utf-8', 'replace')

    def message(self, numero):
        return Message(self.octets(numero))


def trame(genre, contenu=b''):
    # Le contenu de chaque type est rangé dans le champ qui le suit.
    return ecrire((1, 1), (2, ecrire((1, genre), (genre + 1, contenu))))


# --- Chiffrement ---

def deriver(secret, sel, info):
    return HKDF(hashes.SHA256(), 32, sel, info).derive(secret)


def chiffres(cle):
    """Les quatre chiffres affichés sur les deux appareils."""
    somme, facteur = 0, 1
    for octet in cle:
        signe = octet - 256 if octet > 127 else octet
        somme = somme + signe * facteur
        somme = abs(somme) % 9973 * (1 if somme >= 0 else -1)
        facteur = facteur * 31 % 9973
    return f'{abs(somme):04d}'


def cle_publique(cle):
    # Entiers signés : un zéro devant quand le premier bit est à 1.
    point = cle.public_key().public_numbers()
    x, y = (n.to_bytes(n.bit_length() // 8 + 1, 'big') for n in (point.x, point.y))
    return ecrire((1, 1), (2, ecrire((1, x), (2, y))))


def secret_partage(cle, publique):
    message = Message(publique)
    if message.entier(1) != 1:
        raise ValueError('clé inconnue')
    x, y = (int.from_bytes(message.message(2).octets(i), 'big') for i in (1, 2))
    # Lève une erreur si le point n'est pas sur la courbe.
    autre = ec.EllipticCurvePublicNumbers(x, y, ec.SECP256R1()).public_key()
    return hashlib.sha256(cle.exchange(ec.ECDH(), autre)).digest()


def propre(texte, longueur):
    return ''.join(' ' if unicodedata.category(c)[0] == 'C' else c for c in texte).strip()[:longueur]


def fiche_appareil(nom):
    """Type (3 : portable), 16 octets au hasard, puis le nom."""
    octets = nom.encode()[:200].decode('utf-8', 'ignore').encode()
    return bytes([3 << 1]) + secrets.token_bytes(16) + bytes([len(octets)]) + octets


def nom_appareil(fiche):
    if len(fiche) < 18 or fiche[0] & 16:
        return ''
    return propre(fiche[18:18 + fiche[17]].decode('utf-8', 'replace'), 60)


class Canal:
    """Une connexion : échange des clés, puis messages chiffrés dans les deux sens."""

    def __init__(self, lecteur, ecrivain):
        self._lecteur = lecteur
        self._ecrivain = ecrivain
        self._envoyes = self._recus = 0
        self._messages = {}
        self._verrou = asyncio.Lock()
        self._taches = []
        # Une seule tâche lit la connexion : abandonner une attente ne perd ainsi jamais la moitié d'un message.
        self._evenements = asyncio.Queue(4)
        prise = ecrivain.get_extra_info('socket')
        prise.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

    async def _lire_trame(self, maximum):
        longueur, = struct.unpack('>I', await self._lecteur.readexactly(4))
        if longueur > maximum:
            raise ValueError('trame trop longue')
        return await self._lecteur.readexactly(longueur)

    async def _ecrire_trame(self, octets):
        self._ecrivain.write(struct.pack('>I', len(octets)) + octets)
        await self._ecrivain.drain()

    @staticmethod
    def _ouvrir_ukey(octets, attendu):
        message = Message(octets)
        if message.entier(1) != attendu:
            raise ValueError(f'échange de clés interrompu ({message.entier(1)})')
        return message.message(2)

    async def _echanger_reponses(self):
        accord = trame(REPONSE, ecrire((1, 0), (3, 1), (4, ecrire((1, 100)))))
        await self._ecrire_trame(accord)
        reponse = Message(await self._lire_trame(TRAME_CLAIRE_MAX)).message(2)
        detail = reponse.message(3)
        # Les anciennes versions ne remplissent que le premier champ, où zéro veut dire oui.
        if reponse.entier(1) != REPONSE or detail.entier(3) == 2 or not detail.entier(3) and detail.entier(1):
            raise ValueError('connexion refusée')

    def _poser_cles(self, secret, echange, client):
        self.code = chiffres(deriver(secret, b'UKEY2 v1 auth', echange))
        suite = deriver(secret, b'UKEY2 v1 next', echange)
        sel_appareils = hashlib.sha256(b'D2D').digest()
        sel_messages = hashlib.sha256(b'SecureMessage').digest()
        cles = {}
        for role in ('client', 'server'):
            base = deriver(suite, sel_appareils, role.encode())
            cles[role] = [deriver(base, sel_messages, info) for info in (b'ENC:2', b'SIG:1')]
        ici, autre = ('client', 'server') if client else ('server', 'client')
        self._cle_envoi, self._signe_envoi = cles[ici]
        self._cle_recu, self._signe_recu = cles[autre]

    async def appeler(self, nom):
        """Côté qui envoie."""
        identifiant = ''.join(secrets.choice('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') for _ in range(4))
        await self._ecrire_trame(trame(DEMANDE, ecrire(
            (1, identifiant), (2, nom), (4, secrets.randbits(31)), (5, 5), (6, fiche_appareil(nom)),
            (8, PERIODE_VIE * 1000), (9, DELAI_SILENCE * 1000))))
        cle = ec.generate_private_key(ec.SECP256R1())
        fin = ecrire((1, 4), (2, ecrire((1, cle_publique(cle)))))
        debut = ecrire((1, 2), (2, ecrire(
            (1, 1), (2, secrets.token_bytes(32)),
            (3, ecrire((1, P256), (2, hashlib.sha512(fin).digest()))), (4, PROTOCOLE))))
        await self._ecrire_trame(debut)
        reponse = await self._lire_trame(TRAME_CLAIRE_MAX)
        choix = self._ouvrir_ukey(reponse, 3)
        if choix.entier(1) != 1 or choix.entier(3) != P256 or len(choix.octets(2)) != 32:
            raise ValueError('chiffrement inconnu')
        secret = secret_partage(cle, choix.octets(4))
        await self._ecrire_trame(fin)
        self._poser_cles(secret, debut + reponse, True)
        await self._echanger_reponses()
        await self._presenter()

    async def repondre(self):
        """Côté qui reçoit. Renvoie le nom donné par l'appareil."""
        demande = Message(await self._lire_trame(TRAME_CLAIRE_MAX)).message(2)
        if demande.entier(1) != DEMANDE:
            raise ValueError('demande inattendue')
        nom = nom_appareil(demande.message(2).octets(6))
        debut = await self._lire_trame(TRAME_CLAIRE_MAX)
        proposition = self._ouvrir_ukey(debut, 2)
        promesses = [Message(p) for p in proposition.tous(3)]
        promesse = next((p.octets(2) for p in promesses if p.entier(1) == P256), None)
        if (proposition.entier(1) != 1 or len(proposition.octets(2)) != 32 or not promesse or
                proposition.octets(4) != PROTOCOLE):
            raise ValueError('chiffrement inconnu')
        cle = ec.generate_private_key(ec.SECP256R1())
        reponse = ecrire((1, 3), (2, ecrire(
            (1, 1), (2, secrets.token_bytes(32)), (3, P256), (4, cle_publique(cle)))))
        await self._ecrire_trame(reponse)
        fin = await self._lire_trame(TRAME_CLAIRE_MAX)
        # La clé doit être celle promise au départ, sinon quelqu'un s'est glissé entre les deux.
        if not hmac.compare_digest(hashlib.sha512(fin).digest(), promesse):
            raise ValueError('clé changée en route')
        secret = secret_partage(cle, self._ouvrir_ukey(fin, 4).octets(1))
        self._poser_cles(secret, debut + reponse, False)
        await self._echanger_reponses()
        await self._presenter()
        return nom

    async def _presenter(self):
        """Quick Share vérifie ici les contacts Google : ce PC n'a pas de compte, il répond « impossible »."""
        self._taches = [asyncio.create_task(t) for t in (self._rester_en_vie(), self._ecouter())]
        await self.envoyer_message(CLES, 4, ecrire((1, secrets.token_bytes(72)), (2, secrets.token_bytes(6))))
        await self.attendre(CLES)
        await self.envoyer_message(CLES_RESULTAT, 5, ecrire((1, IMPOSSIBLE)))
        await self.attendre(CLES_RESULTAT)

    async def _rester_en_vie(self):
        while True:
            await asyncio.sleep(PERIODE_VIE)
            try:
                await self.envoyer(trame(VIE))
            except OSError:
                return

    async def envoyer(self, contenu):
        async with self._verrou:
            self._envoyes += 1
            clair = ecrire((1, contenu), (2, self._envoyes))
            iv = secrets.token_bytes(16)
            bourrage = PKCS7(128).padder()
            chiffre = Cipher(algorithms.AES(self._cle_envoi), modes.CBC(iv)).encryptor()
            corps = chiffre.update(bourrage.update(clair) + bourrage.finalize()) + chiffre.finalize()
            entete = ecrire((1, 1), (2, 2), (5, iv), (6, ecrire((1, 13), (2, 1))))
            tout = ecrire((1, entete), (2, corps))
            await self._ecrire_trame(ecrire((1, tout), (2, hmac.digest(self._signe_envoi, tout, 'sha256'))))

    async def envoyer_morceau(self, genre, numero, total, position, octets, dernier, nom=None):
        entete = ecrire((1, numero), (2, genre), (3, total), (4, 0), (5, nom))
        await self.envoyer(trame(TRANSFERT, ecrire(
            (1, 1), (2, entete), (3, ecrire((1, int(dernier)), (2, position), (3, octets))))))

    async def envoyer_message(self, genre, champ, contenu):
        octets = ecrire((1, 1), (2, ecrire((1, genre), (champ, contenu))))
        numero = secrets.randbits(63)
        # Android envoie la fin à part ; faire de même évite les surprises.
        await self.envoyer_morceau(OCTETS, numero, len(octets), 0, octets, False)
        await self.envoyer_morceau(OCTETS, numero, len(octets), len(octets), b'', True)

    async def _ecouter(self):
        try:
            while True:
                await self._evenements.put(await self._lire())
        except Exception as e:
            await self._evenements.put(e)

    async def recevoir(self):
        """Prochain événement, voir _lire. Une erreur de lecture ressort ici."""
        evenement = await self._evenements.get()
        if isinstance(evenement, Exception):
            raise evenement
        return evenement

    async def _lire(self):
        """Prochain événement utile : ('octets', numéro, contenu), ('fichier', numéro, position, octets, dernier),
        ('annule',) ou ('fin',)."""
        while True:
            enveloppe = Message(await self._lire_trame(TRAME_MAX))
            tout = enveloppe.octets(1)
            if not hmac.compare_digest(hmac.digest(self._signe_recu, tout, 'sha256'), enveloppe.octets(2)):
                raise ValueError('signature fausse')
            message = Message(tout)
            dechiffre = Cipher(algorithms.AES(self._cle_recu), modes.CBC(message.message(1).octets(5))).decryptor()
            bourrage = PKCS7(128).unpadder()
            clair = bourrage.update(dechiffre.update(message.octets(2)) + dechiffre.finalize()) + bourrage.finalize()
            interne = Message(clair)
            self._recus += 1
            if interne.entier(2) != self._recus:
                raise ValueError('message répété ou perdu')
            contenu = interne.message(1).message(2)
            genre = contenu.entier(1)
            if genre == FIN:
                return ('fin',)
            if genre == VIE and not contenu.message(6).entier(1):
                await self.envoyer(trame(VIE, ecrire((1, 1))))
            if genre != TRANSFERT:
                continue
            transfert = contenu.message(4)
            if transfert.entier(1) == 2:
                if transfert.message(4).entier(1) in (1, 2):
                    return ('annule',)
                continue
            entete, morceau = transfert.message(2), transfert.message(3)
            numero, position, octets = entete.entier(1), morceau.entier(2), morceau.octets(3)
            dernier = bool(morceau.entier(1) & 1)
            if entete.entier(2) == FICHIER:
                return ('fichier', numero, position, octets, dernier)
            if entete.entier(2) != OCTETS:
                continue
            tampon = self._messages.setdefault(numero, bytearray())
            if position != len(tampon) or sum(map(len, self._messages.values())) + len(octets) > MESSAGE_MAX or \
                    len(self._messages) > 32:
                raise ValueError('message mal découpé')
            tampon += octets
            if dernier:
                del self._messages[numero]
                return ('octets', numero, bytes(tampon))

    async def attendre(self, *genres):
        """Prochain message de négociation d'un de ces types."""
        while True:
            evenement = await self.recevoir()
            if evenement[0] in ('fin', 'annule'):
                raise Echec('Annulé sur l’appareil')
            if evenement[0] != 'octets':
                continue
            message = Message(evenement[2]).message(2)
            if message.entier(1) == ANNULATION:
                raise Echec('Annulé sur l’appareil')
            if message.entier(1) in genres:
                return message

    async def raccrocher(self, annule=False):
        """Prévient l'autre, puis lui laisse le temps de tout lire avant de couper."""
        try:
            async with asyncio.timeout(5):
                if annule:
                    await self.envoyer_message(ANNULATION, 7, None)
                await self.envoyer(trame(FIN, b''))
                while (await self.recevoir())[0] != 'fin':
                    pass
        except (OSError, EOFError, ValueError, TimeoutError):
            pass

    def fermer(self):
        for tache in self._taches:
            tache.cancel()
        self._ecrivain.close()


# --- Envoi ---

class Avancee:
    """Limite les nouvelles de l'avancée à dix par seconde."""

    def __init__(self, genre, etat, total):
        self._genre, self._etat, self._total = genre, etat, total
        self._dernier = 0
        self.fait = 0
        self.ajouter(0)

    def ajouter(self, taille):
        self.fait += taille
        if time.monotonic() - self._dernier >= .1:
            self._dernier = time.monotonic()
            dire({'type': self._genre, 'etat': self._etat,
                  'part': min(self.fait / self._total, 1) if self._total else 1})


def genre_fichier(mime, nom):
    if nom.lower().endswith('.apk'):
        return 3
    return {'image': 1, 'video': 2, 'audio': 4}.get(mime.split('/')[0], 0)


async def transferer(canal, nom, uris):
    fichiers = []
    try:
        for uri in uris:
            adresse = urlparse(uri)
            chemin = unquote(adresse.path)
            titre = os.path.basename(chemin)
            if adresse.scheme != 'file':
                raise Echec(f'« {titre} » n’est pas sur ce PC : copie-le d’abord')
            try:
                fichier = open(chemin, 'rb')
            except OSError as e:
                raise Echec(f'« {titre} » est introuvable ou illisible') from e
            mime = mimetypes.guess_type(titre)[0] or 'application/octet-stream'
            fichiers.append((fichier, titre, os.fstat(fichier.fileno()).st_size, mime, secrets.randbits(63)))

        async with asyncio.timeout(DELAI_POIGNEE):
            await canal.appeler(nom)
        await canal.envoyer_message(INTRODUCTION, 2, ecrire(*(
            (1, ecrire((1, titre), (2, genre_fichier(mime, titre)), (3, numero), (4, taille), (5, mime), (6, numero)))
            for _, titre, taille, mime, numero in fichiers)))
        dire({'type': 'envoi', 'etat': 'attente', 'chiffres': canal.code})
        reponse = (await canal.attendre(DECISION)).message(3).entier(1)
        if reponse != ACCEPTE:
            raise Echec(REFUS.get(reponse, 'Refusé'))

        avancee = Avancee('envoi', 'envoi', sum(f[2] for f in fichiers))
        ecoute = asyncio.create_task(canal.attendre())
        envoi = None
        try:
            for fichier, titre, taille, _, numero in fichiers:
                position = 0
                while position < taille:
                    octets = fichier.read(min(MORCEAU, taille - position))
                    if not octets:
                        raise Echec(f'« {titre} » a changé pendant l’envoi')
                    # L'écoute s'arrête si l'appareil annule ou disparaît.
                    envoi = asyncio.create_task(canal.envoyer_morceau(
                        FICHIER, numero, taille, position, octets, False, titre))
                    await asyncio.wait((envoi, ecoute), timeout=DELAI_SILENCE, return_when=asyncio.FIRST_COMPLETED)
                    if ecoute.done():
                        ecoute.result()
                    if not envoi.done():
                        raise TimeoutError
                    envoi.result()
                    position += len(octets)
                    avancee.ajouter(len(octets))
                await canal.envoyer_morceau(FICHIER, numero, taille, taille, b'', True, titre)
        finally:
            taches = [t for t in (ecoute, envoi) if t]
            for tache in taches:
                tache.cancel()
            await asyncio.gather(*taches, return_exceptions=True)
        await canal.raccrocher()
    finally:
        for fichier, *_ in fichiers:
            fichier.close()


async def envoyer(nom, adresses, port, uris):
    dire({'type': 'envoi', 'etat': 'attente'})
    canal = None
    try:
        for i, ip in enumerate(adresses):
            try:
                async with asyncio.timeout(DELAI_CONNEXION):
                    canal = Canal(*await asyncio.open_connection(ip, port, limit=1 << 20))
                break
            except (OSError, TimeoutError):
                if i == len(adresses) - 1:
                    raise Echec('Appareil injoignable') from None
        await transferer(canal, nom, uris)
        dire({'type': 'envoi', 'etat': 'fini', 'nombre': len(uris)})
    except asyncio.CancelledError:
        if canal and hasattr(canal, 'code'):
            await canal.raccrocher(annule=True)
        dire({'type': 'envoi', 'etat': 'echec', 'message': 'Annulé'})
    except Exception as e:
        if not isinstance(e, Echec):
            print(f'Envoi Quick Share interrompu : {e!r}', file=sys.stderr)
        dire({'type': 'envoi', 'etat': 'echec', 'message': str(e) if isinstance(e, Echec) else 'Connexion perdue'})
    finally:
        if canal:
            canal.fermer()


# --- Réception ---

def nom_sain(nom):
    """Le nom vient de l'appareil : il ne doit ni sortir du dossier, ni créer de fichier caché."""
    nom = ''.join(c for c in re.split(r'[/\\]', nom)[-1] if unicodedata.category(c)[0] != 'C')
    nom = nom.strip().lstrip('.').strip() or 'Fichier'
    debut, fin = re.fullmatch(r'(.*?)(\.[^.]{1,12})?', nom, re.S).groups(default='')
    # 255 octets au plus, en gardant l'extension et de la place pour « (2) ».
    return debut.encode()[:230 - len(fin.encode())].decode('utf-8', 'ignore') + fin


def ranger(provisoire, dossier, nom):
    """Donne son nom au fichier complet, sans jamais remplacer un autre."""
    debut, fin = re.fullmatch(r'(.*?)(\.[^.]+)?', nom, re.S).groups(default='')
    i = 1
    while True:
        chemin = os.path.join(dossier, nom if i == 1 else f'{debut} ({i}){fin}')
        try:
            os.close(os.open(chemin, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
            os.replace(provisoire, chemin)
            return chemin
        except FileExistsError:
            i += 1


class Entrant:
    def __init__(self, titre, taille):
        self.nom, self.taille = nom_sain(titre), taille
        self.recu = 0
        self.flux = None
        self.fini = False

    def ouvrir(self, dossier):
        self.provisoire = os.path.join(dossier, f'.airdrop-{secrets.token_hex(16)}.part')
        self.flux = open(self.provisoire, 'xb')

    def ajouter(self, position, octets):
        if self.fini or position != self.recu or self.recu + len(octets) > self.taille:
            raise ValueError('fichier différent de l’annonce')
        self.flux.write(octets)
        self.recu += len(octets)

    def terminer(self, dossier):
        if self.recu != self.taille:
            raise ValueError('fichier incomplet')
        self.flux.close()
        self.flux = None
        chemin = ranger(self.provisoire, dossier, self.nom)
        self.fini = True
        return chemin

    def abandonner(self):
        if self.flux:
            try:
                self.flux.close()
            except OSError:
                pass  # disque plein : le reste ne peut pas être écrit
            os.unlink(self.provisoire)
            self.flux = None


class Reception:
    """Une demande à la fois, rien n'est écrit sans accord."""

    def __init__(self, nom, fini):
        self.nom = nom
        self.actif = False
        self.dossier = None
        self.tache = None
        self._fini = fini
        self._connexions = 0
        self._decision = None

    async def ouvrir(self):
        try:
            prise = socket.create_server(('', 0), family=socket.AF_INET6, dualstack_ipv6=True)
        except (OSError, ValueError):
            prise = socket.create_server(('', 0))
        self._serveur = await asyncio.start_server(self._accueillir, sock=prise, limit=1 << 20)
        return self._serveur.sockets[0].getsockname()[1]

    async def _accueillir(self, lecteur, ecrivain):
        if not self.actif or self._connexions >= CONNEXIONS_MAX:
            ecrivain.close()
            return
        canal = Canal(lecteur, ecrivain)
        self._connexions += 1
        try:
            async with asyncio.timeout(DELAI_POIGNEE):
                nom = await canal.repondre()
                introduction = (await canal.attendre(INTRODUCTION)).message(2)
        except Exception as e:
            print(f'Demande Quick Share abandonnée : {e!r}', file=sys.stderr)
            canal.fermer()
            return
        finally:
            self._connexions -= 1
        if self.tache or not self.actif:
            await self._repondre(canal, REFUSE)
            return
        self.tache = asyncio.current_task()
        try:
            await self._traiter(canal, nom or 'Appareil inconnu', introduction)
        finally:
            self.tache = None
            canal.fermer()
            self._fini()

    @staticmethod
    async def _repondre(canal, reponse):
        try:
            await canal.envoyer_message(DECISION, 3, ecrire((1, reponse)))
            if reponse != ACCEPTE:
                await canal.raccrocher()
        except OSError:
            pass
        finally:
            if reponse != ACCEPTE:
                canal.fermer()

    async def _traiter(self, canal, nom, introduction):
        def etat(genre, **reste):
            dire({'type': 'reception', 'etat': genre, 'nom': nom, **reste})
        entrants, chemins, demande = {}, [], False
        try:
            for fiche in map(Message, introduction.tous(1)):
                entrants[fiche.entier(3)] = Entrant(fiche.texte(1), fiche.entier(4))
            textes = {t.entier(4) for t in map(Message, introduction.tous(2))}
            total = sum(f.taille for f in entrants.values())
            if not entrants and not textes:
                # Par exemple un mot de passe Wi-Fi.
                await self._repondre(canal, INCONNU)
                return
            if len(entrants) != len(introduction.tous(1)) or len(entrants) > FICHIERS_MAX or total >= 1 << 53:
                await self._repondre(canal, REFUSE)
                return
            if entrants:
                demande = True
                etat('demande', total=total, nombre=len(entrants), chiffres=canal.code,
                     noms=[propre(f.nom, 80) for f in list(entrants.values())[:20]])
                accord = await self._attendre_accord(canal)
                if accord is not True:
                    await self._repondre(canal, REFUSE if accord is False else TROP_TARD)
                    etat('echec', message='' if accord is False else 'Demande abandonnée')
                    return
                os.makedirs(self.dossier, exist_ok=True)
                if shutil.disk_usage(self.dossier).free < total:
                    await self._repondre(canal, PLEIN)
                    raise Echec('Pas assez de place sur le disque')
                for entrant in entrants.values():
                    if not entrant.taille:
                        # L'appareil n'envoie rien pour un fichier vide.
                        entrant.ouvrir(self.dossier)
                        chemins.append(entrant.terminer(self.dossier))
            await self._repondre(canal, ACCEPTE)
            await self._transferer(canal, entrants, textes, chemins, total, etat)
            await canal.raccrocher()
            if chemins:
                etat('recu', chemins=[Path(c).as_uri() for c in chemins], manquants=len(entrants) - len(chemins))
        except asyncio.CancelledError:
            await canal.raccrocher(annule=True)
            if demande:
                etat('echec', message='')
        except Exception as e:
            print(f'Réception Quick Share interrompue : {e!r}', file=sys.stderr)
            if demande:
                plein = isinstance(e, OSError) and e.errno in (errno.ENOSPC, errno.EDQUOT)
                etat('echec', message=str(e) if isinstance(e, Echec)
                     else 'Pas assez de place sur le disque' if plein else 'Connexion perdue')
        finally:
            for entrant in entrants.values():
                entrant.abandonner()

    async def _attendre_accord(self, canal):
        """True ou False selon la personne, None sans réponse. L'appareil peut partir avant."""
        self._decision = asyncio.get_running_loop().create_future()
        ecoute = asyncio.create_task(canal.attendre())
        try:
            await asyncio.wait((self._decision, ecoute), timeout=DELAI_ACCORD, return_when=asyncio.FIRST_COMPLETED)
            if ecoute.done():
                ecoute.result()
            return self._decision.result() if self._decision.done() else None
        finally:
            self._decision = None
            ecoute.cancel()
            await asyncio.gather(ecoute, return_exceptions=True)

    async def _transferer(self, canal, entrants, textes, chemins, total, etat):
        restent = {n for n, e in entrants.items() if not e.fini} | textes
        avancee = Avancee('reception', 'reception', total) if entrants else None
        while restent:
            async with asyncio.timeout(DELAI_SILENCE):
                evenement = await canal.recevoir()
            genre = evenement[0]
            if genre in ('fin', 'annule'):
                raise Echec('Annulé sur l’appareil')
            numero = evenement[1]
            if genre == 'octets':
                if numero in textes:
                    restent.discard(numero)
                    etat('texte', texte=evenement[2][:64 * 1024].decode('utf-8', 'replace'))
                elif Message(evenement[2]).message(2).entier(1) == ANNULATION:
                    raise Echec('Annulé sur l’appareil')
                continue
            if numero not in entrants:
                raise ValueError('fichier pas annoncé')
            entrant, (position, octets, dernier) = entrants[numero], evenement[2:]
            if entrant.fini and not octets:
                continue
            if not entrant.flux and not entrant.fini:
                entrant.ouvrir(self.dossier)
            entrant.ajouter(position, octets)
            avancee.ajouter(len(octets))
            if dernier:
                chemins.append(entrant.terminer(self.dossier))
                restent.discard(numero)

    def decider(self, accord):
        if self._decision and not self._decision.done():
            self._decision.set_result(accord)

    def annuler(self):
        if self._decision:
            self.decider(False)
        elif self.tache:
            self.tache.cancel()


# --- Ordres ---

async def principal():
    fini = asyncio.Event()
    envoi = None
    arret = False

    def verifier():
        if arret and not reception.tache and not envoi:
            fini.set()

    nom = sys.argv[1]
    reception = Reception(nom, verifier)
    dire({'type': 'ecoute', 'port': await reception.ouvrir()})

    entree = asyncio.StreamReader(limit=16 << 20)
    await asyncio.get_running_loop().connect_read_pipe(lambda: asyncio.StreamReaderProtocol(entree), sys.stdin)

    def oublier(_tache):
        nonlocal envoi
        envoi = None
        verifier()

    while ligne := await entree.readline():
        ordre = json.loads(ligne)
        genre = ordre['type']
        if genre == 'recevoir':
            reception.actif, reception.dossier = ordre['actif'], ordre['dossier']
        elif genre == 'envoyer' and not envoi:
            envoi = asyncio.create_task(envoyer(nom, ordre['adresses'], ordre['port'], ordre['uris']))
            envoi.add_done_callback(oublier)
        elif genre == 'annuler' and envoi:
            envoi.cancel()
        elif genre == 'decider':
            reception.decider(ordre['accord'])
        elif genre == 'annulerReception':
            reception.annuler()
    # Plus d'ordres : on finit le transfert en cours, sans accepter de nouvelle demande.
    arret = True
    reception.actif = False
    reception.decider(False)
    verifier()
    await fini.wait()


if __name__ == '__main__':
    asyncio.run(principal())
