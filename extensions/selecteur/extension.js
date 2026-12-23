import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Selecteur} from './selecteur.js';

const RACCOURCIS = ['switch-applications', 'switch-applications-backward'];

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._brancher((_affichage, _fenetre, _evenement, raccourci) => this._ouvrir(raccourci));
    }

    disable() {
        this._brancher(Main.wm._startSwitcher.bind(Main.wm));
        this._selecteur?.destroy();
        this._reglages = null;
    }

    _brancher(action) {
        RACCOURCIS.forEach(nom =>
            Main.wm.setCustomKeybindingHandler(nom, Shell.ActionMode.NORMAL, action));
    }

    _ouvrir(raccourci) {
        const selecteur = new Selecteur(this._reglages.get_int('taille'));
        this._selecteur = selecteur;
        selecteur.connect('destroy', () => {
            if (this._selecteur === selecteur)
                this._selecteur = null;
        });
        if (!selecteur.show(raccourci.is_reversed(), raccourci.get_name(), raccourci.get_mask()))
            selecteur.destroy();
    }
}
