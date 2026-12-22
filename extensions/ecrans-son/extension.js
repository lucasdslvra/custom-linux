import Gio from 'gi://Gio';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {Ecrans} from './ecrans.js';
import {Panneau} from './panneau.js';
import {Son} from './son.js';

export default class extends Extension {
    enable() {
        const icone = nom => Gio.icon_new_for_string(`${this.path}/icons/${nom}-symbolic.svg`);
        this._bouton = new PanelMenu.Button(0.5, this.metadata.name, false);
        this._bouton.add_child(new St.Icon({gicon: icone('ecrans-son'), style_class: 'system-status-icon'}));
        const {menu} = this._bouton;

        this._ecrans = new Ecrans(this.getSettings(), () => {
            if (menu.isOpen)
                this._panneau.montrerEcrans();
        });
        this._son = new Son(() => {
            if (!menu.isOpen)
                return;
            this._panneau.montrerSon();
            this._panneau.montrerEcrans();
        });
        this._panneau = new Panneau(this._ecrans, this._son, {
            icone,
            disposer: (blocs, nom, cleSon) => this._disposer(blocs, nom, cleSon),
            enregistrer: nom => this._enregistrer(nom),
            supprimer: nom => this._supprimer(nom),
            choisirSon: id => this._son.choisir(id),
        });
        menu.box.add_child(this._panneau);
        menu.box.add_style_class_name('ecrans-menu');
        menu.connect('open-state-changed', (_m, ouvert) => {
            if (ouvert)
                this._panneau.ouvrir();
        });
        Main.panel.addToStatusArea(this.uuid, this._bouton);
    }

    disable() {
        this._ecrans.destroy();
        this._son.destroy();
        this._bouton.destroy();
        this._ecrans = this._son = this._bouton = this._panneau = null;
    }

    async _disposer(blocs, nom, cleSon) {
        this._bouton.menu.close();
        try {
            // Le son attend que la disposition soit gardée : une annulation ne le change pas.
            if (await this._ecrans.appliquer(blocs, nom) && cleSon)
                this._son?.choisirParCle(cleSon);
        } catch (e) {
            Main.notifyError(`Disposition « ${nom} » impossible`, e.message);
        }
    }

    _enregistrer(nom) {
        const {active} = this._son;
        const nouvelle = {
            nom, blocs: this._ecrans.etat.blocs, son: active && {cle: active.cle, nom: active.nom},
        };
        const liste = this._ecrans.dispositions;
        const place = liste.findIndex(d => d.nom === nom);
        // Le même nom remplace l'ancienne disposition.
        liste.splice(place < 0 ? liste.length : place, place < 0 ? 0 : 1, nouvelle);
        this._ecrans.dispositions = liste;
        this._panneau.montrerEcrans();
    }

    _supprimer(nom) {
        this._ecrans.dispositions = this._ecrans.dispositions.filter(d => d.nom !== nom);
        this._panneau.montrerEcrans();
    }
}
