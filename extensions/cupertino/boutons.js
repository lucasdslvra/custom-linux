// Met les boutons rouge, jaune et vert sur toutes les fenêtres qui dessinent leurs propres
// boutons, à gauche comme à droite. Un thème ne peut pas les atteindre : on les repère à l'image, puis on peint par-dessus.
// Les clics traversent la peinture et arrivent sur les vrais boutons de l'appli.
import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {chercher, LARGEUR, HAUTEUR} from './detection.js';

Gio._promisify(Shell.Screenshot, 'composite_to_stream');

const COULEURS = {fermer: '#ff5f57', reduire: '#febc2e', agrandir: '#28c840'};
const GRIS = '#6e6e73';
const DISQUE = 14;
const CACHE = 26; // un peu plus que le plus grand bouton à recouvrir (24 px)
const DELAIS = [400, 1500, 4000, 10000]; // une appli peut mettre du temps à dessiner sa fenêtre

export class Boutons {
    constructor() {
        this._fenetres = new Map();
        global.display.connectObject(
            'window-created', (_d, fenetre) => this._suivre(fenetre),
            'notify::focus-window', () => {
                const f = global.display.focus_window;
                if (this._fenetres.has(f))
                    this._programmer(f, [300]);
            }, this);
        global.get_window_actors().forEach(a => this._suivre(a.meta_window));
    }

    destroy() {
        global.display.disconnectObject(this);
        [...this._fenetres.keys()].forEach(f => this._oublier(f));
    }

    _suivre(fenetre) {
        if (this._fenetres.has(fenetre) ||
            ![Meta.WindowType.NORMAL, Meta.WindowType.DIALOG, Meta.WindowType.MODAL_DIALOG].includes(fenetre.window_type))
            return;
        this._fenetres.set(fenetre, {minuteries: new Set(), calque: null, cle: null, absences: 0});
        fenetre.connectObject(
            'unmanaging', () => this._oublier(fenetre),
            'size-changed', () => this._placer(fenetre),
            'notify::fullscreen', () => this._placer(fenetre),
            'notify::appears-focused', () => this._colorer(fenetre), this);
        this._programmer(fenetre, DELAIS);
    }

    _oublier(fenetre) {
        const suivi = this._fenetres.get(fenetre);
        if (!suivi)
            return;
        fenetre.disconnectObject(this);
        suivi.minuteries.forEach(id => GLib.source_remove(id));
        suivi.calque?.destroy();
        this._fenetres.delete(fenetre);
    }

    _programmer(fenetre, delais) {
        const {minuteries} = this._fenetres.get(fenetre);
        for (const delai of delais) {
            const id = GLib.timeout_add(GLib.PRIORITY_LOW, delai, () => {
                minuteries.delete(id);
                this._examiner(fenetre).catch(e => console.warn(`Cupertino : ${e}`));
                return GLib.SOURCE_REMOVE;
            });
            minuteries.add(id);
        }
    }

    async _examiner(fenetre) {
        const acteur = fenetre.get_compositor_private();
        if (!acteur?.mapped || fenetre.fullscreen)
            return;
        // Pendant une animation qui déforme la fenêtre, les boutons ne sont pas à leur place.
        if (acteur.get_effects().some(e => e instanceof Clutter.DeformEffect)) {
            this._programmer(fenetre, [500]);
            return;
        }
        // L'image ne doit pas contenir ce qu'on a déjà peint.
        const calque = this._fenetres.get(fenetre)?.calque;
        calque?.set_opacity(0);
        const texture = acteur.paint_to_content(null)?.get_texture();
        calque?.set_opacity(255);
        if (!texture)
            return;

        // Les boutons sont dans le coin gauche ou dans le coin droit.
        let trouve = null;
        for (const cote of ['gauche', 'droite']) {
            const image = await this._photographier(fenetre, texture, cote);
            trouve = image && chercher(image);
            if (trouve) {
                trouve.cote = cote;
                break;
            }
        }

        const suivi = this._fenetres.get(fenetre);
        if (!suivi)
            return; // fermée pendant l'analyse
        // Un bouton survolé change d'aspect : on vérifie une deuxième fois avant de tout enlever.
        if (!trouve && suivi.calque && suivi.absences++ === 0) {
            this._programmer(fenetre, [2000]);
            return;
        }
        suivi.absences = 0;

        const cle = JSON.stringify(trouve);
        if (suivi.cle === cle)
            return;
        suivi.cle = cle;
        suivi.calque?.destroy();
        suivi.calque = trouve ? this._peindre(acteur, trouve) : null;
        this._placer(fenetre);
        this._colorer(fenetre);
    }

    async _photographier(fenetre, texture, cote) {
        const cadre = fenetre.get_frame_rect();
        const tampon = fenetre.get_buffer_rect();
        const echelle = texture.get_width() / tampon.width;
        const l = Math.round(LARGEUR * echelle);
        const h = Math.round(HAUTEUR * echelle);
        const gauche = cadre.x - tampon.x + (cote === 'droite' ? cadre.width - LARGEUR : 0);
        const x = Math.round(gauche * echelle);
        const y = Math.round((cadre.y - tampon.y) * echelle);
        if (x < 0 || y < 0 || x + l > texture.get_width() || y + h > texture.get_height())
            return null; // fenêtre trop petite

        const flux = Gio.MemoryOutputStream.new_resizable();
        await Shell.Screenshot.composite_to_stream(texture, x, y, l, h, 1, null, 0, 0, 1, flux);
        flux.close(null);
        const image = GdkPixbuf.Pixbuf.new_from_stream(
            Gio.MemoryInputStream.new_from_bytes(flux.steal_as_bytes()), null);
        return {
            pixels: image.get_pixels(),
            canaux: image.get_n_channels(),
            ligne: image.get_rowstride(),
            largeur: image.get_width(),
            hauteur: image.get_height(),
            echelle,
        };
    }

    _peindre(acteur, {pas, boutons, cote}) {
        const surface = acteur.get_first_child();
        const calque = new Clutter.Actor({reactive: false});
        calque.cote = cote;
        calque.disques = [];
        calque.caches = [];
        for (const {x, y, role} of boutons) {
            // Le fond recopie en direct une fine bande de la barre de titre, juste à côté du
            // bouton : il suit donc tout seul les changements de couleur de l'appli.
            // Le cadre coupe la bande étirée : sans lui, la fenêtre paraît 26 fois plus large
            // aux effets d'animation (Magic Lamp), et la carte graphique refuse l'image.
            const cache = new Clutter.Actor({clip_to_allocation: true});
            cache.bandeEtiree = new Clutter.Clone({source: surface});
            cache.add_child(cache.bandeEtiree);
            cache.centre = [x, y];
            cache.bande = cote === 'droite' ? -pas / 2 : pas / 2;
            cache.taille = [Math.min(CACHE, pas - 2), Math.min(CACHE, 2 * y - 1)];
            calque.add_child(cache);
            calque.caches.push(cache);

            const disque = new St.Widget({
                width: DISQUE, height: DISQUE,
                x: x - DISQUE / 2, y: y - DISQUE / 2,
            });
            disque.role = role;
            calque.add_child(disque);
            calque.disques.push(disque);
        }
        acteur.add_child(calque);
        return calque;
    }

    _placer(fenetre) {
        const calque = this._fenetres.get(fenetre)?.calque;
        if (!calque)
            return;
        const cadre = fenetre.get_frame_rect();
        const tampon = fenetre.get_buffer_rect();
        const dx = cadre.x - tampon.x + (calque.cote === 'droite' ? cadre.width - LARGEUR : 0);
        const dy = cadre.y - tampon.y;
        calque.visible = !fenetre.fullscreen;
        calque.set_position(dx, dy);
        for (const cache of calque.caches) {
            const [cx, cy] = cache.centre;
            const [l, h] = cache.taille;
            const [sx, sy] = [dx + cx + cache.bande - .5, dy + cy - h / 2];
            cache.set_position(cx - l / 2, cy - h / 2);
            cache.set_size(l, h);
            cache.bandeEtiree.set_clip(sx, sy, 1, h);
            cache.bandeEtiree.set_scale(l, 1);
            cache.bandeEtiree.set_position(-sx * l, -sy);
        }
    }

    _colorer(fenetre) {
        const actif = fenetre.appears_focused;
        this._fenetres.get(fenetre)?.calque?.disques.forEach(disque => {
            disque.style = `background-color: ${actif ? COULEURS[disque.role] : GRIS}; ` +
                `border-radius: ${DISQUE}px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12);`;
        });
    }
}
