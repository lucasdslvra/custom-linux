#!/usr/bin/env python3
"""Donne une taille aux curseurs SVG de MacTahoe qui n'en ont pas.

GNOME 51 dessine les curseurs depuis cursors_scalable. Sans width ni height,
l'image fait 0 x 0 et la souris disparaît (loupe, croix, interdit...).

    python3 curseurs.py DOSSIER_DU_THEME...
"""
import re
import sys
from pathlib import Path

TAILLE = 32  # celle des autres curseurs du pack
BALISE = re.compile(r"<svg\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*>")


def corriger(svg):
    texte = svg.read_bytes().decode("utf-8")
    balise = BALISE.search(texte)
    if not balise or not re.search(r"\sviewBox\s*=", balise[0]):
        return False
    manque = [n for n in ("width", "height") if not re.search(rf"\s{n}\s*=", balise[0])]
    if not manque:
        return False
    ajout = "".join(f' {n}="{TAILLE}"' for n in manque)
    debut = balise.start() + len("<svg")
    svg.write_bytes((texte[:debut] + ajout + texte[debut:]).encode("utf-8"))
    return True


fichiers = {s.resolve() for d in sys.argv[1:] for s in Path(d, "cursors_scalable").rglob("*.svg") if s.exists()}
corriges = [s for s in sorted(fichiers) if corriger(s)]
print(f"Curseurs réparés : {len(corriges)}")
