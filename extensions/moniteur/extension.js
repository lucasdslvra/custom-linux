import Gio from 'gi://Gio';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Barre} from './barre.js';
import {Moniteur} from './moniteur.js';
import {Panneau} from './panneau.js';

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        const icone = nom => Gio.icon_new_for_string(`${this.path}/icons/${nom}-symbolic.svg`);

        this._bouton = new PanelMenu.Button(0.5, this.metadata.name, false);
        this._barre = new Barre(icone);
        this._bouton.add_child(this._barre);
        this._panneau = new Panneau(icone, this._reglages);
        this._bouton.menu.box.add_child(this._panneau);
        this._bouton.menu.box.add_style_class_name('moniteur-menu');

        this._moniteur = new Moniteur(() => this._afficher());
        this._bouton.menu.connect('open-state-changed', (_m, ouvert) => {
            if (this._moniteur)
                this._moniteur.ouvert = ouvert;
        });
        this._reglages.connectObject('changed::barre', () => this._choisir(), this);
        this._choisir();
        Main.panel.addToStatusArea(this.uuid, this._bouton);
    }

    disable() {
        this._reglages.disconnectObject(this);
        this._moniteur.destroy();
        this._moniteur = null;
        this._bouton.destroy();
        this._bouton = this._barre = this._panneau = this._reglages = null;
    }

    _choisir() {
        const choix = this._reglages.get_strv('barre');
        this._moniteur.dansLaBarre = new Set(choix.map(c => c.slice(0, c.lastIndexOf('/'))));
        this._afficher();
        this._moniteur.relancer();
    }

    _afficher() {
        const {composants} = this._moniteur;
        this._barre.montrer(composants, this._reglages.get_strv('barre'));
        if (this._bouton.menu.isOpen)
            this._panneau.montrer(composants);
    }
}
