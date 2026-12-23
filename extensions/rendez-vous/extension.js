import Gio from 'gi://Gio';
import GnomeDesktop from 'gi://GnomeDesktop';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Barre} from './barre.js';
import {Source} from './source.js';

export default class extends Extension {
    // Le widget Agenda de widgets-bureau reprend cette liste, pour ne pas lire les calendriers deux fois.
    get source() {
        return this._source;
    }

    enable() {
        this._reglages = this.getSettings();
        this._source = new Source(this.dir);
        this._barre = new Barre(this, this._source, this._reglages, lien => {
            try {
                Gio.AppInfo.launch_default_for_uri(lien, global.create_app_launch_context(0, -1));
            } catch (e) {
                Main.notifyError('Impossible d’ouvrir le lien de la réunion', e.message);
            }
        });
        // Change à chaque minute, et tout de suite au réveil du PC.
        this._horloge = new GnomeDesktop.WallClock();
        this._horloge.connectObject('notify::clock', () => this._barre.afficher(), this);
        this._source.connectObject('change', () => this._barre.afficher(), this);
        this._reglages.connectObject('changed', () => this._barre.afficher(), this);
        this._barre.afficher();
    }

    disable() {
        for (const objet of [this._horloge, this._source, this._reglages])
            objet.disconnectObject(this);
        this._barre.destroy();
        this._source.destroy();
        this._barre = this._source = this._horloge = this._reglages = null;
    }
}
