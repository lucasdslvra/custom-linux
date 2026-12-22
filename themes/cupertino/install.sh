#!/usr/bin/env bash
# Installe et active le thème Cupertino pour l'utilisateur courant (sans sudo).
#   ./install.sh sombre     (par défaut)
#   ./install.sh clair
# ./uninstall.sh remet tes réglages d'avant.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

case "${1:-sombre}" in
  sombre|dark)  V=Dark;  SCHEME=prefer-dark; N=sombre ;;
  clair|light)  V=Light; SCHEME=default; N=clair ;;
  *) echo "Usage : ./install.sh [sombre|clair]"; exit 1 ;;
esac

THEME="Cupertino-$V"
CONF="${XDG_CONFIG_HOME:-$HOME/.config}/gtk-4.0"
SAVE="${XDG_STATE_HOME:-$HOME/.local/state}/cupertino-theme"
UUID="user-theme@gnome-shell-extensions.gcampax.github.com"
source ./lib.sh

# 1. Première installation : on note les réglages actuels pour pouvoir revenir en arrière.
if [ ! -e "$SAVE/reglages" ]; then
  mkdir -p "$SAVE/gtk-4.0"
  for f in gtk.css gtk-dark.css; do
    if [ -e "$CONF/$f" ] || [ -L "$CONF/$f" ]; then mv "$CONF/$f" "$SAVE/gtk-4.0/"; fi
  done
  {
    echo "gtk-theme=$(gsettings get org.gnome.desktop.interface gtk-theme)"
    echo "color-scheme=$(gsettings get org.gnome.desktop.interface color-scheme)"
    echo "button-layout=$(gsettings get org.gnome.desktop.wm.preferences button-layout)"
    echo "shell-theme=$(shell_theme get 2>/dev/null || echo "''")"
  } > "$SAVE/reglages"
  echo "Réglages actuels sauvegardés dans $SAVE"
fi

# 2. Copie des fichiers.
mkdir -p "$HOME/.themes" "$CONF"
cp -rT themes/Cupertino-Dark  "$HOME/.themes/Cupertino-Dark"
cp -rT themes/Cupertino-Light "$HOME/.themes/Cupertino-Light"
cp --remove-destination themes/gtk-4.0/gtk.css "$CONF/gtk.css"
# Le flou des fenêtres et de leurs menus n'existe qu'à partir de GNOME 51.
GNOME=$(gnome-shell --version 2>/dev/null | grep -oE '[0-9]+' | head -1 || true)
if [ "${GNOME:-0}" -ge 51 ]; then
  cat themes/gtk-4.0/flou.css >> "$CONF/gtk.css"
else
  echo "GNOME ${GNOME:-inconnu} : fenêtres sans flou (il faut GNOME 51)."
fi

# 3. Activation.
gsettings set org.gnome.desktop.interface color-scheme "$SCHEME"
gsettings set org.gnome.desktop.interface gtk-theme "$THEME"
gsettings set org.gnome.desktop.wm.preferences button-layout 'close,minimize,maximize:'

# 4. Verre et flou de la barre, des menus et du dock.
BLUR="blur-my-shell@aunetx"
if gnome-extensions info "$BLUR" >/dev/null 2>&1; then
  ./flou.sh "$N"
  gnome-extensions enable "$BLUR" 2>/dev/null || true
else
  echo "Pour le flou des menus et du dock, installe l'extension Blur my Shell (version 80 ou plus)"
  echo "  https://extensions.gnome.org/extension/3193/blur-my-shell/"
  echo "puis relance ./install.sh $N"
fi

# 5. Icônes des applis en arrière-plan, à côté de la pomme.
./barre.sh

# 6. Extension Cupertino : bouton clair / sombre, économie d'énergie, boutons des applis Electron.
../../outils/extension.sh installer cupertino

# 7. Barre de titre native dans VS Code et ses dérivés.
python3 ./editeurs.py

# Les applis Flatpak sont isolées : on leur permet de lire le thème, sans pouvoir le modifier.
./flatpak.sh
# Spotify : barre du thème à la place de sa barre bleue.
./spotify.sh

# 8. Thème de GNOME Shell.
if shell_theme set "$THEME" 2>/dev/null; then
  gnome-extensions enable "$UUID" 2>/dev/null || true
  echo "Thème $THEME activé."
  echo "Ferme et rouvre tes applis pour voir les nouvelles fenêtres."
else
  echo
  echo "Les applis sont prêtes, mais la barre du haut demande l'extension User Themes :"
  echo "  sudo dnf install gnome-shell-extension-user-theme"
  echo "Ferme ensuite ta session, reconnecte-toi, puis relance ./install.sh ${1:-sombre}"
fi
