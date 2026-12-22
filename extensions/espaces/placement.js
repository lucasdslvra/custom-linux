// Met une fenêtre à la place décrite.
import Meta from 'gi://Meta';

import {sansBureau} from './releve.js';

const TOLERANCE = 2; // pixels

// place : {description, ecran (numéro), bureau (Meta.Workspace ou null)}
export function placer(fenetre, place) {
    if (estEnPlace(fenetre, place))
        return;
    const {description, ecran, bureau} = place;
    const memeEcran = fenetre.get_monitor() === ecran;

    if (fenetre.is_fullscreen() && (description.etat !== 'plein' || !memeEcran))
        fenetre.unmake_fullscreen();
    if (fenetre.get_maximize_flags() && (description.etat !== 'agrandie' || !memeEcran))
        fenetre.set_unmaximize_flags(Meta.MaximizeFlags.BOTH);
    if (!memeEcran)
        fenetre.move_to_monitor(ecran);
    if (description.partout) {
        fenetre.stick();
    } else if (bureau) {
        fenetre.unstick();
        fenetre.change_workspace(bureau);
    }

    if (description.etat === 'normale') {
        const {x, y, width, height} = cadreVoulu(fenetre, place);
        fenetre.move_resize_frame(false, x, y, width, height);
    } else if (description.etat === 'agrandie') {
        fenetre.maximize();
    } else {
        fenetre.make_fullscreen();
    }

    if (description.reduite)
        fenetre.minimize();
    else if (fenetre.minimized)
        fenetre.unminimize();
}

export function estEnPlace(fenetre, place) {
    const {description, ecran, bureau} = place;
    if (fenetre.get_monitor() !== ecran || fenetre.minimized !== description.reduite)
        return false;
    if (description.partout ? !fenetre.is_on_all_workspaces()
        : bureau && !surBureau(fenetre, bureau))
        return false;
    if (fenetre.is_fullscreen() !== (description.etat === 'plein'))
        return false;
    if (description.etat !== 'normale')
        return description.etat === 'plein' || fenetre.is_maximized();
    if (fenetre.get_maximize_flags())
        return false;
    const voulu = cadreVoulu(fenetre, place);
    const cadre = fenetre.get_frame_rect();
    return ['x', 'y', 'width', 'height'].every(c => Math.abs(cadre[c] - voulu[c]) <= TOLERANCE);
}

function surBureau(fenetre, bureau) {
    return fenetre.is_on_all_workspaces() ? sansBureau(fenetre) : fenetre.get_workspace() === bureau;
}

function cadreVoulu(fenetre, {description, ecran}) {
    const zone = fenetre.get_work_area_for_monitor(ecran);
    const [x, y, l, h] = description.cadre;
    return {
        x: Math.round(zone.x + x * zone.width), y: Math.round(zone.y + y * zone.height),
        width: Math.round(l * zone.width), height: Math.round(h * zone.height),
    };
}
