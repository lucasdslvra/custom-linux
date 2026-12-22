#!/usr/bin/env bash
# Pose ou retire ce que l'extension ajoute au système (sudo requis).
# Lancé par outils/extension.sh, avec « installer » ou « retirer ».
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/systeme"

COMMANDE=/usr/local/bin/batterie-thinkpad
REGLE=/usr/share/polkit-1/actions/io.github.lucasdslvra.batterie-thinkpad.policy

case "${1:-}" in
  installer)
    echo "Commande de la batterie et règle polkit (sudo requis)"
    sudo install -m 755 -o root -g root batterie-thinkpad "$COMMANDE"
    sudo install -m 644 -o root -g root "$(basename "$REGLE")" "$REGLE" ;;
  retirer)
    echo "Retrait de la limite de charge, de la commande et de la règle polkit (sudo requis)"
    # Sans l'extension, la batterie resterait bloquée sous sa limite.
    for batterie in /sys/class/power_supply/*/charge_control_end_threshold; do
      [ -e "$batterie" ] || continue
      nom=$(basename "$(dirname "$batterie")")
      busctl call org.freedesktop.UPower "/org/freedesktop/UPower/devices/battery_$nom" \
        org.freedesktop.UPower.Device EnableChargeThreshold b false >/dev/null 2>&1 || true
    done
    if [ -x "$COMMANDE" ]; then sudo "$COMMANDE" 0 100 || true; fi
    sudo rm -f "$COMMANDE" "$REGLE" ;;
  *) echo "Usage : $0 installer|retirer"; exit 1 ;;
esac
