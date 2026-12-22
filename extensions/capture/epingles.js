// Les captures épinglées : elles flottent au-dessus des fenêtres.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {versContenu} from './image.js';

const VISIBLE_MIN = 40;   // ce qui reste toujours attrapable à l'écran
const COTE_MIN = 24;
const ZOOM_MAX = 5;

// Gardées ici, les captures reviennent après le verrouillage de l'écran, qui arrête l'extension.
const captures = [];

export class Epingles {
    // actions : copierImage(image) et copierTexte(image). change() : le nombre a changé.
    constructor(actions, change) {
        this._actions = actions;
        this._change = change;
        this._acteurs = new Map();
        Main.overview.connectObject(
            'showing', () => this._montrer(false), 'hidden', () => this._montrer(true), this);
        Main.layoutManager.connectObject('monitors-changed', () => {
            this._acteurs.forEach(a => a.ramener());
        }, this);
        captures.forEach(c => this._poser(c));
    }

    destroy() {
        Main.overview.disconnectObject(this);
        Main.layoutManager.disconnectObject(this);
        [...this._acteurs.keys()].forEach(c => this._enlever(c));
    }

    get nombre() {
        return captures.length;
    }

    // Sans position, la capture arrive au centre de l'écran.
    ajouter(image) {
        const largeur = image.pixbuf.width / image.echelle;
        const hauteur = image.pixbuf.height / image.echelle;
        const ecran = Main.layoutManager.currentMonitor;
        const capture = {
            image, zoom: 1, largeur, hauteur,
            x: image.x ?? Math.round(ecran.x + (ecran.width - largeur) / 2),
            y: image.y ?? Math.round(ecran.y + (ecran.height - hauteur) / 2),
        };
        captures.push(capture);
        this._poser(capture);
        this._change();
    }

    toutFermer() {
        captures.splice(0).forEach(c => this._enlever(c));
        this._change();
    }

    _poser(capture) {
        const epingle = new Epingle(capture, this._actions, () => {
            captures.splice(captures.indexOf(capture), 1);
            this._enlever(capture);
            this._change();
        });
        epingle.visible = !Main.overview.visible;
        this._acteurs.set(capture, epingle);
        Main.layoutManager.addChrome(epingle);
        epingle.ramener();
        // Sans cela, une vidéo en plein écran s'afficherait par-dessus.
        global.compositor.disable_unredirect();
    }

    _enlever(capture) {
        this._acteurs.get(capture).destroy();
        this._acteurs.delete(capture);
        global.compositor.enable_unredirect();
    }

    _montrer(visible) {
        this._acteurs.forEach(a => (a.visible = visible));
    }
}

const Epingle = GObject.registerClass(
class Epingle extends St.Widget {
    _init(capture, actions, fermer) {
        super._init({reactive: true, track_hover: true, accessible_name: 'Capture épinglée'});
        this._capture = capture;

        const remplir = cadre => {
            cadre.add_constraint(new Clutter.BindConstraint({source: this, coordinate: Clutter.BindCoordinate.SIZE}));
            this.add_child(cadre);
        };
        // L'ombre a son propre élément : GNOME la dessinerait par-dessus l'image.
        // Une fenêtre a déjà la sienne, dans l'image.
        if (!capture.image.fenetre)
            remplir(new St.Widget({style_class: 'capture-ombre'}));
        remplir(new Clutter.Actor({content: versContenu(capture.image)}));

        this._outils = new St.BoxLayout({style_class: 'capture-outils', reactive: true, visible: false});
        for (const [icone, nom, action] of [
            ['edit-copy-symbolic', 'Copier l’image', () => actions.copierImage(capture.image)],
            [actions.iconeTexte, 'Copier le texte', () => actions.copierTexte(capture.image)],
            ['window-close-symbolic', 'Fermer', fermer],
        ]) {
            const bouton = new St.Button({
                style_class: 'capture-outil', accessible_name: nom,
                child: new St.Icon({...typeof icone === 'string' ? {icon_name: icone} : {gicon: icone}, icon_size: 16}),
            });
            bouton.connect('clicked', action);
            this._outils.add_child(bouton);
        }
        this.add_child(this._outils);
        this.connect('notify::hover', () => {
            this._outils.visible = this.hover;
            this._placerOutils();
        });

        const geste = new Clutter.PanGesture();
        geste.connect('recognize', () => {
            this.get_parent().set_child_above_sibling(this, this._premiere());
            this._origine = [capture.x, capture.y];
            const debut = geste.get_begin_centroid_abs();
            this._debut = [debut.x, debut.y];
            this._suivre(geste);
        });
        geste.connect('pan-update', () => this._suivre(geste));
        this.add_action(geste);
        this._appliquer();
    }

    _suivre(geste) {
        const {x, y} = geste.get_centroid_abs();
        this._capture.x = this._origine[0] + x - this._debut[0];
        this._capture.y = this._origine[1] + y - this._debut[1];
        this._appliquer();
    }

    // L'épingle la plus haute : celle qu'on attrape passe devant les autres, mais pas devant les menus.
    _premiere() {
        return this.get_parent().get_children().filter(a => a instanceof Epingle).at(-1);
    }

    // La molette agrandit ou réduit autour du pointeur.
    vfunc_scroll_event(evenement) {
        const crans = {
            [Clutter.ScrollDirection.UP]: 1,
            [Clutter.ScrollDirection.DOWN]: -1,
            [Clutter.ScrollDirection.SMOOTH]: -evenement.get_scroll_delta()[1],
        }[evenement.get_scroll_direction()] ?? 0;
        if (!crans)
            return Clutter.EVENT_STOP;
        const c = this._capture;
        const petit = Math.min(1, COTE_MIN / Math.min(c.largeur, c.hauteur));
        const zoom = Math.min(Math.max(c.zoom * 1.1 ** crans, petit), ZOOM_MAX);
        const [x, y] = evenement.get_coords();
        c.x = x - (x - c.x) * zoom / c.zoom;
        c.y = y - (y - c.y) * zoom / c.zoom;
        c.zoom = zoom;
        this._appliquer();
        return Clutter.EVENT_STOP;
    }

    // Garde un morceau de la capture sur un écran, même après un changement d'écrans.
    ramener() {
        const c = this._capture;
        const [l, h] = [c.largeur * c.zoom, c.hauteur * c.zoom];
        const visible = Main.layoutManager.monitors.some(m =>
            Math.min(c.x + l, m.x + m.width) - Math.max(c.x, m.x) >= Math.min(VISIBLE_MIN, l) &&
            Math.min(c.y + h, m.y + m.height) - Math.max(c.y, m.y) >= Math.min(VISIBLE_MIN, h));
        const ecran = Main.layoutManager.primaryMonitor;
        if (visible || !ecran)
            return;
        c.x = ecran.x + Math.max(0, (ecran.width - l) / 2);
        c.y = ecran.y + Math.max(0, (ecran.height - h) / 2);
        this._appliquer();
    }

    _appliquer() {
        const c = this._capture;
        this.set_position(Math.round(c.x), Math.round(c.y));
        this.set_size(Math.round(c.largeur * c.zoom), Math.round(c.hauteur * c.zoom));
        this._placerOutils();
    }

    // Dans le coin de la capture, ou à côté si elle est trop petite pour rester lisible dessous.
    _placerOutils() {
        if (!this._outils.visible)
            return;
        const [, l] = this._outils.get_preferred_width(-1);
        const [, h] = this._outils.get_preferred_height(-1);
        if (this.width > l * 1.6 && this.height > h * 2.5) {
            this._outils.set_position(this.width - l - 6, 6);
            return;
        }
        const ecran = Main.layoutManager.findMonitorForActor(this) ?? Main.layoutManager.primaryMonitor;
        const dessous = this.y + this.height + h <= ecran.y + ecran.height;
        const x = Math.min(Math.max(this.x + (this.width - l) / 2, ecran.x), ecran.x + ecran.width - l);
        this._outils.set_position(Math.round(x - this.x), dessous ? this.height : -h);
    }
});
