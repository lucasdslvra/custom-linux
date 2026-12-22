// Garde la place du bouton vert de chaque fenêtre. GNOME ne la connaît pas : c'est l'appli qui
// dessine ses boutons. On photographie donc les coins de la fenêtre, puis detection.js les cherche.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {chercherVert} from './detection.js';

Gio._promisify(Shell.Screenshot, 'composite_to_stream');

export const LARGEUR = 200;
export const HAUTEUR = 64;
const FRAICHEUR = 1500; // pas plus d'une photo par fenêtre dans ce délai, en ms
const APRES_ACTIVATION = 1200; // le temps que l'appli dessine sa fenêtre et que Cupertino la peigne

export class BoutonsVerts {
    constructor() {
        this._fiches = new Map();
        // Une fenêtre inactive a des boutons gris : on les repère pendant qu'elle est active.
        global.display.connectObject('notify::focus-window', () => this._programmer(), this);
        this._programmer();
    }

    destroy() {
        global.display.disconnectObject(this);
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = 0;
        this._fiches.forEach((_fiche, fenetre) => fenetre.disconnectObject(this));
        this._fiches.clear();
    }

    // Centre du bouton vert à l'écran, ou null.
    position(fenetre) {
        const bouton = this._fiches.get(fenetre)?.bouton;
        if (!bouton)
            return null;
        const cadre = fenetre.get_frame_rect();
        return {x: cadre.x + decalage(cadre, bouton.cote) + bouton.x, y: cadre.y + bouton.y};
    }

    async chercher(fenetre) {
        const fiche = this._fiche(fenetre);
        const maintenant = GLib.get_monotonic_time() / 1000;
        if (fiche.enCours || maintenant - fiche.date < FRAICHEUR)
            return;
        fiche.enCours = true;
        fiche.date = maintenant;
        try {
            const bouton = await photographier(fenetre);
            // Rien sur une fenêtre inactive : ses boutons sont gris, la place connue reste bonne.
            if (bouton || fenetre.appears_focused)
                fiche.bouton = bouton;
        } finally {
            fiche.enCours = false;
        }
    }

    _fiche(fenetre) {
        if (!this._fiches.has(fenetre)) {
            this._fiches.set(fenetre, {bouton: null, date: -Infinity, enCours: false});
            fenetre.connectObject('unmanaging', () => {
                fenetre.disconnectObject(this);
                this._fiches.delete(fenetre);
            }, this);
        }
        return this._fiches.get(fenetre);
    }

    _programmer() {
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = GLib.timeout_add(GLib.PRIORITY_LOW, APRES_ACTIVATION, () => {
            this._minuterie = 0;
            const fenetre = global.display.focus_window;
            if (fenetre && !this._fiches.get(fenetre)?.bouton)
                this.chercher(fenetre).catch(e => console.warn(`Fenêtres en grille : ${e}`));
            return GLib.SOURCE_REMOVE;
        });
    }
}

function decalage(cadre, cote) {
    return cote === 'droite' ? cadre.width - LARGEUR : 0;
}

async function photographier(fenetre) {
    const acteur = fenetre.get_compositor_private();
    if (!acteur?.mapped || fenetre.fullscreen)
        return null;
    const texture = acteur.paint_to_content(null)?.get_texture();
    if (!texture)
        return null;

    const cadre = fenetre.get_frame_rect();
    const tampon = fenetre.get_buffer_rect();
    const echelle = texture.get_width() / tampon.width;
    const [l, h] = [Math.round(LARGEUR * echelle), Math.round(HAUTEUR * echelle)];
    const y = Math.round((cadre.y - tampon.y) * echelle);
    for (const cote of ['gauche', 'droite']) {
        const x = Math.round((cadre.x - tampon.x + decalage(cadre, cote)) * echelle);
        if (x < 0 || y < 0 || x + l > texture.get_width() || y + h > texture.get_height())
            continue; // fenêtre trop petite

        const flux = Gio.MemoryOutputStream.new_resizable();
        await Shell.Screenshot.composite_to_stream(texture, x, y, l, h, 1, null, 0, 0, 1, flux);
        flux.close(null);
        const image = GdkPixbuf.Pixbuf.new_from_stream(
            Gio.MemoryInputStream.new_from_bytes(flux.steal_as_bytes()), null);
        const vert = chercherVert({
            pixels: image.get_pixels(),
            canaux: image.get_n_channels(),
            ligne: image.get_rowstride(),
            largeur: image.get_width(),
            hauteur: image.get_height(),
            echelle,
        });
        if (vert)
            return {...vert, cote};
    }
    return null;
}
