import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import Clutter from 'gi://Clutter';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {getInputSourceManager} from 'resource:///org/gnome/shell/ui/status/keyboard.js';

import {Barre} from './barre.js';
import {Fichiers} from './fichiers.js';

const MODES = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP;
const CLAVIER = 'switch-input-source';

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._fichiers = new Fichiers(`${this.path}/fichiers.py`, this._reglages);
        this._barre = null;
        Main.wm.addKeybinding('raccourci', this._reglages, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, MODES,
            () => this._basculer());
        this._partagerClavier();
    }

    disable() {
        this._barre?.destroy();
        Main.wm.removeKeybinding('raccourci');
        this._relierClavier(null);
        this._fichiers.destroy();
        this._barre = this._fichiers = this._reglages = null;
    }

    _basculer() {
        if (this._barre) {
            this._barre.fermer();
            return;
        }
        const barre = new Barre(this._fichiers, this._reglages);
        barre.connect('destroy', () => {
            if (this._barre === barre)
                this._barre = null;
        });
        this._barre = barre;
        barre.ouvrir();
    }

    // GNOME utilise aussi Super + Espace, pour changer de clavier. Quand deux actions ont le même raccourci,
    // rien ne garantit laquelle répond : celle de GNOME ouvre donc aussi la recherche dans ce cas.
    _partagerClavier() {
        const claviers = getInputSourceManager();
        this._relierClavier((affichage, fenetre, evenement, raccourci) => {
            const touche = evenement?.get_key_symbol();
            const commun = this._reglages.get_strv('raccourci').some(r =>
                this._raccourcisClavier.get_strv(CLAVIER).includes(r) &&
                Clutter[`KEY_${r.split('>').pop()}`] === touche);
            if (commun && Main.actionMode & MODES)
                this._basculer();
            else
                claviers._switchInputSource(affichage, fenetre, evenement, raccourci);
        });
    }

    // Sans action donnée, remet celle de GNOME.
    _relierClavier(action) {
        const claviers = getInputSourceManager();
        this._raccourcisClavier = new Gio.Settings({schema_id: 'org.gnome.desktop.wm.keybindings'});
        Main.wm.removeKeybinding(CLAVIER);
        claviers._keybindingAction = Main.wm.addKeybinding(CLAVIER, this._raccourcisClavier,
            Meta.KeyBindingFlags.NONE, Shell.ActionMode.ALL,
            action ?? claviers._switchInputSource.bind(claviers));
    }
}
