import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {SystemIndicator} from 'resource:///org/gnome/shell/ui/quickSettings.js';

import {Limite} from './limite.js';
import {Tuile} from './tuile.js';

const OUVERT = 2; // secondes entre deux lectures quand le menu est ouvert
const FERME = 30;

export default class extends Extension {
    enable() {
        this._limite = new Limite(this.getSettings(), () => this._tuile?.montrer(),
            (titre, texte) => Main.notify(titre, texte));
        this._tuile = new Tuile(this._limite);
        this._tuile.menu.connect('open-state-changed', () => this._lire());

        // Pas d'icône dans la barre : GNOME y montre déjà la batterie.
        this._indicateur = new SystemIndicator();
        this._indicateur.quickSettingsItems.push(this._tuile);
        Main.panel.statusArea.quickSettings.addExternalIndicator(this._indicateur);

        Main.panel.statusArea.quickSettings.menu.connectObject('open-state-changed', (_m, ouvert) => {
            if (ouvert)
                this._lire();
        }, this);
        this._lire();
    }

    disable() {
        GLib.source_remove(this._minuteur);
        this._minuteur = 0;
        Main.panel.statusArea.quickSettings.menu.disconnectObject(this);
        this._limite.destroy();
        this._limite = null;
        // GNOME range le menu à part : il resterait affiché si on ne le retirait pas aussi.
        this._tuile.menu.destroy();
        this._tuile.destroy();
        this._indicateur.destroy();
        this._tuile = this._indicateur = null;
    }

    // Lit maintenant, puis à intervalles réguliers.
    _lire() {
        if (!this._limite)
            return;
        if (this._minuteur)
            GLib.source_remove(this._minuteur);
        this._minuteur = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, this._tuile.menu.isOpen ? OUVERT : FERME, () => {
            this._limite.actualiser();
            return GLib.SOURCE_CONTINUE;
        });
        this._limite.actualiser();
    }
}
