// Les petits textes, la courbe des deux dernières minutes et les barres des cœurs.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

const DUREE = 120;  // secondes affichées
const TROU = 6;     // au-delà, rien n'a été mesuré : on coupe la ligne

// Couleurs lisibles en clair comme en sombre, et distinctes pour les daltoniens.
const COULEURS = [[0.039, 0.518, 1], [0.851, 0.408, 0.039]];
const ROUGE = [1, 0.27, 0.23];

// Petit texte atténué. L'opacité garde la couleur du thème, claire ou sombre.
export function discret(proprietes = {}) {
    return new St.Label({style_class: 'moniteur-discret', opacity: 175, ...proprietes});
}

export const Courbe = GObject.registerClass(
class Courbe extends St.BoxLayout {
    _init() {
        super._init({orientation: Clutter.Orientation.VERTICAL, style_class: 'moniteur-carte', x_expand: true});
        this._entete = new St.BoxLayout({style_class: 'moniteur-legende'});
        this._zone = new St.DrawingArea({style_class: 'moniteur-courbe', x_expand: true, reactive: true});
        this._zone.connect('repaint', () => this._dessiner());
        this._zone.connect('motion-event', (_a, evenement) => {
            const [x] = evenement.get_coords();
            this._survol = x - this._zone.get_transformed_position()[0];
            this._actualiser();
            return Clutter.EVENT_PROPAGATE;
        });
        this._zone.connect('leave-event', () => {
            this._survol = null;
            this._actualiser();
            return Clutter.EVENT_PROPAGATE;
        });
        this.add_child(this._entete);
        this.add_child(this._zone);
        this._survol = null;
        this._noms = null;
    }

    montrer(courbe, historique) {
        this._courbe = courbe;
        this._historique = historique;
        const noms = courbe.series.map(s => s.nom).join('|');
        if (noms !== this._noms) {
            this._noms = noms;
            this._entete.remove_all_children();
            courbe.series.forEach((s, i) => {
                if (courbe.series.length > 1) {
                    this._entete.add_child(new St.Widget({
                        style_class: `moniteur-pastille moniteur-couleur-${i + 1}`, y_align: Clutter.ActorAlign.CENTER,
                    }));
                }
                this._entete.add_child(discret({text: s.nom}));
            });
            this._entete.add_child(this._valeur = discret({x_expand: true, x_align: Clutter.ActorAlign.END}));
        }
        this._actualiser();
    }

    _echelle() {
        const {max} = this._courbe;
        if (max)
            return max;
        // Échelle automatique : 1, 2 ou 5 suivi de zéros, juste au-dessus du maximum.
        const haut = Math.max(1, ...this._historique.flatMap(p => p.valeurs));
        const dizaine = 10 ** Math.floor(Math.log10(haut));
        return [1, 2, 5, 10].map(n => n * dizaine).find(n => n >= haut);
    }

    // Le point mesuré le plus proche de la souris.
    _pointSurvole() {
        if (this._survol === null || !this._historique.length)
            return null;
        const fin = this._historique.at(-1).t;
        const t = fin - DUREE * (1 - this._survol / this._zone.width);
        const p = this._historique.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a);
        return Math.abs(p.t - t) <= TROU ? p : null;
    }

    _actualiser() {
        const {format} = this._courbe;
        const p = this._pointSurvole();
        this._valeur.text = p
            ? `Il y a ${Math.round(this._historique.at(-1).t - p.t)} s : ${p.valeurs.map(format).join('  ·  ')}`
            : `2 min  ·  max. ${format(this._echelle())}`;
        this._zone.queue_repaint();
    }

    _dessiner() {
        const cr = this._zone.get_context();
        const [l, h] = this._zone.get_surface_size();
        const echelle = this._zone.get_resource_scale?.() ?? 1;
        const largeur = l / echelle, hauteur = h / echelle;
        if (this._courbe) {
            const haut = 2, bas = hauteur - 1;
            const texte = this._zone.get_theme_node().get_foreground_color();
            cr.setSourceRGBA(texte.red / 255, texte.green / 255, texte.blue / 255, 0.12);
            cr.setLineWidth(1);
            for (const part of [0, 0.5, 1]) {
                const y = Math.round(haut + (bas - haut) * part) - 0.5;
                cr.moveTo(0, y);
                cr.lineTo(largeur, y);
            }
            cr.stroke();

            const fin = this._historique.at(-1)?.t ?? 0;
            const max = this._echelle();
            const x = t => largeur - 3 - (fin - t) / DUREE * largeur;
            const y = v => bas - Math.min(1, v / max) * (bas - haut);
            this._courbe.series.forEach((_s, i) => {
                const troncons = [];
                let avant = null;
                for (const p of this._historique) {
                    if (!avant || p.t - avant > TROU)
                        troncons.push([]);
                    troncons.at(-1).push([x(p.t), y(p.valeurs[i] ?? 0)]);
                    avant = p.t;
                }
                for (const points of troncons) {
                    const tracer = () => points.forEach(([px, py], n) => n ? cr.lineTo(px, py) : cr.moveTo(px, py));
                    if (this._courbe.series.length === 1) {
                        tracer();
                        cr.lineTo(points.at(-1)[0], bas);
                        cr.lineTo(points[0][0], bas);
                        cr.closePath();
                        cr.setSourceRGBA(...COULEURS[i], 0.18);
                        cr.fill();
                    }
                    tracer();
                    cr.setSourceRGBA(...COULEURS[i], 1);
                    cr.setLineWidth(2);
                    cr.setLineJoin(1);
                    cr.stroke();
                }
            });

            const p = this._pointSurvole();
            if (p) {
                cr.setSourceRGBA(texte.red / 255, texte.green / 255, texte.blue / 255, 0.4);
                cr.setLineWidth(1);
                cr.moveTo(x(p.t), 0);
                cr.lineTo(x(p.t), hauteur);
                cr.stroke();
                p.valeurs.forEach((v, i) => {
                    cr.setSourceRGBA(...COULEURS[i], 1);
                    cr.arc(x(p.t), y(v), 4, 0, 2 * Math.PI);
                    cr.fill();
                });
            }
        }
        cr.$dispose();
    }
});

// Une barre verticale par cœur logique.
export const Coeurs = GObject.registerClass(
class Coeurs extends St.BoxLayout {
    _init() {
        super._init({orientation: Clutter.Orientation.VERTICAL, style_class: 'moniteur-carte', x_expand: true});
        this._titre = discret();
        this._zone = new St.DrawingArea({style_class: 'moniteur-coeurs', x_expand: true, reactive: true});
        this._zone.connect('repaint', () => this._dessiner());
        this._zone.connect('motion-event', (_a, evenement) => {
            const [x] = evenement.get_coords();
            this._survol = (x - this._zone.get_transformed_position()[0]) / this._zone.width;
            this._actualiser();
            return Clutter.EVENT_PROPAGATE;
        });
        this._zone.connect('leave-event', () => {
            this._survol = null;
            this._actualiser();
            return Clutter.EVENT_PROPAGATE;
        });
        this.add_child(this._titre);
        this.add_child(this._zone);
        this._survol = null;
        this._charges = [];
    }

    montrer(charges) {
        this._charges = charges;
        this._actualiser();
    }

    _actualiser() {
        const n = this._charges.length;
        const i = this._survol === null ? -1 : Math.min(n - 1, Math.max(0, Math.floor(this._survol * n)));
        this._titre.text = i >= 0 ? `Cœur ${i + 1} : ${Math.round(this._charges[i])} %` : 'Charge de chaque cœur';
        this._zone.queue_repaint();
    }

    _dessiner() {
        const cr = this._zone.get_context();
        const [l, h] = this._zone.get_surface_size();
        const echelle = this._zone.get_resource_scale?.() ?? 1;
        const largeur = l / echelle, hauteur = h / echelle;
        const n = this._charges.length;
        const texte = this._zone.get_theme_node().get_foreground_color();
        const pas = largeur / Math.max(1, n);
        const epaisseur = Math.min(16, pas - 3);
        this._charges.forEach((charge, i) => {
            const x = i * pas + (pas - epaisseur) / 2;
            cr.setSourceRGBA(texte.red / 255, texte.green / 255, texte.blue / 255, 0.10);
            barre(cr, x, 0, epaisseur, hauteur);
            cr.setSourceRGBA(...charge >= 95 ? ROUGE : COULEURS[0], 1);
            const haut = Math.max(2, hauteur * charge / 100);
            barre(cr, x, hauteur - haut, epaisseur, haut);
        });
        cr.$dispose();
    }
});

// Rectangle arrondi en haut, posé sur la ligne du bas.
function barre(cr, x, y, l, h) {
    const r = Math.min(3, l / 2, h);
    cr.moveTo(x, y + h);
    cr.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
    cr.arc(x + l - r, y + r, r, 1.5 * Math.PI, 2 * Math.PI);
    cr.lineTo(x + l, y + h);
    cr.closePath();
    cr.fill();
}
