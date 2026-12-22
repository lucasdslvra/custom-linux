import St from 'gi://St';
import Clutter from 'gi://Clutter';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

export default class extends Extension {
    // Appelé quand l'extension est activée.
    enable() {
        this._button = new PanelMenu.Button(0.0, this.metadata.name, false);
        this._button.add_child(new St.Label({
            text: this.metadata.name,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        this._button.menu.addAction('Bonjour !', () => Main.notify(this.metadata.name, 'Ça marche.'));
        Main.panel.addToStatusArea(this.uuid, this._button);
    }

    // Appelé quand elle est désactivée : tout ce que enable() a créé doit disparaître ici.
    disable() {
        this._button?.destroy();
        this._button = null;
    }
}
