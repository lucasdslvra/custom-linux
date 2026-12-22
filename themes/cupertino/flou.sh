#!/usr/bin/env bash
# Règle l'extension Blur my Shell pour obtenir un verre façon macOS Tahoe.
#   ./flou.sh sombre     applique les réglages (l'ancien réglage est sauvegardé)
#   ./flou.sh clair
#   ./flou.sh annuler    remet les réglages d'avant
#
# Pour ajuster le verre, change les valeurs ci-dessous et relance le script :
#   blur_radius  force du flou                 tint      opacité de la teinte
#   strength     déformation près des bords    gloss     brillance du bord
#   BARRE        luminosité du flou de la barre du haut : 0 noir, 1 aucune baisse
set -euo pipefail
BARRE=0.55
BMS=/org/gnome/shell/extensions/blur-my-shell/
SAVE="${XDG_STATE_HOME:-$HOME/.local/state}/cupertino-theme"

if [ "${1:-}" = annuler ]; then
  if [ -e "$SAVE/flou.dconf" ]; then
    dconf reset -f "$BMS"
    dconf load "$BMS" < "$SAVE/flou.dconf"
    rm -f "$SAVE/flou.dconf"
  fi
  exit 0
fi

case "${1:-sombre}" in
  sombre|dark) N=sombre; STYLE=2; DOSSIER=1; SUITE= ;;
  clair|light) N=clair;  STYLE=1; DOSSIER=0; SUITE=_light ;;
  *) echo "Usage : ./flou.sh [sombre|clair|annuler]"; exit 1 ;;
esac

mkdir -p "$SAVE"
[ -e "$SAVE/flou.dconf" ] || dconf dump "$BMS" > "$SAVE/flou.dconf"

# verre NOM IDENTIFIANT flou déformation teinte couleur brillance reflet saturation
verre() {
  cat <<V
'$2': {'name': <'$1'>, 'effects': <[<{'type': <'luminosity'>, 'id': <'effect_$2_lum'>, 'params': <{'saturation_multiplicator': <$9>}>}>, <{'type': <'refraction'>, 'id': <'effect_$2_verre'>, 'params': <{'blur_radius': <$3>, 'strength': <$4>, 'tint': <$5>, 'tint_color': <$6>, 'gloss': <$7>, 'specular_strength': <$8>, 'edge_size': <22.0>, 'fresnel_width': <1.2>, 'fresnel_angle': <-35.0>, 'edge_shadow': <0.35>, 'edge_glow': <0.4>, 'rgb_fringing': <0.08>, 'shadow': <0.12>}>}>]>}
V
}
S='(0.11, 0.11, 0.13, 1.0)'; C='(0.97, 0.97, 0.99, 1.0)'
PIPELINES="{
$(verre 'Tahoe menus sombre' pipeline_tahoe_sombre      26.0 0.55 0.62 "$S" 0.55 0.18 1.6),
$(verre 'Tahoe menus clair'  pipeline_tahoe_clair       26.0 0.55 0.66 "$C" 0.75 0.30 1.6),
$(verre 'Tahoe dock sombre'  pipeline_tahoe_dock_sombre 12.0 0.85 0.28 "$S" 0.65 0.22 1.4),
$(verre 'Tahoe dock clair'   pipeline_tahoe_dock_clair  12.0 0.85 0.30 "$C" 0.85 0.32 1.4),
'pipeline_tahoe_barre': {'name': <'Tahoe barre'>, 'effects': <[<{'type': <'dual_kawase_blur'>, 'id': <'effect_tahoe_barre'>, 'params': <{'unscaled_radius': <40>, 'brightness': <$BARRE>}>}>]>},
'pipeline_default': {'name': <'Default'>, 'effects': <[<{'type': <'dual_kawase_blur'>, 'id': <'effect_000000000000'>, 'params': <{'unscaled_radius': <40>, 'brightness': <0.75>}>}>]>},
'pipeline_default_light': {'name': <'Default (Light mode)'>, 'effects': <[<{'type': <'dual_kawase_blur'>, 'id': <'effect_default_light_blur'>, 'params': <{'unscaled_radius': <40>, 'brightness': <0.6>}>}>]>}
}"

dconf load "$BMS" <<D
[/]
pipelines=$(echo "$PIPELINES" | tr '\n' ' ')

[popup]
blur=true
static-blur=false
pipeline-auto-mode=false
pipeline='pipeline_tahoe_$N'
override-corner-radii=false
preserve-shell-theme=true
style-popup=$STYLE

[dash-to-dock]
blur=true
static-blur=false
pipeline-auto-mode=false
pipeline='pipeline_tahoe_dock_$N'

[panel]
blur=true
static-blur=true
pipeline-auto-mode=false
pipeline='pipeline_tahoe_barre'
override-background=false

[appfolder]
blur=true
override-background=true
pipeline-auto-mode=false
pipeline='pipeline_tahoe_$N'
style-dialogs=$DOSSIER

[overview]
blur=true
pipeline-auto-mode=false
pipeline='pipeline_default$SUITE'
D
echo "Flou réglé façon Tahoe."
