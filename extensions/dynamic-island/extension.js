import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Charge} from './charge.js';
import {Ile} from './ile.js';
import {Minuteurs} from './minuteurs.js';
import {Musique} from './musique.js';
import {Niveaux} from './niveaux.js';
import {Pochette} from './pochette.js';

// L'extension reste active sur l'écran verrouillé, sans rien y afficher : un minuteur doit
// sonner même quand la session est verrouillée.
export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._musique = new Musique();
        this._pochette = new Pochette(this._musique);
        this._minuteurs = new Minuteurs(this._reglages);
        this._charge = new Charge();
        this._ile = new Ile({
            reglages: this._reglages,
            musique: this._musique,
            pochette: this._pochette,
            minuteurs: this._minuteurs,
            charge: this._charge,
        });
        this._niveaux = new Niveaux(this._ile, this._reglages);
        Main.wm.addKeybinding('raccourci', this._reglages, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this._ile.basculer());
    }

    disable() {
        Main.wm.removeKeybinding('raccourci');
        for (const nom of ['_niveaux', '_ile', '_charge', '_minuteurs', '_pochette', '_musique']) {
            this[nom]?.destroy();
            this[nom] = null;
        }
        this._reglages = null;
    }
}
