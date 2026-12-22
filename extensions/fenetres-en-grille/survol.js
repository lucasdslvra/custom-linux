// Ouvre le menu quand la souris reste sur un bouton vert, et le ferme quand elle s'en va.
// Le bouton appartient à l'appli : on suit la souris sans rien intercepter, donc un clic
// dessus agrandit toujours la fenêtre.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {HAUTEUR, LARGEUR} from './boutons-verts.js';

const RYTHME = 60; // ms entre deux lectures de la position
const RAYON = 11;
const SORTIE = 350; // ms hors du menu avant de le fermer
const BOUTONS = Clutter.ModifierType.BUTTON1_MASK | Clutter.ModifierType.BUTTON2_MASK | Clutter.ModifierType.BUTTON3_MASK;

export class Survol {
    constructor(boutonsVerts, palette, reglages) {
        this._boutonsVerts = boutonsVerts;
        this._palette = palette;
        this._reglages = reglages;
        this._lecture = 0;
        this._attente = null;
        this._sortie = 0;
        this._servi = null; // bouton déjà utilisé : il faut le quitter avant de rouvrir le menu
        this._souris = global.backend.get_cursor_tracker();
        this._souris.connectObject('position-invalidated', () => this._programmer(), this);
    }

    destroy() {
        this._souris.disconnectObject(this);
        if (this._lecture)
            GLib.source_remove(this._lecture);
        this._lecture = 0;
        this._annulerAttente();
        this._annulerSortie();
        this._boutonsVerts = null;
    }

    _programmer() {
        this._lecture ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, RYTHME, () => {
            this._lecture = 0;
            this._lire();
            return GLib.SOURCE_REMOVE;
        });
    }

    _lire() {
        const [x, y, touches] = global.get_pointer();
        if (this._palette.ouverte) {
            this._annulerAttente();
            this._surveillerSortie(x, y);
            return;
        }
        this._annulerSortie();

        const fenetre = touches & BOUTONS ? null : fenetreAuCoin(x, y);
        if (fenetre)
            this._chercher(fenetre);
        const vise = fenetre && this._surBouton(fenetre, x, y) ? fenetre : null;
        if (this._servi !== vise)
            this._servi = null;
        if (vise === this._attente?.fenetre)
            return;
        this._annulerAttente();
        if (vise && !this._servi)
            this._attendre(vise);
    }

    _chercher(fenetre) {
        const connu = this._boutonsVerts.position(fenetre);
        this._boutonsVerts.chercher(fenetre).then(() => {
            // La souris est peut-être déjà arrêtée sur le bouton qu'on vient de trouver.
            if (!connu && this._boutonsVerts?.position(fenetre))
                this._programmer();
        }).catch(e => console.warn(`Fenêtres en grille : ${e}`));
    }

    _surBouton(fenetre, x, y) {
        const bouton = this._boutonsVerts.position(fenetre);
        return bouton && Math.hypot(x - bouton.x, y - bouton.y) <= RAYON;
    }

    _attendre(fenetre) {
        const cadre = fenetre.get_frame_rect();
        const id = GLib.timeout_add(GLib.PRIORITY_DEFAULT, this._reglages.get_int('delai'), () => {
            this._attente = null;
            this._servi = fenetre;
            const [x, y, touches] = global.get_pointer();
            // Si la fenêtre a bougé, le bouton vient d'être cliqué.
            if (!(touches & BOUTONS) && fenetreAuCoin(x, y) === fenetre &&
                fenetre.get_frame_rect().equal(cadre) && this._surBouton(fenetre, x, y))
                this._palette.ouvrir(fenetre, this._boutonsVerts.position(fenetre));
            return GLib.SOURCE_REMOVE;
        });
        this._attente = {fenetre, id};
    }

    _annulerAttente() {
        if (this._attente)
            GLib.source_remove(this._attente.id);
        this._attente = null;
    }

    _surveillerSortie(x, y) {
        if (this._palette.auClavier || this._palette.contient(x, y)) {
            this._annulerSortie();
            return;
        }
        this._sortie ||= GLib.timeout_add(GLib.PRIORITY_DEFAULT, SORTIE, () => {
            this._sortie = 0;
            this._palette.fermer();
            return GLib.SOURCE_REMOVE;
        });
    }

    _annulerSortie() {
        if (this._sortie)
            GLib.source_remove(this._sortie);
        this._sortie = 0;
    }
}

// La fenêtre sous la souris, si la souris est dans un de ses coins hauts.
function fenetreAuCoin(x, y) {
    if (Main.overview.visible || Main.modalCount > 0 || global.display.is_grabbed())
        return null;
    const fenetre = global.get_window_actors().filter(a => a.mapped).map(a => a.meta_window)
        .findLast(f => dans(f.get_frame_rect(), x, y));
    if (!fenetre || fenetre.window_type !== Meta.WindowType.NORMAL || fenetre.fullscreen ||
        !(fenetre.allows_resize() || fenetre.can_maximize()))
        return null;
    const cadre = fenetre.get_frame_rect();
    const auBord = x - cadre.x < LARGEUR || cadre.x + cadre.width - x < LARGEUR;
    return auBord && y - cadre.y < HAUTEUR ? fenetre : null;
}

function dans(cadre, x, y) {
    return x >= cadre.x && y >= cadre.y && x < cadre.x + cadre.width && y < cadre.y + cadre.height;
}
