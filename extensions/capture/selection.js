// Les deux outils plein écran : choisir une zone, relever une couleur.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {decouper, figerEcran} from './image.js';

const ZONE_MIN = 4;   // en dessous, c'est un clic et non une zone
const VISEE = 34;     // taille de la croix qui remplace la souris
const COTE = 17;      // pixels montrés dans la loupe, en largeur et en hauteur
const GROSSI = 10;    // taille d'un pixel dans la loupe

let ouvert = null;

// Rend l'image choisie et sa place à l'écran, ou null si l'utilisateur annule.
export function choisirZone(consigne) {
    return ouvrir(fige => new ChoixZone(fige, consigne));
}

// Rend [rouge, vert, bleu], ou null si l'utilisateur annule.
export function choisirCouleur() {
    return ouvrir(fige => new ChoixCouleur(fige));
}

export function annuler() {
    ouvert?.finir(null);
    ouvert = null;
}

async function ouvrir(creer) {
    if (ouvert)
        return null;
    // Réserve la place : deux appuis rapides n'ouvrent pas deux outils.
    const reserve = ouvert = {finir() {}};
    try {
        const fige = await figerEcran();
        if (ouvert !== reserve)
            return null;
        ouvert = creer(fige);
        return await ouvert.resultat;
    } finally {
        ouvert = null;
    }
}

// L'écran figé, posé par-dessus tout le reste. Échap annule.
const Outil = GObject.registerClass(
class Outil extends St.Widget {
    _init(fige, curseur) {
        super._init({reactive: true, can_focus: true, content: fige.contenu});
        this._fige = fige;
        this.resultat = new Promise(ok => (this._ok = ok));
        this.add_constraint(new Clutter.BindConstraint({
            source: global.stage, coordinate: Clutter.BindCoordinate.ALL,
        }));
        Main.uiGroup.add_child(this);

        // Ferme les menus ouverts : ils sont déjà sur l'image, et ils gardent la souris.
        Main.layoutManager.emit('system-modal-opened');
        this._prise = Main.pushModal(this);
        // GNOME 51 accorde toujours la souris et n'a plus cette vérification.
        if (this._prise.get_seat_state && this._prise.get_seat_state() !== Clutter.GrabState.ALL) {
            this.finir(null);
            throw new Error('Une autre fenêtre de GNOME garde la souris.');
        }
        montrerCurseur(this, curseur);
    }

    finir(resultat) {
        if (!this._prise)
            return;
        montrerCurseur(this, 'DEFAULT');
        Main.popModal(this._prise);
        this._prise = null;
        this._ok(resultat);
        this.destroy();
    }

    vfunc_key_press_event(evenement) {
        if (evenement.get_key_symbol() === Clutter.KEY_Escape)
            this.finir(null);
        return Clutter.EVENT_STOP;
    }
});

const ChoixZone = GObject.registerClass(
class ChoixZone extends Outil {
    _init(fige, consigne) {
        super._init(fige, 'NONE');
        this._voiles = Array.from({length: 4}, () => {
            const voile = new St.Widget({style_class: 'capture-voile'});
            this.add_child(voile);
            return voile;
        });
        this._cadre = new St.Widget({style_class: 'capture-cadre', visible: false});
        this._bulle = new St.Label({style_class: 'capture-bulle', text: consigne});
        this.add_child(this._cadre);
        this.add_child(this._bulle);

        // La croix de certains thèmes de curseurs, dont MacTahoe, est presque invisible sur l'écran assombri.
        this._facteur = St.ThemeContext.get_for_stage(global.stage).scaleFactor;
        this._visee = new St.DrawingArea({width: VISEE * this._facteur, height: VISEE * this._facteur});
        this._visee.connect('repaint', () => this._dessinerVisee());
        this.add_child(this._visee);
        this._viser(...global.get_pointer());
        this._montrer(0, 0, 0, 0);

        const [, largeur] = this._bulle.get_preferred_width(-1);
        const ecran = Main.layoutManager.currentMonitor;
        this._bulle.set_position(
            Math.round(ecran.x + (ecran.width - largeur) / 2), Math.round(ecran.y + ecran.height * 0.08));

        const geste = new Clutter.PanGesture();
        geste.set_begin_threshold(0);
        geste.connect('recognize', () => {
            const {x, y} = geste.get_centroid_abs();
            this._depart = [x, y];
        });
        geste.connect('pan-update', () => this._suivre(geste));
        geste.connect('end', () => {
            this._suivre(geste);
            this._terminer();
        });
        geste.connect('cancel', () => this._recommencer());
        this.add_action(geste);
    }

    vfunc_motion_event(evenement) {
        this._viser(...evenement.get_coords());
        return Clutter.EVENT_PROPAGATE;
    }

    _viser(x, y) {
        const moitie = VISEE * this._facteur / 2;
        this._visee.set_position(Math.round(x - moitie), Math.round(y - moitie));
    }

    // Blanche avec un contour noir, pour se voir sur toutes les couleurs. Le centre reste vide.
    _dessinerVisee() {
        const cr = this._visee.get_context();
        const [milieu, vide, bout] = [VISEE / 2, 4, 3];
        cr.scale(this._facteur, this._facteur);
        cr.setLineCap(1);
        for (const [gris, epaisseur] of [[0, 4.5], [1, 2]]) {
            cr.setSourceRGB(gris, gris, gris);
            cr.setLineWidth(epaisseur);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                cr.moveTo(milieu + dx * vide, milieu + dy * vide);
                cr.lineTo(milieu + dx * (milieu - bout), milieu + dy * (milieu - bout));
            }
            cr.stroke();
        }
        cr.$dispose();
    }

    _suivre(geste) {
        const {x, y} = geste.get_centroid_abs();
        this._viser(x, y);
        if (!this._depart)
            return;
        const borner = (v, max) => Math.min(Math.max(v, 0), max);
        const [x1, x2] = [this._depart[0], borner(x, global.stage.width)].sort((a, b) => a - b);
        const [y1, y2] = [this._depart[1], borner(y, global.stage.height)].sort((a, b) => a - b);
        this._zone = [Math.floor(x1), Math.floor(y1), Math.ceil(x2) - Math.floor(x1), Math.ceil(y2) - Math.floor(y1)];
        this._montrer(...this._zone);
    }

    _montrer(x, y, l, h) {
        const [L, H] = [global.stage.width, global.stage.height];
        [[0, 0, L, y], [0, y + h, L, H - y - h], [0, y, x, h], [x + l, y, L - x - l, h]].forEach(([vx, vy, vl, vh], i) => {
            this._voiles[i].set_position(vx, vy);
            this._voiles[i].set_size(vl, vh);
        });
        this._cadre.visible = l > 0 && h > 0;
        this._cadre.set_position(x - 1, y - 1);
        this._cadre.set_size(l + 2, h + 2);
        this._bulle.visible = !this._cadre.visible;
    }

    _recommencer() {
        this._depart = this._zone = null;
        this._montrer(0, 0, 0, 0);
    }

    async _terminer() {
        const zone = this._zone;
        if (!zone || zone[2] < ZONE_MIN || zone[3] < ZONE_MIN) {
            this._recommencer();
            return;
        }
        const {contenu, echelle} = this._fige;
        this.finir(decouper(contenu.get_texture(), zone.map(v => Math.round(v * echelle)), echelle)
            .then(image => ({...image, x: zone[0], y: zone[1]})));
    }
});

const ChoixCouleur = GObject.registerClass(
class ChoixCouleur extends Outil {
    _init(fige) {
        super._init(fige, 'NONE');
        this._facteur = St.ThemeContext.get_for_stage(global.stage).scaleFactor;
        this._texture = fige.contenu.get_texture();
        this._taille = COTE * GROSSI * this._facteur;
        this._loupe = new St.DrawingArea({width: this._taille, height: this._taille, visible: false});
        this._loupe.connect('repaint', () => this._dessiner());
        this._bulle = new St.Label({style_class: 'capture-bulle capture-code', visible: false});
        this.add_child(this._loupe);
        this.add_child(this._bulle);

        const geste = new Clutter.ClickGesture();
        geste.connect('recognize', () => {
            const {x, y} = geste.get_coords_abs();
            this._choisi = true;
            this._viser(x, y);
        });
        this.add_action(geste);
        const [x, y] = global.get_pointer();
        this._viser(x, y);
    }

    vfunc_motion_event(evenement) {
        this._viser(...evenement.get_coords());
        return Clutter.EVENT_STOP;
    }

    vfunc_key_press_event(evenement) {
        const pas = evenement.get_state() & Clutter.ModifierType.SHIFT_MASK ? 10 : 1;
        const deplacer = (dx, dy) => this._viserPixel(this._px + dx * pas, this._py + dy * pas);
        switch (evenement.get_key_symbol()) {
        case Clutter.KEY_Left: deplacer(-1, 0); break;
        case Clutter.KEY_Right: deplacer(1, 0); break;
        case Clutter.KEY_Up: deplacer(0, -1); break;
        case Clutter.KEY_Down: deplacer(0, 1); break;
        case Clutter.KEY_Return:
        case Clutter.KEY_KP_Enter:
        case Clutter.KEY_space:
            this._choisi = true;
            this._viserPixel(this._px, this._py);
            break;
        default: return super.vfunc_key_press_event(evenement);
        }
        return Clutter.EVENT_STOP;
    }

    _viser(x, y) {
        this._viserPixel(Math.floor(x * this._fige.echelle), Math.floor(y * this._fige.echelle));
    }

    // Position en pixels réels de l'écran.
    _viserPixel(px, py) {
        // Une fois la couleur choisie, un dernier mouvement ne la change plus.
        if (this._fixe)
            return;
        this._fixe = this._choisi;
        this._px = Math.min(Math.max(px, 0), this._texture.get_width() - 1);
        this._py = Math.min(Math.max(py, 0), this._texture.get_height() - 1);
        this._perime = true;
        if (!this._lecture)
            this._lire().catch(e => {
                logError(e, 'Capture');
                this.finir(null);
            });
    }

    // Une seule lecture à la fois ; la dernière position demandée est toujours lue.
    async _lire() {
        this._lecture = true;
        while (this._perime && this._prise) {
            this._perime = false;
            const [px, py, choisi] = [this._px, this._py, this._choisi];
            const moitie = (COTE - 1) / 2;
            const [x1, y1] = [Math.max(px - moitie, 0), Math.max(py - moitie, 0)];
            const x2 = Math.min(px + moitie + 1, this._texture.get_width());
            const y2 = Math.min(py + moitie + 1, this._texture.get_height());
            // eslint-disable-next-line no-await-in-loop
            const {pixbuf} = await decouper(this._texture, [x1, y1, x2 - x1, y2 - y1], 1);
            if (!this._prise)
                return;
            const octets = pixbuf.read_pixel_bytes().toArray();
            this._pixel = (colonne, ligne) => {
                const [x, y] = [px - moitie + colonne - x1, py - moitie + ligne - y1];
                if (x < 0 || y < 0 || x >= pixbuf.width || y >= pixbuf.height)
                    return null;
                const i = y * pixbuf.rowstride + x * pixbuf.n_channels;
                return [octets[i], octets[i + 1], octets[i + 2]];
            };
            const couleur = this._pixel(moitie, moitie);
            if (choisi) {
                this.finir(couleur);
                return;
            }
            this._placer(px, py, couleur);
        }
        this._lecture = false;
    }

    _placer(px, py, couleur) {
        const {echelle} = this._fige;
        const [x, y] = [(px + 0.5) / echelle, (py + 0.5) / echelle];
        this._loupe.set_position(Math.round(x - this._taille / 2), Math.round(y - this._taille / 2));
        this._loupe.show();
        this._loupe.queue_repaint();

        this._bulle.text = enHex(couleur);
        this._bulle.show();
        const [, largeur] = this._bulle.get_preferred_width(-1);
        const [, hauteur] = this._bulle.get_preferred_height(-1);
        const ecart = this._taille / 2 + 10 * this._facteur;
        const dessous = y + ecart + hauteur < global.stage.height;
        this._bulle.set_position(
            Math.round(Math.min(Math.max(x - largeur / 2, 0), global.stage.width - largeur)),
            Math.round(dessous ? y + ecart : y - ecart - hauteur));
    }

    _dessiner() {
        const cr = this._loupe.get_context();
        const [taille, rayon] = [this._taille, this._taille / 2];
        const pas = taille / COTE;
        cr.arc(rayon, rayon, rayon - 2 * this._facteur, 0, 2 * Math.PI);
        cr.clipPreserve();
        cr.setSourceRGB(0.1, 0.1, 0.1);
        cr.fill();
        cr.setAntialias(1); // cases nettes, sans lisière entre elles
        for (let ligne = 0; ligne < COTE; ligne++) {
            for (let colonne = 0; colonne < COTE; colonne++) {
                const couleur = this._pixel(colonne, ligne);
                if (!couleur)
                    continue;
                cr.setSourceRGB(...couleur.map(v => v / 255));
                cr.rectangle(colonne * pas, ligne * pas, pas, pas);
                cr.fill();
            }
        }
        cr.setAntialias(0);
        cr.resetClip();

        // Le pixel relevé, entouré de noir et de blanc pour se voir sur toutes les couleurs.
        const milieu = (COTE - 1) / 2 * pas;
        for (const [gris, bord] of [[0, 1.5], [1, 0.5]]) {
            cr.setSourceRGB(gris, gris, gris);
            cr.setLineWidth(this._facteur);
            cr.rectangle(milieu - bord * this._facteur, milieu - bord * this._facteur,
                pas + 2 * bord * this._facteur, pas + 2 * bord * this._facteur);
            cr.stroke();
        }
        for (const [gris, opacite, epaisseur] of [[0, 0.35, 5], [1, 1, 3]]) {
            cr.setSourceRGBA(gris, gris, gris, opacite);
            cr.setLineWidth(epaisseur * this._facteur);
            cr.arc(rayon, rayon, rayon - 2.5 * this._facteur, 0, 2 * Math.PI);
            cr.stroke();
        }
        cr.$dispose();
    }
});

export function enHex(couleur) {
    return `#${couleur.map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

// GNOME 51 donne un curseur à chaque élément, les versions d'avant à tout l'écran.
function montrerCurseur(acteur, nom) {
    if (acteur.set_cursor_type)
        acteur.set_cursor_type(Clutter.CursorType[nom]);
    else
        global.display.set_cursor(Meta.Cursor[nom]);
}
