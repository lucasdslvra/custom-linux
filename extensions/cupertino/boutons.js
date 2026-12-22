// Met les boutons rouge, jaune et vert sur les fenêtres qui dessinent leurs propres boutons
// gris à la façon de GNOME (applis Electron récentes, applis isolées qui ignorent le thème).
// Un thème ne peut pas les atteindre : on les repère à l'image, puis on peint par-dessus.
// Les clics traversent la peinture et arrivent sur les vrais boutons de l'appli.
import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {chercher, LARGEUR, HAUTEUR, PAS} from './detection.js';

Gio._promisify(Shell.Screenshot, 'composite_to_stream');

const COULEURS = ['#ff5f57', '#febc2e', '#28c840'];
const GRIS = '#6e6e73';
const DISQUE = 14;
const CACHE = 26; // un peu plus que le rond gris de 24 px à recouvrir
const DELAIS = [400, 1500, 4000]; // une appli peut mettre du temps à dessiner sa fenêtre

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
        this._fenetres.set(fenetre, {minuteries: new Set(), calque: null});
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
        // L'image ne doit pas contenir ce qu'on a déjà peint.
        const calque = this._fenetres.get(fenetre)?.calque;
        calque?.set_opacity(0);
        const texture = acteur.paint_to_content(null)?.get_texture();
        calque?.set_opacity(255);
        if (!texture)
            return;

        const cadre = fenetre.get_frame_rect();
        const tampon = fenetre.get_buffer_rect();
        const echelle = texture.get_width() / tampon.width;
        const [x, y] = [cadre.x - tampon.x, cadre.y - tampon.y].map(v => Math.round(v * echelle));
        const l = Math.min(Math.ceil(LARGEUR * echelle), texture.get_width() - x);
        const h = Math.min(Math.ceil(HAUTEUR * echelle), texture.get_height() - y);
        if (l <= 0 || h <= 0)
            return;

        const flux = Gio.MemoryOutputStream.new_resizable();
        await Shell.Screenshot.composite_to_stream(texture, x, y, l, h, 1, null, 0, 0, 1, flux);
        flux.close(null);
        const image = GdkPixbuf.Pixbuf.new_from_stream(
            Gio.MemoryInputStream.new_from_bytes(flux.steal_as_bytes()), null);

        const suivi = this._fenetres.get(fenetre);
        if (!suivi)
            return; // fermée pendant l'analyse

        const trouve = chercher({
            pixels: image.get_pixels(),
            canaux: image.get_n_channels(),
            ligne: image.get_rowstride(),
            largeur: image.get_width(),
            hauteur: image.get_height(),
            echelle,
        });
        const cle = trouve ? `${trouve.x},${trouve.y},${trouve.nombre}` : null;
        if (suivi.cle === cle)
            return;
        suivi.cle = cle;
        suivi.calque?.destroy();
        suivi.calque = trouve ? this._peindre(acteur, trouve) : null;
        this._placer(fenetre);
        this._colorer(fenetre);
    }

    _peindre(acteur, {x, y, nombre}) {
        const surface = acteur.get_first_child();
        const calque = new Clutter.Actor({reactive: false});
        calque.disques = [];
        calque.caches = [];
        for (let i = 0; i < nombre; i++) {
            const cx = x + i * PAS;
            // Le fond recopie en direct une fine bande de la barre de titre, juste à droite
            // du bouton : il suit donc tout seul les changements de couleur de l'appli.
            const cache = new Clutter.Clone({source: surface});
            cache.centre = [cx, y];
            calque.add_child(cache);
            calque.caches.push(cache);

            const disque = new St.Widget({
                width: DISQUE, height: DISQUE,
                x: cx - DISQUE / 2, y: y - DISQUE / 2,
            });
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
        const [dx, dy] = [cadre.x - tampon.x, cadre.y - tampon.y];
        calque.visible = !fenetre.fullscreen;
        calque.set_position(dx, dy);
        for (const cache of calque.caches) {
            const [cx, cy] = cache.centre;
            const [sx, sy] = [dx + cx + PAS / 2 - .5, dy + cy - CACHE / 2];
            cache.set_clip(sx, sy, 1, CACHE);
            cache.set_scale(CACHE, 1);
            cache.set_position(cx - CACHE / 2 - sx * CACHE, cy - CACHE / 2 - sy);
        }
    }

    _colorer(fenetre) {
        const actif = fenetre.appears_focused;
        this._fenetres.get(fenetre)?.calque?.disques.forEach((disque, i) => {
            disque.style = `background-color: ${actif ? COULEURS[i] : GRIS}; ` +
                `border-radius: ${DISQUE}px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.12);`;
        });
    }
}
