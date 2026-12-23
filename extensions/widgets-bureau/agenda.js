// L'agenda : la date et les deux prochains rendez-vous d'aujourd'hui et de demain.
// L'extension Prochain rendez-vous lit déjà les calendriers : on reprend sa liste au lieu de tout relire.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {boite, texte} from './elements.js';

const RENDEZ_VOUS = 'rendez-vous@lucasdslvra.github.io';
const NOMBRE = 2;

export class Agenda {
    constructor(_extension, bureau) {
        this._carte = bureau.ajouter('agenda', 'Agenda', () =>
            Gio.AppInfo.get_default_for_type('text/calendar', false)
                ?.launch([], global.create_app_launch_context(0, -1)));
        // L'autre extension peut démarrer après celle-ci, ou s'arrêter.
        Main.extensionManager.connectObject('extension-state-changed', (_m, extension) => {
            if (extension.uuid === RENDEZ_VOUS)
                this._relier();
        }, this);
        this._relier();
    }

    destroy() {
        Main.extensionManager.disconnectObject(this);
        this._source?.disconnectObject(this);
        this._source = null;
        this._carte.destroy();
    }

    minute() {
        const maintenant = Date.now();
        const vue = {date: jourDe(maintenant).format('%F'), ...this._contenu(maintenant)};
        // Rien n'est redessiné tant que le contenu est le même.
        const cle = JSON.stringify(vue);
        if (cle === this._cle)
            return;
        this._cle = cle;
        this._carte.montrer(this._dessiner(vue, new Date(maintenant)));
    }

    _relier() {
        const source = Main.extensionManager.lookup(RENDEZ_VOUS)?.stateObj?.source ?? null;
        if (source !== this._source) {
            this._source?.disconnectObject(this);
            this._source = source;
            source?.connectObject('change', () => this.minute(), this);
        }
        this.minute();
    }

    _contenu(maintenant) {
        if (!this._source)
            return {message: 'Active l’extension Prochain rendez-vous'};
        if (!this._source.pret)
            return {message: ''};
        if (this._source.erreur)
            return {message: 'Calendriers illisibles'};
        const lignes = choisir(this._source.evenements, maintenant);
        return lignes.length ? {lignes} : {message: 'Rien de prévu'};
    }

    _dessiner({message, lignes = []}, date) {
        const jour = texte(date.toLocaleDateString('fr-FR', {weekday: 'long'}).toUpperCase(), 'wb-jour');
        const elements = [jour, texte(`${date.getDate()}`, 'wb-date')];
        if (message) {
            const etiquette = texte(message, 'wb-petit', 170);
            etiquette.clutter_text.line_wrap = true;
            elements.push(etiquette);
        }
        for (const {titre, quand, couleur} of lignes) {
            const detail = boite('', true, [texte(titre, 'wb-titre'), texte(quand, 'wb-petit', 170)]);
            detail.x_expand = true;
            const trait = new St.Widget({style_class: 'wb-trait', y_align: Clutter.ActorAlign.FILL});
            if (/^#[0-9a-f]{6}/i.test(couleur ?? ''))
                trait.style = `background-color: ${couleur.slice(0, 7)};`;
            elements.push(boite('wb-evenement', false, [trait, detail]));
        }
        return boite('wb-colonne', true, elements);
    }
}

// Aujourd'hui avant demain, et les heures précises avant les journées entières.
export function choisir(evenements, maintenant) {
    const demain = minuit(maintenant, 1);
    const surlendemain = minuit(maintenant, 2);
    return evenements
        .filter(e => e.fin > maintenant && e.debut < surlendemain)
        .map(e => ({...e, plusTard: e.debut >= demain}))
        .sort((a, b) => a.plusTard - b.plusTard || a.jour - b.jour || a.debut - b.debut)
        .slice(0, NOMBRE)
        .map(({titre, couleur, plusTard, jour, debut, fin}) => {
            let quand = jour ? 'Toute la journée' : `${heure(debut)} – ${heure(fin)}`;
            if (plusTard)
                quand = jour ? 'Demain' : `Demain, ${heure(debut)}`;
            else if (!jour && debut <= maintenant)
                quand = fin < demain ? `Jusqu’à ${heure(fin)}` : 'En cours';
            return {titre, couleur, quand};
        });
}

function minuit(date, jours) {
    const jour = new Date(date);
    return new Date(jour.getFullYear(), jour.getMonth(), jour.getDate() + jours).getTime();
}

function heure(date) {
    return jourDe(date).format('%H:%M');
}

function jourDe(date) {
    return GLib.DateTime.new_from_unix_local(Math.floor(date / 1000));
}
