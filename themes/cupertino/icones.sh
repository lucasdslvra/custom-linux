#!/usr/bin/env bash
# Icônes et curseurs façon macOS Tahoe.
#   ./icones.sh sombre | clair     installe et active
#   ./icones.sh annuler            remet les icônes d'avant
#
# Les icônes viennent du pack libre MacTahoe (vinceliuice, licence GPL 3).
# Les applis absentes du pack reçoivent un fond arrondi de Mac (voir icones_mac.py).
# Relance ce script après avoir installé une nouvelle appli.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
source ./lib.sh
DEST="$HOME/.local/share/icons"
VERSION=839848b9a8a38a92a6936e30c4abe35cc6f2546d

case "${1:-sombre}" in
  sombre|dark) V=Dark ;;
  clair|light) V=Light ;;
  annuler)
    remettre "$SAVE/icones"
    ranger "$DEST/Cupertino-Dark" "$DEST/Cupertino-Light"
    exit 0 ;;
  *) echo "Usage : ./icones.sh [sombre|clair|annuler]"; exit 1 ;;
esac

sauver "$SAVE/icones" icon-theme cursor-theme cursor-size

if [ ! -e "$DEST/MacTahoe-dark/index.theme" ] || [ ! -e "$DEST/MacTahoe-light/index.theme" ]; then
  mkdir -p "$CACHE" "$DEST"
  if [ ! -d "$CACHE/MacTahoe-icon-theme-$VERSION" ]; then
    echo "Téléchargement du pack MacTahoe..."
    curl -fL --retry 3 --progress-bar "https://codeload.github.com/vinceliuice/MacTahoe-icon-theme/tar.gz/$VERSION" \
      -o "$CACHE/mactahoe.tar.gz"
    tar xzf "$CACHE/mactahoe.tar.gz" -C "$CACHE"
  fi
  echo "Installation des icônes..."
  "$CACHE/MacTahoe-icon-theme-$VERSION/install.sh" --dest "$DEST" > "$CACHE/icones.log" 2>&1 \
    || { tail -5 "$CACHE/icones.log"; echo "L'installation du pack a échoué."; exit 1; }
fi

# Sans taille, GNOME 51 rend certains curseurs invisibles (loupe, croix...).
python3 curseurs.py "$DEST/MacTahoe" "$DEST/MacTahoe-dark" "$DEST/MacTahoe-light"

# Les deux variantes : le bouton clair / sombre de GNOME passe de l'une à l'autre.
python3 icones_mac.py --base MacTahoe-dark --nom Cupertino-Dark --dest "$DEST"
python3 icones_mac.py --base MacTahoe-light --nom Cupertino-Light --dest "$DEST"

gsettings set $I icon-theme "Cupertino-$V"
gsettings set $I cursor-theme MacTahoe
gsettings set $I cursor-size 24
echo "Icônes et curseurs activés."
