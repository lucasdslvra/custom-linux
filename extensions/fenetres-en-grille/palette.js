// Le menu : une rangée de dessins par découpage, puis « Remplir l'écran » et « Taille précédente ».
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {ZONES} from './placement.js';

const RANGEES = [
    ['Moitiés', ['gauche', 'droite', 'haut', 'bas']],
    ['Tiers', ['tiersGauche', 'tiersCentre', 'tiersDroite', 'deuxTiersGauche', 'deuxTiersDroite']],
    ['Quarts', ['hautGauche', 'hautDroite', 'basGauche', 'basDroite']],
];
const DISQUE = 14;
const BORD = 10; // la souris peut dépasser un peu du menu sans le fermer

export class Palette {
    constructor(placement) {
        this._placement = placement;
        this._fenetre = null;
        this.auClavier = false;

        // Le menu s'accroche à un repère invisible, posé sur le bouton vert.
        this._repere = new St.Widget({width: DISQUE, height: DISQUE});
        Main.uiGroup.add_child(this._repere);
        this._menu = new PopupMenu.PopupMenu(this._repere, .5, St.Side.TOP);
        this._menu.box.add_style_class_name('grille-menu');
        this._menu.actor.hide();
        Main.uiGroup.add_child(this._menu.actor);
        this._clavier = new PopupMenu.PopupMenuManager(this._repere);

        RANGEES.forEach(([titre, zones]) => this._menu.box.add_child(this._rangee(titre, zones)));
        this._menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this._menu.addAction('Remplir l\'écran', () => this._agir(f => this._placement.remplir(f)));
        this._retablir = this._menu.addAction('Taille précédente',
            () => this._agir(f => this._placement.retablir(f)));

        this._menu.connect('open-state-changed', (_m, ouvert) => {
            if (!ouvert) {
                this._fenetre?.disconnectObject(this);
                this._fenetre = null;
            }
        });
    }

    destroy() {
        this._menu.destroy();
        this._repere.destroy();
        this._placement = null;
    }

    get ouverte() {
        return this._menu.isOpen;
    }

    // bouton : centre du bouton vert, ou null s'il n'a pas été trouvé.
    ouvrir(fenetre, bouton, {clavier = false} = {}) {
        this.fermer();
        const cadre = fenetre.get_frame_rect();
        const {x, y} = bouton ?? {x: cadre.x + cadre.width / 2, y: cadre.y + DISQUE};
        this._repere.set_position(Math.round(x - DISQUE / 2), Math.round(y - DISQUE / 2));

        this._fenetre = fenetre;
        this.auClavier = clavier;
        fenetre.connectObject(
            'size-changed', () => this.fermer(),
            'position-changed', () => this.fermer(),
            'unmanaging', () => this.fermer(), this);
        this._retablir.setSensitive(this._placement.peutRetablir(fenetre));

        // À la souris, rien n'est bloqué : le bouton vert reste cliquable sous le menu.
        if (clavier)
            this._clavier.addMenu(this._menu);
        else
            this._clavier.removeMenu(this._menu);
        this._menu.open();
        if (clavier)
            this._menu.actor.navigate_focus(null, St.DirectionType.TAB_FORWARD, false);
    }

    fermer() {
        this._menu.close();
    }

    // La souris est-elle sur le bouton, sur le menu ou entre les deux ?
    contient(x, y) {
        return [this._repere, this._menu.actor].some(acteur => {
            const [ax, ay] = acteur.get_transformed_position();
            const [l, h] = acteur.get_transformed_size();
            return x >= ax - BORD && y >= ay - BORD && x < ax + l + BORD && y < ay + h + BORD;
        });
    }

    _agir(action) {
        const fenetre = this._fenetre;
        this.fermer();
        if (!fenetre)
            return;
        Main.activateWindow(fenetre);
        action(fenetre);
    }

    _rangee(titre, zones) {
        const rangee = new St.BoxLayout({
            style_class: 'grille-rangee', orientation: Clutter.Orientation.VERTICAL,
        });
        const texte = new St.Label({text: titre, style_class: 'grille-titre', opacity: 160});
        rangee.add_child(texte);
        const boutons = new St.BoxLayout({style_class: 'grille-boutons'});
        rangee.add_child(boutons);
        for (const zone of zones.map(z => ZONES[z])) {
            const bouton = new St.Button({
                style_class: 'grille-bouton', can_focus: true, accessible_name: zone.nom, child: dessin(zone),
            });
            bouton.connect('clicked', () => this._agir(f => this._placement.placer(f, zone)));
            // Le titre de la rangée devient le nom du découpage visé.
            const nommer = () => (texte.text = bouton.hover || bouton.has_key_focus() ? zone.nom : titre);
            bouton.connect('notify::hover', nommer);
            bouton.connect('key-focus-in', nommer);
            bouton.connect('key-focus-out', nommer);
            // Sous GNOME 49, les flèches ne passent pas toutes seules d'un bouton à l'autre.
            bouton.connect('key-press-event', (_b, evenement) =>
                global.focus_manager.navigate_from_event?.(evenement) ?? Clutter.EVENT_PROPAGATE);
            boutons.add_child(bouton);
        }
        return rangee;
    }
}

// Un petit écran avec la zone remplie, dans la couleur du texte.
function dessin({x, y, l, h}) {
    const zone = new St.DrawingArea({style_class: 'grille-dessin'});
    zone.connect('repaint', () => {
        const cr = zone.get_context();
        const [largeur, hauteur] = zone.get_surface_size();
        const {scaleFactor: e} = St.ThemeContext.get_for_stage(global.stage);
        const couleur = zone.get_theme_node().get_foreground_color();
        cr.setSourceColor(couleur);

        cr.setLineWidth(1.5 * e);
        arrondi(cr, .75 * e, .75 * e, largeur - 1.5 * e, hauteur - 1.5 * e, 4 * e);
        cr.stroke();
        const [dx, dy] = [3 * e, 3 * e];
        const [dl, dh] = [largeur - 2 * dx, hauteur - 2 * dy];
        arrondi(cr, dx + x * dl, dy + y * dh, l * dl, h * dh, 1.8 * e);
        cr.fill();
        cr.$dispose();
    });
    return zone;
}

function arrondi(cr, x, y, l, h, rayon) {
    const quart = Math.PI / 2;
    cr.newSubPath();
    cr.arc(x + l - rayon, y + rayon, rayon, -quart, 0);
    cr.arc(x + l - rayon, y + h - rayon, rayon, 0, quart);
    cr.arc(x + rayon, y + h - rayon, rayon, quart, 2 * quart);
    cr.arc(x + rayon, y + rayon, rayon, 2 * quart, 3 * quart);
    cr.closePath();
}
