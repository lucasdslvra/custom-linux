// Le titre en cours, à côté de la date et de l'heure. Un clic ouvre les notifications,
// où se trouve le panneau.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

// Cette extension montre déjà le titre autour de l'heure.
const ILE = 'dynamic-island@lucasdslvra.github.io';

export class Titre {
    constructor(lecteur, pochette, uuid) {
        this._lecteur = lecteur;
        this._pochette = pochette;
        this._horloge = Main.panel.statusArea.dateMenu;

        this._icone = new St.Icon({
            style_class: 'spotify-titre-icone',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._texte = new St.Label({
            style_class: 'spotify-titre-texte',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._texte.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        const boite = new St.BoxLayout({style_class: 'spotify-titre-boite'});
        boite.add_child(this._icone);
        boite.add_child(this._texte);

        this._bouton = new PanelMenu.Button(0.5, 'Spotify', true);
        this._bouton.add_style_class_name('spotify-titre');
        this._bouton.can_focus = false;
        this._bouton.label_actor = this._texte;
        this._bouton.add_child(boite);
        const clic = new Clutter.ClickGesture();
        clic.set_recognize_on_press(true);
        clic.connect('recognize', () => this._horloge.menu.toggle());
        this._bouton.add_action(clic);
        Main.panel.addToStatusArea(uuid, this._bouton, 0, 'center');

        // Même largeur de l'autre côté de l'heure, pour qu'elle reste au milieu de l'écran.
        this._contrepoids = new St.Widget();
        this._contrepoids.add_constraint(new Clutter.BindConstraint({
            source: this._bouton.container,
            coordinate: Clutter.BindCoordinate.WIDTH,
        }));

        // Une autre extension peut déplacer l'heure après coup.
        this._horloge.container.connectObject('parent-set', () => {
            this._attente ??= global.compositor.get_laters().add('before-redraw', () => {
                this._attente = null;
                this._placer();
                return false;
            });
        }, this);
        this._placer();

        // Rattachés au bouton : si GNOME le détruit à la fermeture de session, tout s'arrête.
        lecteur.connectObject('change', () => this._afficher(), this._bouton);
        pochette.connectObject('change', () => this._afficher(), this._bouton);
        Main.extensionManager.connectObject('extension-state-changed', (_m, extension) => {
            if (extension.uuid === ILE)
                this._afficher();
        }, this._bouton);
        this._afficher();
    }

    destroy() {
        if (this._attente)
            global.compositor.get_laters().remove(this._attente);
        this._horloge.container.disconnectObject(this);
        this._contrepoids.destroy();
        this._bouton.destroy();
    }

    _placer() {
        const heure = this._horloge.container;
        const boite = heure.get_parent();
        if (!boite)
            return;
        for (const acteur of [this._bouton.container, this._contrepoids])
            acteur.get_parent()?.remove_child(acteur);

        // À droite de l'écran, le titre se met avant l'heure, qui ne bouge donc pas.
        if (boite === Main.panel._rightBox)
            boite.insert_child_below(this._bouton.container, heure);
        else
            boite.insert_child_above(this._bouton.container, heure);
        if (boite === Main.panel._centerBox)
            boite.insert_child_below(this._contrepoids, heure);
    }

    _afficher() {
        const {actif, titre, artiste, enLecture} = this._lecteur;
        const visible = actif && Main.extensionManager.lookup(ILE)?.state !== ExtensionState.ACTIVE;
        this._bouton.container.visible = visible;
        this._contrepoids.visible = visible;
        if (!visible)
            return;

        this._texte.text = artiste ? `${titre} · ${artiste}` : titre;
        this._bouton.opacity = enLecture ? 255 : 150;

        const image = this._pochette.images?.petite;
        this._icone.style = image && enLecture ? `background-image: url("${image}");` : null;
        if (!enLecture)
            this._icone.icon_name = 'media-playback-pause-symbolic';
        else
            this._icone.icon_name = image ? null : 'audio-x-generic-symbolic';
    }
}
