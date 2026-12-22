import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Ouverture} from './ouverture.js';
import {Panneau} from './panneau.js';
import {Stockage} from './stockage.js';

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._stockage = new Stockage();
        this._ouverture = null;

        this._bouton = new PanelMenu.Button(0.5, this.metadata.name, false);
        this._bouton.add_child(new St.Icon({
            gicon: Gio.icon_new_for_string(`${this.path}/icons/espaces-symbolic.svg`),
            style_class: 'system-status-icon',
        }));
        this._panneau = new Panneau(this._stockage, this._reglages, espace => {
            this._bouton.menu.close();
            this._ouvrir(espace);
        });
        this._bouton.menu.box.add_style_class_name('espaces-menu');
        this._bouton.menu.box.add_child(this._panneau);
        this._bouton.menu.connect('open-state-changed', (_m, ouvert) => {
            if (ouvert)
                this._panneau.ouvrir();
        });
        // À gauche, après les icônes déjà là : la droite reste aux états du PC.
        Main.panel.addToStatusArea(this.uuid, this._bouton, -1, 'left');
    }

    disable() {
        this._ouverture?.arreter();
        this._bouton.destroy();
        this._ouverture = this._bouton = this._panneau = this._stockage = this._reglages = null;
    }

    _ouvrir(espace) {
        this._ouverture?.arreter();
        this._ouverture = new Ouverture(espace, this._reglages.get_boolean('reduire-autres'), manquantes => {
            this._ouverture = null;
            if (manquantes.length)
                Main.notify(`« ${espace.nom} » n’est pas complet`, `Pas ouvert : ${manquantes.join(', ')}`);
        });
    }
}
