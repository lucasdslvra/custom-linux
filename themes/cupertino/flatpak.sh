#!/usr/bin/env bash
# Permet à toutes les applis Flatpak de lire le thème (lecture seule).
#   ./flatpak.sh            donne l'accès
#   ./flatpak.sh annuler    remet les autorisations d'avant
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
source ./lib.sh
GLOBAL="${XDG_DATA_HOME:-$HOME/.local/share}/flatpak/overrides/global"

if [ "${1:-}" = annuler ]; then
  if [ -e "$SAVE/flatpak" ]; then
    # Un fichier vide veut dire qu'il n'y avait aucune autorisation avant.
    if [ -s "$SAVE/flatpak" ]; then cp "$SAVE/flatpak" "$GLOBAL"; else rm -f "$GLOBAL"; fi
    mv "$SAVE/flatpak" "$SAVE/flatpak.ancien"
  fi
  exit 0
fi

command -v flatpak >/dev/null || exit 0
mkdir -p "$SAVE"
if [ ! -e "$SAVE/flatpak" ]; then
  if [ -e "$GLOBAL" ]; then cp "$GLOBAL" "$SAVE/flatpak"; else : > "$SAVE/flatpak"; fi
fi
flatpak override --user --filesystem=xdg-config/gtk-4.0:ro --filesystem=~/.themes:ro
echo "Les applis Flatpak peuvent lire le thème."
