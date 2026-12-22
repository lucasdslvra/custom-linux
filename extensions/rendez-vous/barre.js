// Dans la barre : l'heure et le nom du prochain rendez-vous, puis le bouton pour le rejoindre.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {bientot, choisir, debut, reste} from './horaires.js';
import {Panneau} from './panneau.js';

const CENTRE = Clutter.ActorAlign.CENTER;

export class Barre {
    // rejoindre(lien) : ouvre la réunion.
    constructor(extension, source, reglages, rejoindre) {
        this._source = source;
        this._reglages = reglages;
        this._rejoints = new Set();

        this._bouton = new PanelMenu.Button(0.5, extension.metadata.name, false);
        const boite = new St.BoxLayout({style_class: 'rdv-barre'});
        boite.add_child(new St.Icon({
            icon_name: 'x-office-calendar-symbolic', style_class: 'system-status-icon', y_align: CENTRE,
        }));
        this._heure = etiquette('rdv-barre-heure');
        this._titre = etiquette('rdv-barre-titre');
        this._reste = etiquette('rdv-barre-reste');
        this._reste.opacity = 190;
        for (const texte of [this._heure, this._titre, this._reste])
            boite.add_child(texte);
        this._bouton.add_child(boite);

        this._panneau = new Panneau(source, reglages, {
            rejoindre: evenement => {
                this._bouton.menu.close();
                this._rejoindre(evenement);
            },
            reglages: () => {
                this._bouton.menu.close();
                extension.openPreferences();
            },
            fermer: () => this._bouton.menu.close(),
        });
        this._bouton.menu.box.add_style_class_name('rdv-menu');
        this._bouton.menu.box.add_child(this._panneau);
        this._bouton.menu.connectObject('open-state-changed', (_m, ouvert) => {
            this._panneau.ouvert = ouvert;
            if (ouvert)
                source.actualiser();
            this.afficher();
        }, this);

        // À part, pour que le clic n'ouvre pas aussi le panneau.
        this._action = new PanelMenu.Button(0.5, 'Rejoindre la réunion', true);
        this._action.add_style_class_name('rdv-action');
        this._action.add_child(new St.Label({text: 'Rejoindre', style_class: 'rdv-pastille', y_align: CENTRE}));
        this._ouvrir = rejoindre;
        const clic = new Clutter.ClickGesture();
        clic.connect('recognize', () => this._rejoindre(this._evenement));
        this._action.add_action(clic);
        this._action.connect('key-press-event', (_a, touche) => {
            if (![Clutter.KEY_Return, Clutter.KEY_KP_Enter, Clutter.KEY_space].includes(touche.get_key_symbol()))
                return Clutter.EVENT_PROPAGATE;
            this._rejoindre(this._evenement);
            return Clutter.EVENT_STOP;
        });

        Main.panel.addToStatusArea(`${extension.uuid}-rejoindre`, this._action, 0);
        Main.panel.addToStatusArea(extension.uuid, this._bouton, 0);
    }

    destroy() {
        this._bouton.menu.disconnectObject(this);
        this._action.destroy();
        this._bouton.destroy();
    }

    afficher() {
        const maintenant = Date.now();
        const avance = this._reglages.get_int('avance');
        const evenement = choisir(this._source.evenements, maintenant, avance,
            this._reglages.get_boolean('seulement-visio'));
        this._evenement = evenement;

        const aVenir = evenement?.debut > maintenant;
        ecrire(this._heure, aVenir ? debut(evenement, maintenant) : '');
        ecrire(this._titre, evenement && this._reglages.get_boolean('titre') ? evenement.titre : '');
        ecrire(this._reste, evenement ? reste(evenement, maintenant) : '');
        this._action.container.visible = Boolean(evenement?.lien) && bientot(evenement, maintenant, avance) &&
            !this._rejoints.has(evenement.id);

        this._panneau.afficher(evenement, maintenant);
    }

    _rejoindre(evenement) {
        if (!evenement?.lien)
            return;
        // Une fois la réunion ouverte, le bouton laisse la place ; le panneau garde le sien.
        this._rejoints.add(evenement.id);
        this._ouvrir(evenement.lien);
        this.afficher();
    }
}

function etiquette(classe) {
    const label = new St.Label({style_class: classe, y_align: CENTRE});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return label;
}

function ecrire(label, texte) {
    label.text = texte.replace(/\s+/g, ' ');
    label.visible = texte !== '';
}
