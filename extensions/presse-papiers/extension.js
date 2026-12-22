import Clutter from 'gi://Clutter';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Ecoute} from './ecoute.js';
import {Historique} from './historique.js';
import {Panneau} from './panneau.js';

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._historique = new Historique();
        this._ecoute = new Ecoute(this._historique, this._reglages);

        this._bouton = new PanelMenu.Button(0.5, this.metadata.name, false);
        const icone = new St.Icon({
            icon_name: 'edit-paste-symbolic', style_class: 'system-status-icon', y_align: Clutter.ActorAlign.CENTER,
        });
        this._bouton.add_child(icone);
        this._panneau = new Panneau(this._historique, this._reglages, element => {
            this._bouton.menu.close();
            this._ecoute.ecrire(element).catch(e => logError(e, this.metadata.name));
        });
        this._bouton.menu.box.add_style_class_name('presse-menu');
        this._bouton.menu.box.add_child(this._panneau);
        // À gauche, après les icônes déjà là : la droite reste aux états du PC.
        Main.panel.addToStatusArea(this.uuid, this._bouton, -1, 'left');
        this._bouton.menu.connect('open-state-changed', (_m, ouvert) => {
            if (ouvert)
                this._panneau.ouvrir();
            else
                this._panneau.fermer();
        });

        const montrerPause = () => (icone.opacity = this._reglages.get_boolean('pause') ? 110 : 255);
        this._reglages.connectObject('changed::pause', montrerPause, this);
        montrerPause();
        Main.wm.addKeybinding('raccourci', this._reglages, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this._bouton.menu.toggle());
    }

    disable() {
        Main.wm.removeKeybinding('raccourci');
        this._reglages.disconnectObject(this);
        this._ecoute.destroy();
        this._bouton.destroy();
        this._historique.destroy();
        this._ecoute = this._bouton = this._panneau = this._historique = this._reglages = null;
    }
}
