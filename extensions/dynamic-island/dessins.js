// Les deux petits dessins animés : les ondes de la musique et l'anneau d'un minuteur.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

const BARRES = 4;
// Huit images par seconde suffisent, et ménagent la batterie.
const PAS_MS = 125;
const REPOS = [0.35, 0.7, 0.5, 0.3];

export const Ondes = GObject.registerClass(
class IleOndes extends St.BoxLayout {
    _init() {
        super._init({style_class: 'ile-ondes', y_align: Clutter.ActorAlign.CENTER});
        this._actives = false;
        this._minuterie = 0;
        this._temps = 0;
        for (let i = 0; i < BARRES; i++) {
            const barre = new St.Widget({style_class: 'ile-onde', scale_y: REPOS[i]});
            barre.set_pivot_point(0.5, 0.5);
            this.add_child(barre);
        }
        this._energie = Gio.PowerProfileMonitor.dup_default();
        this._energie.connectObject('notify::power-saver-enabled', () => this._suivre(), this);
        St.Settings.get().connectObject('notify::enable-animations', () => this._suivre(), this);
        this.connect('notify::mapped', () => this._suivre());
        this.connect('destroy', () => this._arreter());
    }

    set couleur(couleur) {
        this.get_children().forEach(barre => (barre.style = couleur ? `background-color: ${couleur};` : null));
    }

    set actives(actives) {
        this._actives = actives;
        this._suivre();
    }

    _suivre() {
        const bouger = this._actives && this.mapped && St.Settings.get().enable_animations &&
            !this._energie.power_saver_enabled;
        if (!bouger) {
            this._arreter();
            this.get_children().forEach((barre, i) => (barre.scale_y = REPOS[i]));
        } else if (!this._minuterie) {
            this._minuterie = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, PAS_MS, () => {
                this._temps += PAS_MS / 1000;
                this.get_children().forEach((barre, i) => {
                    const vague = Math.sin(this._temps * (5.1 + i * 1.3) + i * 1.9) * Math.sin(this._temps * 2.3 + i);
                    barre.scale_y = 0.6 + 0.4 * vague;
                });
                return GLib.SOURCE_CONTINUE;
            });
        }
    }

    _arreter() {
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = 0;
    }
});

export const Anneau = GObject.registerClass(
class IleAnneau extends St.DrawingArea {
    _init() {
        super._init({style_class: 'ile-anneau', y_align: Clutter.ActorAlign.CENTER});
        this._part = 1;
    }

    set part(part) {
        this._part = part;
        this.queue_repaint();
    }

    vfunc_repaint() {
        const cr = this.get_context();
        const [largeur, hauteur] = this.get_surface_size();
        const couleur = this.get_theme_node().get_foreground_color();
        const trait = largeur / 7;
        const rayon = (Math.min(largeur, hauteur) - trait) / 2;
        cr.setLineWidth(trait);
        cr.setSourceRGBA(couleur.red / 255, couleur.green / 255, couleur.blue / 255, 0.3);
        cr.arc(largeur / 2, hauteur / 2, rayon, 0, 2 * Math.PI);
        cr.stroke();
        cr.setSourceRGBA(couleur.red / 255, couleur.green / 255, couleur.blue / 255, 1);
        cr.arc(largeur / 2, hauteur / 2, rayon, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * this._part);
        cr.stroke();
        cr.$dispose();
    }
});
