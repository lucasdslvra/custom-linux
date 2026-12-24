import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Choix, decrire, montrerDansFichiers, taille} from './fichiers.js';
import {Panneau} from './panneau.js';
import {Suivi} from './suivi.js';

const FERMEE = MessageTray.NotificationDestroyedReason.SOURCE_CLOSED;

export default class extends Extension {
    enable() {
        this._icone = nom => Gio.icon_new_for_string(`${this.path}/icons/${nom}-symbolic.svg`);

        this._bouton = new PanelMenu.Button(0.5, this.metadata.name, false);
        const barre = new St.BoxLayout({style_class: 'ad-barre'});
        this._part = new St.Label({y_align: Clutter.ActorAlign.CENTER, visible: false});
        barre.add_child(new St.Icon({gicon: this._icone('airdrop'), style_class: 'ad-icone-barre'}));
        barre.add_child(this._part);
        this._bouton.add_child(barre);

        this._suivi = new Suivi(this.path, this.getSettings(), () => this._afficher(), envoi => this._prevenir(envoi),
            reception => this._prevenirReception(reception));
        this._panneau = new Panneau(this._icone, this._suivi, appareil => this._choisir(appareil));
        this._bouton.menu.box.add_child(this._panneau);
        this._bouton.menu.box.add_style_class_name('ad-menu');
        this._bouton.menu.connect('open-state-changed', (_m, ouvert) => {
            if (ouvert) {
                // Ce qu'elles disent se voit dans le panneau.
                this._avis?.destroy(FERMEE);
                this._demande?.destroy(FERMEE);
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
        this._source?.destroy(FERMEE);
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
        const {envoi, occupe, reception} = this._suivi;
        const actif = [occupe && envoi, reception].find(t => t && ['envoi', 'reception'].includes(t.etat));
        this._part.visible = occupe || !!reception;
        this._part.text = actif ? `${Math.floor(actif.part * 100)} %` : '…';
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
        this._avis?.destroy(FERMEE);
        this._avis = this._notifier(titres[etat], message);
        this._avis.connect('destroy', () => (this._avis = null));
        // Le panneau retire cette notification en s'ouvrant : on la laisse finir son clic.
        if (etat === 'code') {
            this._avis.connect('activated', () => GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
                this._bouton?.menu.open();
                return GLib.SOURCE_REMOVE;
            }));
        }
    }

    _prevenirReception({etat, nom, noms, nombre, total, chemins, manquants, texte, message, chiffres}) {
        if (etat !== 'reception')
            this._demande?.destroy(FERMEE);
        if (etat === 'demande' && !this._bouton.menu.isOpen) {
            this._demande = this._notifier(`${nom} veut t’envoyer ${nombre > 1 ? `${nombre} fichiers` : 'un fichier'}`,
                `${chiffres ? `Code ${chiffres} · ` : ''}${taille(total)} · ${noms.join(', ')}`, MessageTray.Urgency.CRITICAL);
            this._demande.addAction('Refuser', () => this._suivi?.decider(false));
            this._demande.addAction('Accepter', () => this._suivi?.decider(true));
            this._demande.connect('destroy', (_n, raison) => {
                this._demande = null;
                if (raison === MessageTray.NotificationDestroyedReason.DISMISSED)
                    this._suivi?.decider(false);
            });
        } else if (etat === 'recu') {
            const recus = chemins.length > 1 ? `${chemins.length} fichiers reçus` : 'Fichier reçu';
            const reste = manquants ? `${manquants} non reçu${manquants > 1 ? 's' : ''}. ` : '';
            this._notifier(`${recus} de ${nom}`, `${reste}Clique pour ${chemins.length > 1 ? 'les' : 'le'} voir.`)
                .connect('activated', () => montrerDansFichiers(chemins));
        } else if (etat === 'texte') {
            this._notifier(`Message de ${nom}`, texte).addAction('Copier', () =>
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, texte));
        } else if (etat === 'echec' && message) {
            this._notifier(`Réception interrompue de ${nom}`, message);
        }
    }

    _notifier(titre, texte, urgence = MessageTray.Urgency.NORMAL) {
        if (!this._source) {
            this._source = new MessageTray.Source({title: this.metadata.name, icon: this._icone('airdrop')});
            this._source.connect('destroy', () => (this._source = null));
            Main.messageTray.add(this._source);
        }
        const notification = new MessageTray.Notification({
            source: this._source, title: titre, body: texte, gicon: this._icone('airdrop'), urgency: urgence,
        });
        this._source.addNotification(notification);
        return notification;
    }
}
