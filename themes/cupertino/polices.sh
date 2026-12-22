#!/usr/bin/env bash
# Télécharge les polices d'Apple depuis le site d'Apple et les active.
#   ./polices.sh            installe et active
#   ./polices.sh annuler    remet les polices d'avant
#
# Leur licence, à lire sur https://developer.apple.com/fonts/, limite leur usage
# à la création de maquettes pour les systèmes d'Apple.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
source ./lib.sh
DEST="$HOME/.local/share/fonts/Apple-Cupertino"
SITE=https://devimages-cdn.apple.com/design/resources/download
FAMILLES="SF-Pro SF-Mono NY SF-Compact SF-Arabic SF-Armenian SF-Georgian SF-Hebrew"

if [ "${1:-}" = annuler ]; then
  remettre "$SAVE/polices"
  ranger "$DEST"
  fc-cache -f >/dev/null 2>&1 || true
  exit 0
fi

Z=$(command -v 7z || command -v 7zz || true)
[ -n "$Z" ] || { echo "Il manque 7-Zip : sudo dnf install 7zip"; exit 1; }

# Un .dmg contient un .pkg, qui contient une archive « Payload », qui contient les polices.
extraire() { # image.dmg dossier
  local dir="$2" f n=0
  mkdir -p "$dir/0"
  "$Z" x -y -o"$dir/0" "$1" >/dev/null || true
  while [ $n -lt 5 ]; do
    if [ -n "$(find "$dir/$n" -type f \( -iname '*.otf' -o -iname '*.ttf' \) -print -quit)" ]; then return 0; fi
    mkdir -p "$dir/$((n + 1))"
    while IFS= read -r f; do
      "$Z" x -y -o"$dir/$((n + 1))" "$f" >/dev/null || true
    done < <(find "$dir/$n" -type f \( -iname '*.pkg' -o -iname 'Payload*' -o -iname '*.hfs*' -o -iname '*.cpio' \))
    n=$((n + 1))
  done
  return 1
}

mkdir -p "$DEST" "$CACHE/polices"
rate=""
for f in $FAMILLES; do
  if [ -d "$DEST/$f" ]; then echo "$f : déjà installée"; continue; fi
  echo "$f : téléchargement..."
  if curl -fL --retry 3 --progress-bar -o "$CACHE/polices/$f.dmg" "$SITE/$f.dmg" \
     && extraire "$CACHE/polices/$f.dmg" "$CACHE/polices/$f"; then
    mkdir -p "$DEST/$f"
    find "$CACHE/polices/$f" -type f \( -iname '*.otf' -o -iname '*.ttf' \) -exec cp -t "$DEST/$f" {} +
  else
    rate="$rate $f"
  fi
done
fc-cache -f "$DEST"

sauver "$SAVE/polices" font-name document-font-name monospace-font-name
if [ -n "$(fc-list 'SF Pro Text' family)" ]; then
  gsettings set $I font-name 'SF Pro Text 11'
  gsettings set $I document-font-name 'SF Pro Text 11'
fi
if [ -n "$(fc-list 'SF Mono' family)" ]; then
  gsettings set $I monospace-font-name 'SF Mono 11'
fi
if [ -n "$rate" ]; then echo "Non installées :$rate"; exit 1; fi
echo "Polices installées et activées."
echo "Les fichiers téléchargés (environ 2 Go) ne servent plus : tu peux supprimer le dossier $CACHE/polices"
