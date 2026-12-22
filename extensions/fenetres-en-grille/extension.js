import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {BoutonsVerts} from './boutons-verts.js';
import {Palette} from './palette.js';
import {Placement} from './placement.js';
import {Survol} from './survol.js';

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._placement = new Placement(this._reglages);
        this._palette = new Palette(this._placement);
        this._boutonsVerts = new BoutonsVerts();
        this._survol = new Survol(this._boutonsVerts, this._palette, this._reglages);
        Main.wm.addKeybinding('raccourci', this._reglages, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.POPUP,
            () => this._basculer().catch(e => logError(e, this.metadata.name)));
    }

    disable() {
        Main.wm.removeKeybinding('raccourci');
        this._survol.destroy();
        this._boutonsVerts.destroy();
        this._palette.destroy();
        this._placement.destroy();
        this._survol = this._boutonsVerts = this._palette = this._placement = this._reglages = null;
    }

    async _basculer() {
        if (this._palette.ouverte) {
            this._palette.fermer();
            return;
        }
        const fenetre = global.display.focus_window;
        if (!fenetre || !this._placement.accepte(fenetre))
            return;
        await this._boutonsVerts.chercher(fenetre);
        // L'extension a pu s'arrêter ou la fenêtre changer pendant la recherche.
        if (this._palette && !this._palette.ouverte && global.display.focus_window === fenetre)
            this._palette.ouvrir(fenetre, this._boutonsVerts.position(fenetre), {clavier: true});
    }
}
