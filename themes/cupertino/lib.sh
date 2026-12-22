# Lit ou change le thème de GNOME Shell, que l'extension User Themes vienne de dnf
# ou du site extensions.gnome.org (dans ce cas son schéma est dans le dossier perso).
shell_theme() { # get | set NOM
  local schema=org.gnome.shell.extensions.user-theme
  local dir="$HOME/.local/share/gnome-shell/extensions/user-theme@gnome-shell-extensions.gcampax.github.com/schemas"
  local args=()
  if [ -e "$dir/gschemas.compiled" ]; then args=(--schemadir "$dir"); fi
  if [ "$1" = get ]; then
    gsettings "${args[@]}" get "$schema" name
  else
    gsettings "${args[@]}" set "$schema" name "$2"
  fi
}

# Sauvegarde puis remise en place de réglages : FICHIER clé [clé...]
# On n'écrase jamais une sauvegarde existante.
I=org.gnome.desktop.interface
SAVE="${XDG_STATE_HOME:-$HOME/.local/state}/cupertino-theme"
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/cupertino-theme"
sauver() {
  local file="$1" k; shift
  if [ -e "$file" ]; then return 0; fi
  mkdir -p "$(dirname "$file")"
  for k in "$@"; do echo "$k=$(gsettings get $I "$k")"; done > "$file"
}
remettre() {
  local k v
  if [ ! -e "$1" ]; then return 0; fi
  while IFS='=' read -r k v; do gsettings set $I "$k" "$v"; done < "$1"
  mv "$1" "$1.ancien"
}
# Range un dossier au lieu de l'effacer, pour qu'une erreur soit toujours rattrapable.
ranger() {
  local d
  for d in "$@"; do
    if [ -e "$d" ]; then
      mkdir -p "$SAVE/retire"
      mv "$d" "$SAVE/retire/$(basename "$d")-$(date +%Y%m%d-%H%M%S)"
    fi
  done
}
