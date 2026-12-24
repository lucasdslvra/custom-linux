#!/usr/bin/env bash
# Installe ce qui manque pour chiffrer les envois et trouver les téléphones (sudo requis).
# Lancé par outils/extension.sh, avec « installer » ou « retirer ».
set -euo pipefail

case "${1:-}" in
  installer)
    paquets=()
    command -v openssl >/dev/null || paquets+=(openssl)
    # Quick Share : chiffrement, puis annonces sur le réseau.
    command -v python3 >/dev/null && python3 -c 'import cryptography' 2>/dev/null || paquets+=(python3-cryptography)
    [ -x /usr/sbin/avahi-daemon ] || paquets+=(avahi)
    if [ ${#paquets[@]} -gt 0 ]; then
      echo "AirDrop : installation de ${paquets[*]} (sudo requis)"
      sudo dnf install -y "${paquets[@]}" || echo "Il manque ${paquets[*]} : certains envois ne marcheront pas."
    fi
    if command -v systemctl >/dev/null && ! systemctl is-active --quiet avahi-daemon; then
      echo "AirDrop : démarrage d'Avahi, qui annonce le PC sur le Wi-Fi (sudo requis)"
      sudo systemctl enable --now avahi-daemon || echo "Avahi ne démarre pas : Quick Share ne trouvera aucun téléphone."
    fi ;;
  retirer)
    echo "La clé de ce PC reste dans ~/.local/share/airdrop. Les paquets installés restent aussi." ;;
  *) echo "Usage : $0 installer|retirer"; exit 1 ;;
esac
