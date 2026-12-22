#!/usr/bin/env bash
# Crée, installe ou retire une extension GNOME de ce dépôt.
#   ./outils/extension.sh liste
#   ./outils/extension.sh creer NOM ["Titre"] ["Description"]
#   ./outils/extension.sh installer NOM
#   ./outils/extension.sh retirer NOM
set -euo pipefail
RACINE="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
DEST="$HOME/.local/share/gnome-shell/extensions"
SUFFIXE="@lucasdslvra.github.io"

aide() { sed -n '3,6s/^# *//p' "$0"; exit 1; }
nom_valide() {
  [[ "$1" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] || { echo "Nom invalide : minuscules, chiffres et tirets seulement."; exit 1; }
}
existe() {
  nom_valide "$1"
  [ -f "$RACINE/extensions/$1/metadata.json" ] || { echo "extensions/$1 n'existe pas."; exit 1; }
}

[ $# -ge 1 ] || aide
case "$1" in
  liste)
    for f in "$RACINE"/extensions/*/metadata.json; do
      if [ -e "$f" ]; then basename "$(dirname "$f")"; fi
    done ;;
  creer)
    [ $# -ge 2 ] || aide
    nom_valide "$2"
    cible="$RACINE/extensions/$2"
    [ ! -e "$cible" ] || { echo "extensions/$2 existe déjà."; exit 1; }
    gnome=$(gnome-shell --version 2>/dev/null | grep -oE '[0-9]+' | head -1 || true)
    [ -n "$gnome" ] || { echo "Version de GNOME introuvable : lance cette commande depuis GNOME."; exit 1; }
    python3 - "$RACINE/outils/modele-extension" "$cible" "$2" "${3:-$2}" "${4:-À compléter.}" "$gnome" "$2$SUFFIXE" <<'PY'
import json, shutil, sys
from pathlib import Path
modele, cible, nom, titre, description, gnome, uuid = sys.argv[1:]
shutil.copytree(modele, cible)
valeurs = {"@NOM@": nom, "@TITRE@": titre, "@DESCRIPTION@": description, "@GNOME@": gnome, "@UUID@": uuid}
for nom_fichier in ("metadata.json", "README.md"):
    fichier = Path(cible, nom_fichier)
    texte = fichier.read_text(encoding="utf-8")
    for cle, valeur in valeurs.items():
        if nom_fichier.endswith(".json"):
            valeur = json.dumps(valeur, ensure_ascii=False)[1:-1]
        texte = texte.replace(cle, valeur)
    fichier.write_text(texte, encoding="utf-8")
PY
    echo "Créée : extensions/$2 (GNOME $gnome)"
    echo "Ensuite : ./outils/extension.sh installer $2" ;;
  installer)
    [ $# -eq 2 ] || aide
    existe "$2"
    source="$RACINE/extensions/$2"
    uuid=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["uuid"])' "$source/metadata.json")
    if [ -d "$source/schemas" ]; then glib-compile-schemas "$source/schemas"; fi
    mkdir -p "$DEST"
    if [ -f "$source/systeme.sh" ]; then bash "$source/systeme.sh" installer; fi
    if [ -e "$DEST/$uuid" ] && [ ! -L "$DEST/$uuid" ]; then
      # Copie installée avant d'utiliser ce dépôt : on la garde de côté.
      ancienne="$HOME/.local/share/custom-linux/anciennes/$uuid-$(date +%Y%m%d-%H%M%S)"
      mkdir -p "$(dirname "$ancienne")"
      mv "$DEST/$uuid" "$ancienne"
      echo "L'ancienne copie est gardée dans $ancienne"
    fi
    ln -sfn "$source" "$DEST/$uuid"
    if gnome-extensions enable "$uuid" 2>/dev/null; then
      echo "$2 est activée."
    else
      # GNOME ne connaît pas encore l'extension : on la note pour la prochaine session.
      liste=$(gsettings get org.gnome.shell enabled-extensions)
      gsettings set org.gnome.shell enabled-extensions "$(python3 -c '
import ast, sys
liste = ast.literal_eval(sys.argv[1].removeprefix("@as "))
print(liste if sys.argv[2] in liste else liste + [sys.argv[2]])' "$liste" "$uuid")"
      echo "$2 est installée. Elle démarrera quand tu auras fermé ta session et que tu te seras reconnecté."
    fi ;;
  retirer)
    [ $# -eq 2 ] || aide
    existe "$2"
    uuid=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["uuid"])' "$RACINE/extensions/$2/metadata.json")
    gnome-extensions disable "$uuid" 2>/dev/null || true
    if [ -L "$DEST/$uuid" ]; then unlink "$DEST/$uuid"; fi
    if [ -f "$RACINE/extensions/$2/systeme.sh" ]; then bash "$RACINE/extensions/$2/systeme.sh" retirer; fi
    echo "$2 est retirée. Son code reste dans extensions/$2." ;;
  *) aide ;;
esac
