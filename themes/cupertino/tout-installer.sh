#!/usr/bin/env bash
# Installe tout : thème, flou, icônes, curseurs et polices.
#   ./tout-installer.sh sombre | clair
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
./install.sh "${1:-sombre}"
./icones.sh "${1:-sombre}"
./polices.sh
