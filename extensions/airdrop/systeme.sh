#!/usr/bin/env bash
# Installe OpenSSL s'il manque : il crée la clé qui chiffre les envois (sudo requis).
# Lancé par outils/extension.sh, avec « installer » ou « retirer ».
set -euo pipefail

case "${1:-}" in
  installer)
    if ! command -v openssl >/dev/null; then
      echo "Chiffrement des envois : installation d'OpenSSL (sudo requis)"
      sudo dnf install -y openssl || echo "OpenSSL n'est pas installé : l'extension ne pourra rien envoyer."
    fi ;;
  retirer)
    echo "La clé de ce PC reste dans ~/.local/share/airdrop." ;;
  *) echo "Usage : $0 installer|retirer"; exit 1 ;;
esac
