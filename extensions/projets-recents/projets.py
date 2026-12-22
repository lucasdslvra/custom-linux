#!/usr/bin/env python3
"""Cherche les projets du PC et les écrit en JSON, du plus récent au plus ancien.

    ./projets.py    [{"chemin", "nom", "date", "editeur", "branche"}, ...]

Sources : l'historique de VS Code et de ses dérivés, de Zed et des éditeurs JetBrains,
puis les dépôts Git du dossier personnel. Rien n'est modifié.
"""
import json
import os
import re
import sqlite3
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import unquote, urlsplit

MAISON = Path.home()
CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or MAISON / ".config")
DONNEES = Path(os.environ.get("XDG_DATA_HOME") or MAISON / ".local/share")
FLATPAK = MAISON / ".var/app"

PROFONDEUR = 4  # ~/Documents/clients/site/api est trouvé, pas plus bas
IGNORES = {"node_modules", "vendor", "target", "venv", "__pycache__", "snap"}
DUREE_MAX = 3  # secondes passées à chercher des dépôts, au plus
NOMBRE_MAX = 200


def chemin_local(adresse):
    """Chemin d'une adresse file://, ou None pour un projet distant (SSH, conteneur)."""
    morceaux = urlsplit(adresse)
    if morceaux.scheme != "file" or morceaux.netloc:
        return None
    return unquote(morceaux.path)


def vscode():
    # Chaque dossier de workspaceStorage correspond à un projet déjà ouvert.
    for config in [CONFIG, *FLATPAK.glob("*/config")]:
        for fiche in config.glob("*/User/workspaceStorage/*/workspace.json"):
            try:
                contenu = json.loads(fiche.read_text(encoding="utf-8"))
                adresse = contenu.get("folder") or contenu.get("workspace")
                chemin = chemin_local(adresse) if isinstance(adresse, str) else None
                etat = fiche.with_name("state.vscdb")
                date = (etat if etat.exists() else fiche).stat().st_mtime
            except (OSError, ValueError, AttributeError):
                continue
            # Un espace de travail sans nom est un fichier interne de l'éditeur.
            if chemin and not Path(chemin).is_relative_to(config):
                yield chemin, date, fiche.parents[3].name


def zed():
    for donnees in [DONNEES, *FLATPAK.glob("*/data")]:
        for canal, nom in (("stable", "Zed"), ("preview", "Zed Preview")):
            base = donnees / f"zed/db/0-{canal}/db.sqlite"
            if not base.exists():
                continue
            try:
                connexion = sqlite3.connect(f"{base.as_uri()}?mode=ro", uri=True, timeout=1)
                try:
                    lignes = connexion.execute(
                        "SELECT paths, CAST(strftime('%s', timestamp) AS INTEGER) FROM workspaces "
                        "WHERE paths IS NOT NULL AND remote_connection_id IS NULL").fetchall()
                finally:
                    connexion.close()
            except sqlite3.Error as erreur:
                print(f"Historique de {nom} illisible : {erreur}", file=sys.stderr)
                continue
            for chemins, date in lignes:
                for chemin in chemins.split("\n"):
                    if chemin and Path(chemin).is_dir():
                        yield chemin, date or 0, nom


def jetbrains():
    for config in [CONFIG, *FLATPAK.glob("*/config")]:
        for marque in ("JetBrains", "Google"):
            for fiche in config.glob(f"{marque}/*/options/recentProjects.xml"):
                try:
                    racine = ET.parse(fiche).getroot()
                except (OSError, ET.ParseError):
                    continue
                editeur = re.sub(r"[\d.]+$", "", fiche.parents[1].name)
                for entree in racine.iter("entry"):
                    dates = [int(o.get("value")) for o in entree.iter("option")
                             if o.get("name") in ("projectOpenTimestamp", "activationTimestamp")
                             and (o.get("value") or "").isdigit()]
                    chemin = (entree.get("key") or "").replace("$USER_HOME$", str(MAISON))
                    if chemin.startswith("/"):
                        yield chemin, max(dates, default=0) / 1000, editeur


def depots():
    """Dépôts Git du dossier personnel, sans entrer dans les dossiers cachés ni dans un dépôt."""
    fin = time.monotonic() + DUREE_MAX
    niveau = [MAISON]
    for _ in range(PROFONDEUR):
        suivants = []
        for dossier in niveau:
            if time.monotonic() > fin:
                return
            try:
                with os.scandir(dossier) as contenu:
                    enfants = [e for e in contenu if not e.name.startswith(".") and e.name not in IGNORES
                               and e.is_dir(follow_symlinks=False)]
            except OSError:
                continue
            for enfant in enfants:
                if os.path.exists(os.path.join(enfant.path, ".git")):
                    yield enfant.path
                else:
                    suivants.append(enfant.path)
        niveau = suivants


def git(dossier):
    """(branche, date du dernier changement de commit ou de branche), sans lancer git."""
    depot = dossier / ".git"
    try:
        if depot.is_file():  # copie de travail créée par « git worktree »
            depot = dossier / depot.read_text(encoding="utf-8").removeprefix("gitdir:").strip()
        tete = (depot / "HEAD").read_text(encoding="utf-8").strip()
    except (OSError, ValueError):
        return "", 0
    branche = tete.removeprefix("ref: refs/heads/") if tete.startswith("ref: ") else tete[:7]
    for fichier in ("logs/HEAD", "HEAD"):
        try:
            return branche, (depot / fichier).stat().st_mtime
        except OSError:
            continue
    return branche, 0


def projets():
    trouves = {}
    for source in (vscode, zed, jetbrains):
        for chemin, date, editeur in source():
            chemin = os.path.realpath(chemin)
            if chemin in ("/", str(MAISON)) or not os.path.exists(chemin):
                continue
            ancien = trouves.get(chemin)
            if not ancien or date > ancien["date"]:
                trouves[chemin] = {"chemin": chemin, "date": date, "editeur": editeur}
    for chemin in depots():
        chemin = os.path.realpath(chemin)
        trouves.setdefault(chemin, {"chemin": chemin, "date": 0, "editeur": ""})

    for projet in trouves.values():
        chemin = Path(projet["chemin"])
        projet["nom"] = chemin.name.removesuffix(".code-workspace")
        projet["branche"], date = git(chemin if chemin.is_dir() else chemin.parent)
        projet["date"] = int(max(projet["date"], date))
    return sorted(trouves.values(), key=lambda p: (-p["date"], p["nom"].lower()))[:NOMBRE_MAX]


if __name__ == "__main__":
    json.dump(projets(), sys.stdout)
