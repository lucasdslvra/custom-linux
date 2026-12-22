#!/usr/bin/env python3
"""Cherche dans les noms de fichiers du dossier personnel.

Lancé par la barre de recherche quand elle s'ouvre. Lit une demande JSON par ligne, {"n": 1, "texte": "budget"},
et répond de même. S'arrête quand l'entrée se ferme.

La liste des fichiers est gardée dans ~/.cache/recherche. À chaque lancement, seuls les dossiers modifiés
depuis la dernière fois sont relus.
"""
import json
import os
import re
import select
import sys
import threading
import time
import unicodedata

MAISON = os.path.expanduser("~")
CACHE = os.path.join(os.environ.get("XDG_CACHE_HOME") or os.path.join(MAISON, ".cache"), "recherche")
LISTE = os.path.join(CACHE, "liste.json")
VERSION = 1
MAX_ENTREES = 500_000
MAX_FICHIERS, MAX_PROJETS = 6, 4

IGNORES = {"node_modules", "__pycache__", "venv", "site-packages", "bower_components", "lost+found"}
# Dossiers fabriqués par un outil, seulement à côté du fichier de cet outil.
FABRIQUES = {"target": {"Cargo.toml", "pom.xml"}, "vendor": {"composer.json", "go.mod", "Gemfile"},
             "build": {"package.json", "build.gradle", "build.gradle.kts", "CMakeLists.txt", "pubspec.yaml"},
             "dist": {"package.json", "pyproject.toml", "setup.py"}}
REPERES = {"package.json", "deno.json", "pyproject.toml", "manage.py", "requirements.txt", "composer.json", "Gemfile",
           "Cargo.toml", "go.mod", "pom.xml", "build.gradle", "build.gradle.kts", "mix.exs", "CMakeLists.txt",
           "pubspec.yaml", "meson.build"}
DEPOT, REPERE = 2, 1


def simplifier(texte):
    if texte.isascii():
        return texte.lower()
    return "".join(c for c in unicodedata.normalize("NFD", texte) if unicodedata.category(c)[0] != "M").lower()


def lire_dossier(chemin, ignores):
    """Renvoie [fichiers, sous-dossiers, genre de projet]."""
    fichiers, dossiers, depot = [], [], False
    try:
        with os.scandir(chemin) as entrees:
            for e in entrees:
                if e.name == ".git":
                    # Dans un sous-module ou un worktree, .git est un fichier.
                    depot = depot or e.is_dir(follow_symlinks=False)
                elif not e.name.startswith("."):
                    (dossiers if e.is_dir(follow_symlinks=False) else fichiers).append(e.name)
    except OSError:
        return [[], [], 0]
    noms = set(fichiers)
    dossiers = [d for d in dossiers if d not in IGNORES and d not in ignores
                and os.path.join(chemin, d) not in ignores and not FABRIQUES.get(d, set()) & noms]
    return [propres(fichiers), propres(dossiers), DEPOT if depot else REPERE if REPERES & noms else 0]


def propres(noms):
    """Écarte les noms mal encodés, que JSON et GNOME ne savent pas écrire."""
    return [n for n in noms if n.isascii() or not any("\ud800" <= c <= "\udfff" for c in n)]


class Liste:
    def __init__(self, ignores):
        self.ignores = {os.path.expanduser(i).rstrip("/") for i in ignores}
        self.dossiers = {}    # chemin : [date, fichiers, sous-dossiers, genre de projet]
        self.entrees = []     # (nom simplifié, nom, dossier)
        self.projets = []     # (nom simplifié, chemin)
        self.simples = {}     # chemin du dossier : le même, simplifié, sans le dossier personnel
        self.pret = False

    def charger(self):
        try:
            with open(LISTE, encoding="utf-8") as f:
                garde = json.load(f)
            if garde["version"] == VERSION and garde["ignores"] == sorted(self.ignores):
                self.dossiers = garde["dossiers"]
                self.preparer()
                self.pret = True
        except (OSError, ValueError, KeyError, TypeError):
            pass

    def actualiser(self):
        """Parcourt le dossier personnel. Renvoie vrai si quelque chose a changé."""
        disque = os.stat(MAISON).st_dev
        avant, apres, change, total = self.dossiers, {}, False, 0
        attente = [MAISON]
        while attente and total < MAX_ENTREES:
            chemin = attente.pop()
            try:
                etat = os.lstat(chemin)
            except OSError:
                change = True
                continue
            # Les disques réseau et les clés USB seraient trop lents.
            if etat.st_dev != disque:
                continue
            connu = avant.get(chemin)
            if not connu or connu[0] != etat.st_mtime_ns:
                connu = [etat.st_mtime_ns, *lire_dossier(chemin, self.ignores)]
                change = True
            apres[chemin] = connu
            total += len(connu[1]) + len(connu[2])
            attente += [os.path.join(chemin, d) for d in connu[2]]
        self.dossiers = apres
        if change or len(apres) != len(avant) or not self.pret:
            self.preparer()
            self.pret = True
            return True
        return False

    def preparer(self):
        entrees, projets, simples = [], [], {}
        # Un dossier vient toujours après son parent.
        dans_un_projet = set()
        for chemin, (_date, fichiers, dossiers, genre) in self.dossiers.items():
            simples[chemin] = simplifier(chemin[len(MAISON) + 1:])
            entrees += [(simplifier(n), n, chemin) for n in fichiers + dossiers]
            interieur = os.path.dirname(chemin) in dans_un_projet
            if chemin != MAISON and (genre == DEPOT or genre == REPERE and not interieur):
                projets.append((simplifier(os.path.basename(chemin)), chemin))
                interieur = True
            if interieur:
                dans_un_projet.add(chemin)
        # Remplacés d'un coup : une recherche peut avoir lieu en même temps.
        self.entrees, self.projets, self.simples = entrees, projets, simples

    def enregistrer(self):
        os.makedirs(CACHE, mode=0o700, exist_ok=True)
        provisoire = f"{LISTE}.{os.getpid()}"
        with open(os.open(provisoire, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
            json.dump({"version": VERSION, "ignores": sorted(self.ignores), "dossiers": self.dossiers}, f,
                      ensure_ascii=False, separators=(",", ":"))
        os.replace(provisoire, LISTE)

    def chercher(self, texte):
        mots = simplifier(texte).split()
        entier = " ".join(mots)
        # Une seule lettre donnerait presque tous les fichiers.
        if len(entier) < 2:
            return {"fichiers": [], "projets": []}
        entrees, simples = self.entrees, self.simples
        debuts = [re.compile(rf"(?<![^\W_]){re.escape(m)}") for m in mots]
        projets = [(noter(nom, debuts, entier), chemin) for nom, chemin in self.projets if all(m in nom for m in mots)]
        projets = [c for c in self.classer(projets) if os.path.isdir(c[0])][:MAX_PROJETS]
        deja = {chemin for chemin, _ in projets}

        trouves = []
        for nom, vrai, dossier in entrees:
            # Au moins un mot doit être dans le nom, les autres peuvent être dans le chemin.
            absents = [m for m in mots if m not in nom]
            if len(absents) < len(mots) and all(m in simples.get(dossier, "") for m in absents):
                chemin = f"{dossier}/{vrai}"
                if chemin not in deja:
                    trouves.append((noter(nom, debuts, entier) - simples.get(dossier, "").count("/"), chemin))
        fichiers = []
        for chemin, _ in self.classer(trouves):
            if os.path.lexists(chemin):
                fichiers.append({"chemin": chemin, "dossier": os.path.isdir(chemin)})
            if len(fichiers) == MAX_FICHIERS:
                break
        return {"fichiers": fichiers, "projets": [chemin for chemin, _ in projets]}

    @staticmethod
    def classer(notes):
        """Remonte les fichiers récents parmi les mieux notés."""
        notes.sort(key=lambda n: (-n[0], len(n[1]), n[1]))
        maintenant, classes = time.time(), []
        for note, chemin in notes[:80]:
            try:
                jours = (maintenant - os.stat(chemin).st_mtime) / 86400
            except OSError:
                continue
            classes.append((chemin, note + (15 if jours < 1 else 10 if jours < 7 else 5 if jours < 30 else 0)))
        classes.sort(key=lambda c: -c[1])
        return classes


def noter(nom, debuts, entier):
    if nom == entier or nom.rpartition(".")[0] == entier:
        return 100
    if nom.startswith(entier):
        return 80
    return 60 if all(d.search(nom) for d in debuts) else 40


def main():
    os.nice(5)
    liste = Liste(sys.argv[1:])
    liste.charger()
    derniere, verrou = None, threading.Lock()

    def repondre():
        with verrou:
            if derniere:
                reponse = {"n": derniere["n"], "pret": liste.pret, **liste.chercher(derniere["texte"])}
                try:
                    os.write(1, json.dumps(reponse).encode() + b"\n")
                except BrokenPipeError:
                    pass

    def actualiser():
        if liste.actualiser():
            repondre()
            liste.enregistrer()

    parcours = threading.Thread(target=actualiser)
    parcours.start()
    reste = b""
    while True:
        select.select([0], [], [])
        lu = os.read(0, 65536)
        if not lu:
            break
        # Pendant une frappe rapide, seule la dernière demande compte.
        *lignes, reste = (reste + lu).split(b"\n")
        if lignes:
            with verrou:
                derniere = json.loads(lignes[-1])
            repondre()
    parcours.join()


if __name__ == "__main__":
    main()
