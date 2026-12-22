import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Lanceur} from './lanceur.js';
import {Liste} from './liste.js';
import {Panneau} from './panneau.js';

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._lanceur = new Lanceur(this._reglages);
        this._liste = new Liste(`${this.path}/projets.py`, this._reglages, () => this._panneau.montrer());

        this._bouton = new PanelMenu.Button(0.5, this.metadata.name, false);
        this._bouton.add_child(new St.Icon({
            gicon: Gio.icon_new_for_string(`${this.path}/icons/projets-symbolic.svg`),
            style_class: 'system-status-icon', y_align: Clutter.ActorAlign.CENTER,
        }));
        // Le menu se ferme d'abord : tant qu'il est ouvert, il garde le clavier.
        const puis = action => projet => {
            this._bouton.menu.close();
            Main.overview.hide();
            action(projet);
        };
        this._panneau = new Panneau(this._liste, {
            ouvrir: puis(projet => {
                this._lanceur.ouvrir(projet, this._liste.editeurDe(projet), this._liste.applis);
                this._liste.noterOuverture(projet);
            }),
            terminal: puis(projet => this._lanceur.terminal(projet, this._liste.applis)),
            fichiers: puis(projet => this._lanceur.fichiers(projet)),
            reglages: puis(() => this.openPreferences()),
        });
        this._bouton.menu.box.add_style_class_name('projets-menu');
        this._bouton.menu.box.add_child(this._panneau);
        // À gauche, après les icônes déjà là : la droite reste aux états du PC.
        Main.panel.addToStatusArea(this.uuid, this._bouton, -1, 'left');
        // Après l'ajout à la barre, qui donne le clavier au menu : sinon la recherche ne l'a pas.
        this._bouton.menu.connect('open-state-changed', (_m, ouvert) => {
            if (!ouvert) {
                this._panneau?.fermer();
                return;
            }
            this._panneau.ouvrir();
            this._liste.lire();
        });
        Main.wm.addKeybinding('raccourci', this._reglages, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
            () => this._bouton.menu.toggle());
    }

    disable() {
        Main.wm.removeKeybinding('raccourci');
        this._liste.destroy();
        this._lanceur.destroy();
        this._panneau = null;
        this._bouton.destroy();
        this._bouton = this._liste = this._lanceur = this._reglages = null;
    }
}
