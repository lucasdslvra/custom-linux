// Place une fenêtre dans une zone de l'écran et retient sa taille d'avant.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

// Position et taille, en fraction de l'écran sans la barre ni le dock.
export const ZONES = {
    gauche: {nom: 'Moitié gauche', x: 0, y: 0, l: 1 / 2, h: 1},
    droite: {nom: 'Moitié droite', x: 1 / 2, y: 0, l: 1 / 2, h: 1},
    haut: {nom: 'Moitié haute', x: 0, y: 0, l: 1, h: 1 / 2},
    bas: {nom: 'Moitié basse', x: 0, y: 1 / 2, l: 1, h: 1 / 2},
    tiersGauche: {nom: 'Tiers gauche', x: 0, y: 0, l: 1 / 3, h: 1},
    tiersCentre: {nom: 'Tiers central', x: 1 / 3, y: 0, l: 1 / 3, h: 1},
    tiersDroite: {nom: 'Tiers droit', x: 2 / 3, y: 0, l: 1 / 3, h: 1},
    deuxTiersGauche: {nom: 'Deux tiers à gauche', x: 0, y: 0, l: 2 / 3, h: 1},
    deuxTiersDroite: {nom: 'Deux tiers à droite', x: 1 / 3, y: 0, l: 2 / 3, h: 1},
    hautGauche: {nom: 'Quart en haut à gauche', x: 0, y: 0, l: 1 / 2, h: 1 / 2},
    hautDroite: {nom: 'Quart en haut à droite', x: 1 / 2, y: 0, l: 1 / 2, h: 1 / 2},
    basGauche: {nom: 'Quart en bas à gauche', x: 0, y: 1 / 2, l: 1 / 2, h: 1 / 2},
    basDroite: {nom: 'Quart en bas à droite', x: 1 / 2, y: 1 / 2, l: 1 / 2, h: 1 / 2},
};
// L'appli prend sa nouvelle taille quand elle veut : on vérifie sa place plusieurs fois.
const VERIFICATION = 250;
const VERIFICATIONS = 6;

export class Placement {
    constructor(reglages) {
        this._reglages = reglages;
        this._fiches = new Map();
    }

    destroy() {
        [...this._fiches.keys()].forEach(f => this._oublier(f));
    }

    accepte(fenetre) {
        return fenetre.window_type === Meta.WindowType.NORMAL && !fenetre.fullscreen &&
            (fenetre.allows_resize() || fenetre.can_maximize());
    }

    placer(fenetre, zone) {
        this._retenir(fenetre);
        detacher(fenetre);
        const ecran = fenetre.get_work_area_current_monitor();
        this._poser(fenetre, calculer(ecran, zone, this._reglages.get_int('marge')), zone, ecran);
    }

    remplir(fenetre) {
        this._retenir(fenetre);
        this._poser(fenetre, null);
        fenetre.maximize();
    }

    peutRetablir(fenetre) {
        return this._fiches.has(fenetre) && !this._aBouge(fenetre);
    }

    retablir(fenetre) {
        const avant = this._fiches.get(fenetre)?.avant;
        if (!avant)
            return;
        this._oublier(fenetre);
        if (avant.agrandie) {
            fenetre.maximize();
            return;
        }
        detacher(fenetre);
        const {x, y, width, height} = avant.cadre;
        fenetre.move_resize_frame(true, x, y, width, height);
    }

    // Passer d'une zone à l'autre garde la taille de départ ; la déplacer à la main la remplace.
    _retenir(fenetre) {
        if (this._fiches.has(fenetre) && !this._aBouge(fenetre))
            return;
        this._oublier(fenetre);
        this._fiches.set(fenetre, {
            avant: {cadre: fenetre.get_frame_rect(), agrandie: fenetre.is_maximized()},
            pose: null,
            minuterie: 0,
        });
        fenetre.connectObject('unmanaging', () => this._oublier(fenetre), this);
    }

    _aBouge(fenetre) {
        const {pose} = this._fiches.get(fenetre);
        return pose !== null && !pose.equal(fenetre.get_frame_rect());
    }

    _oublier(fenetre) {
        const fiche = this._fiches.get(fenetre);
        if (!fiche)
            return;
        if (fiche.minuterie)
            GLib.source_remove(fiche.minuterie);
        fenetre.disconnectObject(this);
        this._fiches.delete(fenetre);
    }

    _poser(fenetre, cible, zone, ecran) {
        const fiche = this._fiches.get(fenetre);
        if (fiche.minuterie)
            GLib.source_remove(fiche.minuterie);
        fiche.pose = null;
        fenetre.disconnectObject(fiche);
        if (cible) {
            // Certaines applis refusent d'être aussi petites : on les garde alors contre leur bord.
            fenetre.connectObject('size-changed', () => aligner(fenetre, cible, zone, ecran), fiche);
            fenetre.move_resize_frame(true, cible.x, cible.y, cible.width, cible.height);
        }
        let reste = VERIFICATIONS;
        fiche.minuterie = GLib.timeout_add(GLib.PRIORITY_DEFAULT, VERIFICATION, () => {
            if (cible)
                aligner(fenetre, cible, zone, ecran);
            if (--reste > 0)
                return GLib.SOURCE_CONTINUE;
            fiche.minuterie = 0;
            fenetre.disconnectObject(fiche);
            fiche.pose = fenetre.get_frame_rect();
            return GLib.SOURCE_REMOVE;
        });
    }
}

function detacher(fenetre) {
    if (fenetre.get_maximize_flags())
        fenetre.unmaximize();
}

function calculer(ecran, {x, y, l, h}, marge) {
    // La même marge au bord de l'écran et entre deux fenêtres voisines.
    const [largeur, hauteur] = [ecran.width - marge, ecran.height - marge];
    const x1 = Math.round(ecran.x + marge + x * largeur);
    const y1 = Math.round(ecran.y + marge + y * hauteur);
    const x2 = Math.round(ecran.x + (x + l) * largeur);
    const y2 = Math.round(ecran.y + (y + h) * hauteur);
    return {x: x1, y: y1, width: x2 - x1, height: y2 - y1};
}

function aligner(fenetre, cible, zone, ecran) {
    if (global.display.is_grabbed())
        return;
    const cadre = fenetre.get_frame_rect();
    const x = caler(cible.x, cible.width, cadre.width, zone.x, zone.l, ecran.x);
    const y = caler(cible.y, cible.height, cadre.height, zone.y, zone.h, ecran.y);
    if (x !== cadre.x || y !== cadre.y)
        fenetre.move_frame(true, x, y);
}

function caler(debut, voulu, reel, zone, part, limite) {
    if (zone === 0)
        return debut;
    const reste = voulu - reel;
    const auBout = zone + part > .99;
    return Math.max(limite, Math.round(debut + (auBout ? reste : reste / 2)));
}
