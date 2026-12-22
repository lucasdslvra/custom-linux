#!/usr/bin/env bash
# Pose ou retire ce que l'extension ajoute au système (sudo requis).
# Lancé par outils/extension.sh, avec « installer » ou « retirer ».
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/systeme"

HELPER=/usr/local/bin/thinkpad-morse
REGLE=/usr/share/polkit-1/actions/local.lucas.thinkpad-morse.policy

case "${1:-}" in
  installer)
    echo "Commande de la LED et règle polkit (sudo requis)"
    sudo install -m 755 -o root -g root thinkpad-morse "$HELPER"
    sudo install -m 644 -o root -g root local.lucas.thinkpad-morse.policy "$REGLE" ;;
  retirer)
    echo "Retrait de la commande de la LED et de la règle polkit (sudo requis)"
    if [ -x "$HELPER" ]; then sudo "$HELPER" --stop || true; fi
    sudo rm -f "$HELPER" "$REGLE" ;;
  *) echo "Usage : $0 installer|retirer"; exit 1 ;;
esac
