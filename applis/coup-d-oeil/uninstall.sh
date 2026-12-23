#!/usr/bin/env bash
# Retire les aperçus de ce dépôt. Sushi reste installé et garde ses aperçus d'origine.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/sushi/plugins-1"
for module in modules/*; do
  cible="$DEST/$(basename "$module")"
  if [ -L "$cible" ]; then unlink "$cible"; fi
done
pkill -f NautilusPreviewer || true
echo "Aperçus retirés. Pour enlever aussi Sushi : sudo dnf remove sushi"
