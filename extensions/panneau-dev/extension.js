import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Panneau} from './panneau.js';
import {Surveillance} from './surveillance.js';

export default class extends Extension {
    enable() {
        const icone = nom => Gio.icon_new_for_string(`${this.path}/icons/${nom}-symbolic.svg`);

        this._bouton = new PanelMenu.Button(0.5, this.metadata.name, false);
        const barre = new St.BoxLayout({style_class: 'dev-barre'});
        this._nombre = new St.Label({y_align: Clutter.ActorAlign.CENTER, visible: false});
        barre.add_child(new St.Icon({gicon: icone('dev'), style_class: 'dev-icone-barre'}));
        barre.add_child(this._nombre);
        this._bouton.add_child(barre);

        this._surveillance = new Surveillance(() => this._afficher(),
            (titre, texte) => Main.notifyError(titre, texte));
        this._panneau = new Panneau(icone, this._surveillance, () => this._bouton.menu.close());
        this._bouton.menu.box.add_child(this._panneau);
        this._bouton.menu.box.add_style_class_name('dev-menu');
        this._bouton.menu.connect('open-state-changed', (_m, ouvert) => {
            if (!this._surveillance)
                return;
            this._surveillance.ouvert = ouvert;
            if (ouvert)
                this._panneau.ouvrir();
        });
        // À gauche, après les icônes déjà là : la droite reste aux états du PC.
        Main.panel.addToStatusArea(this.uuid, this._bouton, -1, 'left');
    }

    disable() {
        this._surveillance.destroy();
        this._surveillance = null;
        this._bouton.destroy();
        this._bouton = this._nombre = this._panneau = null;
    }

    _afficher() {
        const {length} = this._surveillance.serveurs;
        this._nombre.text = `${length}`;
        this._nombre.visible = length > 0;
        if (this._bouton.menu.isOpen)
            this._panneau.montrer();
    }
}
