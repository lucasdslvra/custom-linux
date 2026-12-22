#!/usr/bin/env bash
# Donne à Spotify (Flatpak) la barre de titre du thème, à la place de sa barre bleue.
# Sous Wayland, Spotify dessine lui-même cette barre, qu'aucun thème ne peut changer.
# Lancé avec X11, il laisse GNOME dessiner la barre, avec les boutons rouge, jaune et vert.
#   ./spotify.sh            applique
#   ./spotify.sh annuler    remet les réglages d'avant
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
source ./lib.sh
APPLI=com.spotify.Client
DROITS="${XDG_DATA_HOME:-$HOME/.local/share}/flatpak/overrides/$APPLI"
OPTIONS="$HOME/.var/app/$APPLI/config/spotify-flags.conf"
COPIE="$SAVE/spotify"

# garder FICHIER NOM : une copie vide veut dire que le fichier n'existait pas.
garder() { if [ -e "$1" ]; then cp "$1" "$COPIE/$2"; else : > "$COPIE/$2"; fi; }
rendre() { if [ -s "$COPIE/$2" ]; then cp "$COPIE/$2" "$1"; else rm -f "$1"; fi; }

if [ "${1:-}" = annuler ]; then
  if [ -d "$COPIE" ]; then
    rendre "$DROITS" droits
    rendre "$OPTIONS" options
    ranger "$COPIE"
  fi
  exit 0
fi

command -v flatpak >/dev/null || exit 0
flatpak info "$APPLI" >/dev/null 2>&1 || exit 0

if [ ! -d "$COPIE" ]; then
  mkdir -p "$COPIE"
  garder "$DROITS" droits
  garder "$OPTIONS" options
fi
flatpak override --user --socket=x11 "$APPLI"

mkdir -p "$(dirname "$OPTIONS")"
touch "$OPTIONS"
# On garde les autres options. Une ligne vide empêcherait Spotify de lire la suite.
autres=$(grep -vE '^--ozone-platform(-hint)?=|^[[:space:]]*$' "$OPTIONS" || true)
{
  if [ -n "$autres" ]; then echo "$autres"; fi
  echo "--ozone-platform=x11"
} > "$OPTIONS"
echo "Spotify prendra la barre de titre du thème. Quitte-le complètement, puis rouvre-le."
