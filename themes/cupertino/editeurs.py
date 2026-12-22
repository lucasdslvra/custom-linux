#!/usr/bin/env python3
"""Force la barre de titre native dans VS Code et tous ses dérivés (Cursor, Antigravity...).

    ./editeurs.py            applique le réglage dans chaque éditeur installé
    ./editeurs.py annuler    remet les valeurs d'avant

Le thème colore alors leurs boutons en rouge, jaune et vert. Les commentaires et la mise
en forme de settings.json sont conservés.
"""
import json
import os
import re
import sys
from pathlib import Path

CONFIG = Path(os.environ.get("XDG_CONFIG_HOME") or Path.home() / ".config")
ETAT = Path(os.environ.get("XDG_STATE_HOME") or Path.home() / ".local/state")
SAUVEGARDE = ETAT / "cupertino-theme/editeurs.json"
# Sans le deuxième réglage, l'éditeur garde sa propre barre sous la barre native.
REGLAGES = {"window.titleBarStyle": '"native"', "window.customTitleBarVisibility": '"never"'}

JETON = re.compile(r'"(?:\\.|[^"\\])*"|//[^\n]*|/\*.*?\*/|[{}\[\],:]|[^\s{}\[\],:"/]+|\s+|/', re.S)


def entrees(texte):
    """Clés du premier niveau : {clé: (début clé, début valeur, fin valeur)}."""
    niveau, cle, valeur, trouvees = 0, None, None, {}
    for jeton in JETON.finditer(texte):
        t = jeton.group()
        if t.isspace() or t.startswith(("//", "/*")):
            continue
        if niveau == 1 and t in ",}":
            if cle and valeur:
                trouvees[cle[0]] = (cle[1], *valeur)
            cle = valeur = None
        elif niveau == 1 and cle is None and t.startswith('"'):
            cle = (json.loads(t), jeton.start())
        elif cle and not (niveau == 1 and t == ":"):
            valeur = (valeur[0] if valeur else jeton.start(), jeton.end())
        niveau += (t in "{[") - (t in "}]")
    if niveau != 0:
        raise ValueError("accolades non fermées")
    return trouvees


def ecrire(texte, cle, valeur):
    """Change une clé, l'ajoute, ou la retire si valeur vaut None."""
    trouvees = entrees(texte)
    if cle in trouvees:
        debut, v1, v2 = trouvees[cle]
        if valeur is not None:
            return texte[:v1] + valeur + texte[v2:]
        suite = re.match(r"\s*,[ \t]*\n?[ \t]*", texte[v2:])
        if suite:
            return texte[:debut] + texte[v2 + suite.end():]
        return re.sub(r",?\s*$", "", texte[:debut]) + texte[v2:]
    if valeur is None:
        return texte
    accolade = next(j.start() for j in JETON.finditer(texte) if j.group() == "{")
    virgule = "," if trouvees else ""
    return f'{texte[:accolade + 1]}\n    "{cle}": {valeur}{virgule}{texte[accolade + 1:]}'


def main():
    annuler = sys.argv[1:] == ["annuler"]
    if sys.argv[1:] and not annuler:
        sys.exit(__doc__)
    anciens = json.loads(SAUVEGARDE.read_text()) if SAUVEGARDE.exists() else {}

    # Tous les dérivés de VS Code rangent leurs réglages de la même façon.
    editeurs = {d.parent.parent.name for d in CONFIG.glob("*/User/globalStorage")}
    for nom in sorted(anciens if annuler else editeurs):
        if not (CONFIG / nom / "User").is_dir():
            continue
        fichier = CONFIG / nom / "User/settings.json"
        texte = fichier.read_text(encoding="utf-8") if fichier.exists() else ""
        texte = texte if texte.strip() else "{\n}\n"
        try:
            trouvees = entrees(texte)
            if not annuler:
                anciens.setdefault(nom, {
                    cle: texte[slice(*trouvees[cle][1:])] if cle in trouvees else None
                    for cle in REGLAGES})
            for cle, valeur in (anciens[nom] if annuler else REGLAGES).items():
                texte = ecrire(texte, cle, valeur)
            entrees(texte)
        except (ValueError, StopIteration) as erreur:
            print(f"{nom} : settings.json illisible ({erreur}), je n'y touche pas.")
            anciens.pop(nom, None)
            continue
        if not annuler:
            SAUVEGARDE.parent.mkdir(parents=True, exist_ok=True)
            SAUVEGARDE.write_text(json.dumps(anciens, indent=2))
        fichier.write_text(texte, encoding="utf-8")
        print(f"{nom} : {'réglages remis' if annuler else 'barre de titre native activée'}.")

    if annuler and SAUVEGARDE.exists():
        SAUVEGARDE.rename(SAUVEGARDE.with_suffix(".ancien"))


if __name__ == "__main__":
    main()
