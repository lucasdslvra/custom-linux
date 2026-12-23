#!/usr/bin/env bash
# Installe Sushi si besoin, puis lui ajoute l'aperçu des dossiers, des archives et du Markdown.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/sushi/plugins-1"
PAQUETS=(sushi bsdtar webkitgtk6.0)

nouveau=
rpm -q sushi >/dev/null || nouveau=1
if ! rpm -q "${PAQUETS[@]}" >/dev/null; then
  echo "Installation de ce qui manque parmi : ${PAQUETS[*]} (sudo requis)"
  sudo dnf install -y "${PAQUETS[@]}"
fi
version=$(rpm -q --qf '%{VERSION}' sushi)
if [ "${version%%.*}" -lt 51 ]; then
  echo "Il faut Sushi 51 ou plus récent (GNOME 51). Version trouvée : $version"
  exit 1
fi

mkdir -p "$DEST"
for module in modules/*; do
  cible="$DEST/$(basename "$module")"
  if [ -e "$cible" ] && [ ! -L "$cible" ]; then
    echo "$cible existe déjà et ne vient pas de ce dépôt : déplace-le, puis relance."
    exit 1
  fi
  ln -sfn "$PWD/$module" "$cible"
done
# Sushi ne lit ses modules qu'au démarrage ; il se relance tout seul au prochain aperçu.
pkill -f NautilusPreviewer || true

echo "Coup d'œil est prêt : dans Fichiers, choisis un fichier et appuie sur Espace."
if [ -n "$nouveau" ]; then echo "Ferme d'abord Fichiers complètement avec : nautilus -q"; fi
