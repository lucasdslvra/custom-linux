import GnomeDesktop from 'gi://GnomeDesktop';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Agenda} from './agenda.js';
import {Batterie} from './batterie.js';
import {Bureau} from './bureau.js';
import {Meteo} from './meteo.js';

const WIDGETS = {meteo: Meteo, agenda: Agenda, batterie: Batterie};

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._bureau = new Bureau(this._reglages, () => this.openPreferences());
        this._widgets = new Map();
        for (const nom of Object.keys(WIDGETS))
            this._reglages.connectObject(`changed::${nom}`, () => this._choisir(nom), this);
        // Change à chaque minute, et tout de suite au réveil du PC. C'est la seule horloge des widgets.
        this._horloge = new GnomeDesktop.WallClock();
        this._horloge.connectObject('notify::clock', () => this._widgets.forEach(w => w.minute?.()), this);
        Object.keys(WIDGETS).forEach(nom => this._choisir(nom));
    }

    disable() {
        this._horloge.disconnectObject(this);
        this._reglages.disconnectObject(this);
        this._widgets.forEach(w => w.destroy());
        this._bureau.destroy();
        this._widgets = this._bureau = this._horloge = this._reglages = null;
    }

    // Un widget décoché n'existe plus : il ne lit et ne télécharge rien.
    _choisir(nom) {
        const voulu = this._reglages.get_boolean(nom);
        if (voulu && !this._widgets.has(nom)) {
            this._widgets.set(nom, new WIDGETS[nom](this, this._bureau));
        } else if (!voulu && this._widgets.has(nom)) {
            this._widgets.get(nom).destroy();
            this._widgets.delete(nom);
        }
    }
}
