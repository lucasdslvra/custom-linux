import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Choix, decrire} from './fichiers.js';
import {Panneau} from './panneau.js';
import {Suivi} from './suivi.js';

export default class extends Extension {
    enable() {
        this._icone = nom => Gio.icon_new_for_string(`${this.path}/icons/${nom}-symbolic.svg`);

        this._bouton = new PanelMenu.Button(0.5, this.metadata.name, false);
        const barre = new St.BoxLayout({style_class: 'ad-barre'});
        this._part = new St.Label({y_align: Clutter.ActorAlign.CENTER, visible: false});
        barre.add_child(new St.Icon({gicon: this._icone('airdrop'), style_class: 'ad-icone-barre'}));
        barre.add_child(this._part);
        this._bouton.add_child(barre);

        this._suivi = new Suivi(this.path, () => this._afficher(), envoi => this._prevenir(envoi));
        this._panneau = new Panneau(this._icone, this._suivi, appareil => this._choisir(appareil));
        this._bouton.menu.box.add_child(this._panneau);
        this._bouton.menu.box.add_style_class_name('ad-menu');
        this._bouton.menu.connect('open-state-changed', (_m, ouvert) => {
            if (ouvert) {
                this._source?.destroy();
                this._panneau.ouvrir();
                this._suivi.ouvrir();
            } else {
                this._panneau?.fermer();
                this._suivi?.fermer();
            }
        });
        // À gauche, après les icônes déjà là : la droite reste aux états du PC.
        Main.panel.addToStatusArea(this.uuid, this._bouton, -1, 'left');
    }

    disable() {
        this._choix?.fermer();
        this._suivi.destroy();
        this._suivi = null;
        this._source?.destroy();
        const bouton = this._bouton;
        this._bouton = this._part = this._panneau = this._choix = this._source = null;
        bouton.destroy();
        this._icone = null;
    }

    // Avec un appareil, les fichiers choisis partent aussitôt.
    _choisir(appareil) {
        this._bouton.menu.close();
        Main.overview.hide();
        this._choix?.fermer();
        const titre = appareil ? `Envoyer à ${appareil.nom}` : 'Choisir des fichiers à envoyer';
        this._choix = new Choix(titre, async uris => {
            this._choix = null;
            const {fichiers} = await decrire(uris);
            if (!this._suivi || !fichiers.length)
                return;
            this._suivi.choisir(fichiers);
            this._bouton.menu.open();
            if (appareil)
                this._panneau.envoyerDesQuePossible(appareil);
        });
    }

    _afficher() {
        const {envoi, occupe} = this._suivi;
        this._part.visible = occupe;
        if (occupe)
            this._part.text = envoi.etat === 'envoi' ? `${Math.floor(envoi.part * 100)} %` : '…';
        if (this._bouton.menu.isOpen)
            this._panneau.montrer();
    }

    // Panneau ouvert, le résultat s'y voit déjà.
    _prevenir({etat, appareil, nombre, message}) {
        if (this._bouton.menu.isOpen)
            return;
        const titres = {
            fini: `${nombre > 1 ? `${nombre} fichiers envoyés` : 'Fichier envoyé'} à ${appareil.nom}`,
            code: `${appareil.nom} demande un code`,
            echec: `Envoi impossible à ${appareil.nom}`,
        };
        if (!this._source) {
            this._source = new MessageTray.Source({title: this.metadata.name, icon: this._icone('airdrop')});
            this._source.connect('destroy', () => (this._source = null));
            Main.messageTray.add(this._source);
        }
        const notification = new MessageTray.Notification({
            source: this._source, title: titres[etat], body: message, gicon: this._icone('airdrop'),
        });
        // Le panneau retire les notifications en s'ouvrant : on laisse celle-ci finir son clic.
        if (etat === 'code') {
            notification.connect('activated', () => GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                this._bouton?.menu.open();
                return GLib.SOURCE_REMOVE;
            }));
        }
        this._source.addNotification(notification);
    }
}
