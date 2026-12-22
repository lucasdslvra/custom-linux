#!/usr/bin/env bash
# Remet les réglages d'avant et retire le thème Cupertino.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
CONF="${XDG_CONFIG_HOME:-$HOME/.config}/gtk-4.0"
SAVE="${XDG_STATE_HOME:-$HOME/.local/state}/cupertino-theme"
source ./lib.sh
[ -e "$SAVE/reglages" ] || { echo "Aucune sauvegarde trouvée : rien à remettre."; exit 1; }

old() { sed -n "s/^$1=//p" "$SAVE/reglages"; }
gsettings set org.gnome.desktop.interface gtk-theme "$(old gtk-theme)"
gsettings set org.gnome.desktop.interface color-scheme "$(old color-scheme)"
gsettings set org.gnome.desktop.wm.preferences button-layout "$(old button-layout)"
shell_theme set "$(old shell-theme)" 2>/dev/null || true

../../outils/extension.sh retirer cupertino
./barre.sh annuler
python3 ./editeurs.py annuler
./spotify.sh annuler
./flatpak.sh annuler
./flou.sh annuler
./icones.sh annuler
./polices.sh annuler
rm -f "$CONF/gtk.css"
for f in gtk.css gtk-dark.css; do
  if [ -e "$SAVE/gtk-4.0/$f" ] || [ -L "$SAVE/gtk-4.0/$f" ]; then mv "$SAVE/gtk-4.0/$f" "$CONF/"; fi
done
rm -rf "$HOME/.themes/Cupertino-Dark" "$HOME/.themes/Cupertino-Light"
rm -f "$SAVE/reglages"
echo "Réglages d'avant remis, thème retiré."
echo "Les icônes et polices retirées sont rangées dans $SAVE/retire ; le pack MacTahoe reste dans ~/.local/share/icons."
