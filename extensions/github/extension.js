import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {nombreDe, nomsDesEchecs, pageDesEchecs, Panneau} from './panneau.js';
import {Suivi} from './suivi.js';

export default class extends Extension {
    enable() {
        this._icone = nom => Gio.icon_new_for_string(`${this.path}/icons/${nom}-symbolic.svg`);

        this._bouton = new PanelMenu.Button(0.5, this.metadata.name, false);
        const barre = new St.BoxLayout({style_class: 'gh-barre'});
        this._point = new St.Widget({style_class: 'gh-point', y_align: Clutter.ActorAlign.CENTER, visible: false});
        this._nombre = new St.Label({y_align: Clutter.ActorAlign.CENTER, visible: false});
        barre.add_child(new St.Icon({gicon: this._icone('github'), style_class: 'gh-icone-barre'}));
        barre.add_child(this._point);
        barre.add_child(this._nombre);
        this._bouton.add_child(barre);

        this._suivi = new Suivi(() => this._afficher(), echec => this._prevenir(echec),
            (titre, texte) => Main.notifyError(titre, texte));
        this._panneau = new Panneau(this._icone, this._suivi, url => {
            this._bouton.menu.close();
            this._ouvrir(url);
        });
        this._bouton.menu.box.add_child(this._panneau);
        this._bouton.menu.box.add_style_class_name('gh-menu');
        this._bouton.menu.connect('open-state-changed', (_m, ouvert) => {
            if (!ouvert || !this._suivi)
                return;
            this._panneau.ouvrir();
            this._suivi.ouvrir();
        });
        // À gauche, après les icônes déjà là : la droite reste aux états du PC.
        Main.panel.addToStatusArea(this.uuid, this._bouton, -1, 'left');
    }

    disable() {
        this._suivi.destroy();
        this._suivi = null;
        this._source?.destroy();
        this._source = null;
        this._bouton.destroy();
        this._bouton = this._point = this._nombre = this._panneau = this._icone = null;
    }

    _afficher() {
        const {notifications, echecs} = this._suivi;
        this._nombre.text = nombreDe(this._suivi);
        this._nombre.visible = notifications.length > 0;
        this._point.visible = echecs.length > 0;
        this._bouton.accessible_name = [
            this.metadata.name,
            notifications.length ? `${this._nombre.text} non lues` : null,
            echecs.length ? 'tests en échec' : null,
        ].filter(m => m).join(', ');
        if (this._bouton.menu.isOpen)
            this._panneau.montrer();
    }

    _prevenir(echec) {
        if (!this._source) {
            this._source = new MessageTray.Source({title: this.metadata.name, icon: this._icone('github')});
            this._source.connect('destroy', () => (this._source = null));
            Main.messageTray.add(this._source);
        }
        const notification = new MessageTray.Notification({
            source: this._source,
            title: `Tests en échec : ${echec.depot}`,
            body: `${nomsDesEchecs(echec)} · ${echec.lieu}`,
            gicon: this._icone('echec'),
        });
        notification.connect('activated', () => this._ouvrir(pageDesEchecs(echec)));
        this._source.addNotification(notification);
    }

    _ouvrir(url) {
        try {
            // Les adresses viennent d'Internet : rien d'autre qu'une page web ne doit s'ouvrir.
            if (!/^https?:\/\//.test(url))
                throw new Error('Ce n’est pas une page web.');
            Gio.AppInfo.launch_default_for_uri(url, global.create_app_launch_context(0, -1));
        } catch (e) {
            Main.notifyError(`Impossible d’ouvrir ${url}`, e.message);
        }
    }
}
