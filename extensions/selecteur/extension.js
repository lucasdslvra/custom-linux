import Gio from 'gi://Gio';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Selecteur} from './selecteur.js';

// GNOME a deux raccourcis possibles pour Alt + Tab : changer d'application ou changer de fenêtre.
const APPLIS = ['switch-applications', 'switch-applications-backward'];
const FENETRES = ['switch-windows', 'switch-windows-backward'];

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._touches = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.keybindings'});
        this._touches.connectObject('changed::switch-windows', () => this._brancherTout(), this);
        this._brancherTout();
    }

    disable() {
        this._touches.disconnectObject(this);
        this._touches = null;
        this._rendre([...APPLIS, ...FENETRES]);
        this._selecteur?.destroy();
        this._reglages = null;
    }

    _brancherTout() {
        this._prendre(APPLIS);
        // « Changer de fenêtre » reste à GNOME, sauf si c'est lui qui a Alt + Tab.
        if (this._touches.get_strv('switch-windows').some(t => /^<(alt|mod1)>tab$/i.test(t)))
            this._prendre(FENETRES);
        else
            this._rendre(FENETRES);
    }

    _prendre(noms) {
        // Aussi dans la vue d'ensemble, où GNOME ignore Alt + Tab : une session s'ouvre dessus.
        this._brancher(noms, Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            (_affichage, _fenetre, _evenement, raccourci) => this._ouvrir(raccourci));
    }

    _rendre(noms) {
        this._brancher(noms, Shell.ActionMode.NORMAL, Main.wm._startSwitcher.bind(Main.wm));
    }

    _brancher(noms, modes, action) {
        noms.forEach(nom => Main.wm.setCustomKeybindingHandler(nom, modes, action));
    }

    _ouvrir(raccourci) {
        const selecteur = new Selecteur(this._reglages.get_int('taille'));
        this._selecteur = selecteur;
        selecteur.connect('destroy', () => {
            if (this._selecteur === selecteur)
                this._selecteur = null;
        });
        const nom = raccourci.get_name().replace('windows', 'applications');
        if (!selecteur.show(raccourci.is_reversed(), nom, raccourci.get_mask()))
            selecteur.destroy();
    }
}
