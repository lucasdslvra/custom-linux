// La liste des projets : lit projets.py, puis ajoute les épingles et les ouvertures faites d'ici.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Applis} from './applis.js';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

const GARDEES = 100; // dates d'ouverture conservées

export class Liste {
    constructor(script, reglages, changement) {
        this._script = script;
        this._reglages = reglages;
        this._changement = changement;
        this._annuler = new Gio.Cancellable();
        this._bruts = [];
        this.projets = [];
        this.applis = new Applis();
        this.prete = false;
        reglages.connectObject('changed', () => this._composer(), this);
    }

    destroy() {
        this._annuler.cancel();
        this._reglages.disconnectObject(this);
    }

    async lire() {
        if (this._enCours)
            return;
        this._enCours = true;
        try {
            const processus = Gio.Subprocess.new(['python3', this._script],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
            const [sortie, erreurs] = await processus.communicate_utf8_async(null, this._annuler);
            if (erreurs.trim())
                console.warn(`Projets récents : ${erreurs.trim()}`);
            this._bruts = JSON.parse(sortie);
        } catch (e) {
            if (this._annuler.is_cancelled())
                return;
            logError(e, 'Projets récents');
        } finally {
            this._enCours = false;
        }
        this.applis = new Applis();
        this.prete = true;
        this._composer();
    }

    editeurDe(projet) {
        const recents = this.projets.map(p => p.editeur).filter(Boolean);
        return this.applis.choisirEditeur(this._reglages.get_string('editeur'), [projet.editeur, ...new Set(recents)]);
    }

    epingler(projet) {
        const autres = this._reglages.get_strv('epingles').filter(c => c !== projet.chemin);
        this._reglages.set_strv('epingles', projet.epingle ? autres : [...autres, projet.chemin]);
    }

    noterOuverture(projet) {
        const dates = Object.entries(this._reglages.get_value('ouvertures').deepUnpack())
            .map(([chemin, date]) => [chemin, Number(date)])
            .filter(([chemin]) => chemin !== projet.chemin);
        dates.push([projet.chemin, Math.floor(Date.now() / 1000)]);
        dates.sort((a, b) => b[1] - a[1]);
        this._reglages.set_value('ouvertures',
            new GLib.Variant('a{sx}', Object.fromEntries(dates.slice(0, GARDEES))));
    }

    _composer() {
        const epingles = this._reglages.get_strv('epingles');
        const ouvertures = this._reglages.get_value('ouvertures').deepUnpack();
        this.projets = this._bruts.map(p => ({
            ...p,
            dossier: p.chemin.endsWith('.code-workspace') ? GLib.path_get_dirname(p.chemin) : p.chemin,
            date: Math.max(p.date, Number(ouvertures[p.chemin] ?? 0)),
            epingle: epingles.includes(p.chemin),
        })).sort((a, b) => b.date - a.date);
        this._changement();
    }
}
