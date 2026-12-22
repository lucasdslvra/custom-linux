#!/usr/bin/env bash
# Régénère le dossier themes/ à partir de src/ (nécessite : sudo dnf install sassc).
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
command -v sassc >/dev/null || { echo "Il manque sassc : sudo dnf install sassc"; exit 1; }

tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
compile() { # variante, source, sortie
  { printf '$variant: "%s";\n' "$1"; cat "$2"; } > "$tmp/in.scss"
  sassc -t expanded "$tmp/in.scss" "$tmp/out.css"
  mv "$tmp/out.css" "$3"
}

for v in dark light; do
  name="Cupertino-${v^}"
  out="themes/$name"
  mkdir -p "$out/gnome-shell/assets" "$out/gtk-3.0"
  compile "$v" src/gnome-shell.scss "$out/gnome-shell/gnome-shell.css"
  compile "$v" src/gtk-3.0.scss "$out/gtk-3.0/gtk.css"
  cp src/assets/*.svg "$out/gnome-shell/assets/"
  printf '[Desktop Entry]\nType=X-GNOME-Metatheme\nName=%s\nEncoding=UTF-8\n\n[X-GNOME-Metatheme]\nGtkTheme=%s\n' "$name" "$name" > "$out/index.theme"
done
mkdir -p themes/gtk-4.0
cp src/gtk-4.0.css themes/gtk-4.0/gtk.css
cp src/gtk-4.0-flou.css themes/gtk-4.0/flou.css
echo "Thèmes générés dans themes/"
