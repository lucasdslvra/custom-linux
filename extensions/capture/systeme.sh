#!/usr/bin/env bash
# Installe Tesseract, qui lit le texte des images (sudo requis).
# Lancé par outils/extension.sh, avec « installer » ou « retirer ».
set -euo pipefail
PAQUETS=(tesseract tesseract-langpack-fra tesseract-langpack-eng)

case "${1:-}" in
  installer)
    if ! rpm -q "${PAQUETS[@]}" >/dev/null; then
      echo "Lecture du texte des images : installation de Tesseract (sudo requis)"
      sudo dnf install -y "${PAQUETS[@]}" ||
        echo "Tesseract n'est pas installé : tout marche, sauf la copie de texte."
    fi ;;
  retirer)
    echo "Tesseract reste installé. Pour l'enlever : sudo dnf remove tesseract" ;;
  *) echo "Usage : $0 installer|retirer"; exit 1 ;;
esac
