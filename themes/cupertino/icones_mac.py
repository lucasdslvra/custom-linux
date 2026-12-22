#!/usr/bin/env python3
"""Crée un petit thème d'icônes qui complète le pack MacTahoe.

Pour chaque appli installée dont l'icône n'est pas dans le pack, l'icône d'origine
est posée sur le carré arrondi de macOS, comme Tahoe le fait avec les applis qui
n'ont pas d'icône au bon format. Les icônes d'origine ne sont pas modifiées.
"""
import argparse
import base64
import configparser
import math
import os
import re
import shutil
from pathlib import Path

# Applis présentes dans le pack sous un autre nom.
ALIAS = {
    "claude-desktop": "claude",
    "docker-desktop": "docker",
    "yelp": "help-browser",
    "org.gnome.Yelp": "help-browser",
}

HOME = Path.home()
DATA_DIRS = [Path(os.environ.get("XDG_DATA_HOME") or HOME / ".local/share")]
DATA_DIRS += [Path(p) for p in (os.environ.get("XDG_DATA_DIRS") or "/usr/local/share:/usr/share").split(":") if p]
for extra in (HOME / ".local/share/flatpak/exports/share", Path("/var/lib/flatpak/exports/share"),
              Path("/var/lib/snapd/desktop")):
    if extra not in DATA_DIRS:
        DATA_DIRS.append(extra)


def installed_icons():
    """Renvoie {valeur de Icon=: nom de l'appli} pour les applis visibles."""
    found, seen = {}, set()
    for data in DATA_DIRS:
        for desktop in sorted((data / "applications").glob("**/*.desktop")):
            if desktop.name in seen:
                continue
            seen.add(desktop.name)
            parser = configparser.ConfigParser(interpolation=None, strict=False)
            parser.optionxform = str
            try:
                parser.read(desktop, encoding="utf-8")
                entry = parser["Desktop Entry"]
            except (configparser.Error, KeyError, UnicodeDecodeError, OSError):
                continue
            if "true" in (entry.get("NoDisplay", "").lower(), entry.get("Hidden", "").lower()):
                continue
            icon = entry.get("Icon", "").strip()
            if icon:
                found.setdefault(icon, entry.get("Name", desktop.stem))
    return found


def pack_icons(dest, base):
    icons = {}
    for theme in (base, "MacTahoe"):
        for folder in ("apps/scalable", "preferences/32", "categories/32", "devices/scalable", "places/scalable"):
            for path in (dest / theme / folder).glob("*.svg"):
                icons.setdefault(path.stem, path)
    return icons


def find_original(name):
    """Cherche la meilleure image d'origine : SVG d'abord, sinon le plus grand PNG."""
    best, best_size = None, 0
    for data in DATA_DIRS:
        root = data / "icons/hicolor"
        svg = root / "scalable/apps" / f"{name}.svg"
        if svg.is_file():
            return svg
        for png in root.glob(f"*/apps/{name}.png"):
            match = re.match(r"(\d+)x\d+(?:@(\d))?", png.parent.parent.name)
            size = int(match[1]) * int(match[2] or 1) if match else 0
            if size > best_size:
                best, best_size = png, size
    if best:
        return best
    for data in DATA_DIRS:
        for ext in ("svg", "png"):
            path = data / "pixmaps" / f"{name}.{ext}"
            if path.is_file():
                return path
    return None


def squircle(cx, cy, r, n=5.0, steps=96):
    """Carré arrondi continu, la forme des icônes de macOS."""
    points = []
    for i in range(steps):
        t = 2 * math.pi * i / steps
        c, s = math.cos(t), math.sin(t)
        points.append(f"{cx + r * math.copysign(abs(c) ** (2 / n), c):.2f},"
                      f"{cy + r * math.copysign(abs(s) ** (2 / n), s):.2f}")
    return "M" + " L".join(points) + "Z"


def make_mac_icon(source):
    kind = "svg+xml" if source.suffix == ".svg" else "png"
    data = base64.b64encode(source.read_bytes()).decode()
    return f"""<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="64" height="64" viewBox="0 0 64 64">
<defs>
<linearGradient id="fond" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dcdce2"/></linearGradient>
<linearGradient id="bord" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".2"/><stop offset="1" stop-color="#ffffff" stop-opacity=".9"/></linearGradient>
</defs>
<path d="{squircle(32, 32.8, 28)}" fill="#000000" opacity=".18"/>
<path d="{squircle(32, 32, 28)}" fill="url(#fond)"/>
<image x="12" y="12" width="40" height="40" preserveAspectRatio="xMidYMid meet" xlink:href="data:image/{kind};base64,{data}"/>
<path d="{squircle(32, 32, 27.6)}" fill="none" stroke="url(#bord)" stroke-width=".8"/>
</svg>
"""


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--base", required=True)
    args.add_argument("--nom", required=True)
    args.add_argument("--dest", required=True, type=Path)
    opt = args.parse_args()

    theme = opt.dest / opt.nom
    apps = theme / "apps/scalable"
    apps.mkdir(parents=True, exist_ok=True)
    (theme / "index.theme").write_text(
        f"[Icon Theme]\nName={opt.nom}\nComment=Icones facon macOS Tahoe\n"
        f"Inherits={opt.base},MacTahoe,Adwaita,hicolor\nDirectories=apps/scalable\n\n"
        "[apps/scalable]\nSize=64\nMinSize=8\nMaxSize=512\nType=Scalable\nContext=Applications\n",
        encoding="utf-8")

    pack = pack_icons(opt.dest, opt.base)
    in_pack, made, skipped = 0, [], []
    for icon, app in sorted(installed_icons().items()):
        if icon.startswith("/"):
            # Icône donnée par un chemin : un thème ne peut pas la remplacer.
            skipped.append(app)
            continue
        name = re.sub(r"\.(svg|png|xpm)$", "", icon)
        if name in pack:
            in_pack += 1
        elif ALIAS.get(name) in pack:
            shutil.copyfile(pack[ALIAS[name]], apps / f"{name}.svg")
            in_pack += 1
        elif (source := find_original(name)) is not None:
            (apps / f"{name}.svg").write_text(make_mac_icon(source), encoding="utf-8")
            made.append(app)
        else:
            skipped.append(app)

    print(f"{in_pack} applis ont une icône du pack.")
    if made:
        print(f"{len(made)} mises au format Mac : {', '.join(made)}")
    if skipped:
        print(f"{len(skipped)} gardent leur icône : {', '.join(skipped)}")


if __name__ == "__main__":
    main()
