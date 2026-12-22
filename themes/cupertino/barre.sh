#!/usr/bin/env bash
# Affiche les icônes des applis en arrière-plan à côté de la pomme.
#   ./barre.sh            applique les réglages (les anciens sont sauvegardés)
#   ./barre.sh annuler    remet les réglages d'avant
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
source ./lib.sh
TRAY=/org/gnome/shell/extensions/appindicator/
UUID=appindicatorsupport@rgcjonas.gmail.com

if [ "${1:-}" = annuler ]; then
  if [ -e "$SAVE/barre.dconf" ]; then
    dconf reset -f "$TRAY"
    dconf load "$TRAY" < "$SAVE/barre.dconf"
    mv "$SAVE/barre.dconf" "$SAVE/barre.dconf.ancien"
  fi
  exit 0
fi

if ! gnome-extensions info "$UUID" >/dev/null 2>&1; then
  echo "Pour voir les applis en arrière-plan à côté de la pomme :"
  echo "  sudo dnf install gnome-shell-extension-appindicator"
  echo "Ferme ensuite ta session, reconnecte-toi, puis relance ./barre.sh"
  exit 0
fi

mkdir -p "$SAVE"
[ -e "$SAVE/barre.dconf" ] || dconf dump "$TRAY" > "$SAVE/barre.dconf"
# Taille, opacité et couleurs d'origine : une taille de 4 ou une opacité de 0 rend les icônes invisibles.
for k in icon-size icon-opacity icon-brightness icon-contrast icon-saturation; do dconf reset "$TRAY$k"; done
dconf write "${TRAY}tray-pos" "'left'"
gnome-extensions enable "$UUID" 2>/dev/null || true
echo "Icônes des applis en arrière-plan affichées à côté de la pomme."
