// Décide quoi lire et quand, puis prévient l'affichage.
import GLib from 'gi://GLib';

import {oublierReseau, trouverComposants} from './composants.js';

const OUVERT = 1000;  // ms entre deux lectures, panneau ouvert
const FERME = 2000;   // panneau fermé
const RECHERCHE = 60; // secondes avant de chercher à nouveau les composants
// Lus même fermé, car presque gratuits : leur courbe est déjà remplie à l'ouverture.
const LEGERS = ['processeur', 'memoire', 'reseau'];

export class Moniteur {
    // prevenir() est appelé après chaque lecture.
    constructor(prevenir) {
        this.composants = [];
        this.dansLaBarre = new Set(); // identifiants des composants affichés dans la barre
        this._prevenir = prevenir;
        this._ouvert = false;
        this._recherche = 0;
        this._minuterie = 0;
        this._enCours = false;
        this._vientDOuvrir = false;
    }

    destroy() {
        this._fini = true;
        this._annuler();
        this.composants = [];
        oublierReseau();
    }

    set ouvert(ouvert) {
        this._ouvert = ouvert;
        if (ouvert) {
            this._recherche = 0;
            this._vientDOuvrir = true;
        }
        this.relancer();
    }

    // Lit tout de suite, puis à intervalle régulier.
    relancer() {
        this._annuler();
        if (this._enCours)
            this._encore = true;
        else
            this._tourner().catch(e => logError(e, 'Moniteur'));
    }

    _annuler() {
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = 0;
    }

    async _tourner() {
        this._enCours = true;
        this._encore = false;
        let premiere = false;
        try {
            const t = GLib.get_monotonic_time() / 1e6;
            if (!this._recherche || t - this._recherche > RECHERCHE) {
                this._recherche = t;
                await this._chercher();
            }
            const voulus = this.composants.filter(c =>
                this._ouvert || this.dansLaBarre.has(c.id) || LEGERS.includes(c.id));
            // Un débit se calcule entre deux lectures : la deuxième suit vite la première.
            premiere = this._vientDOuvrir || voulus.some(c => !c.etat);
            this._vientDOuvrir = false;
            const ouvert = this._ouvert;
            const resultats = await Promise.allSettled(voulus.map(c => c.actualiser(ouvert)));
            for (const r of resultats) {
                if (r.status === 'rejected' && !this._fini)
                    logError(r.reason, 'Moniteur');
            }
        } finally {
            this._enCours = false;
        }
        if (this._fini)
            return;
        this._prevenir();
        if (this._encore) {
            this.relancer();
            return;
        }
        // Rien à montrer : on ne réveille pas le processeur.
        if (!this._ouvert && !this.dansLaBarre.size)
            return;
        const delai = premiere ? 300 : this._ouvert ? OUVERT : FERME;
        this._minuterie = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, delai, () => {
            this._minuterie = 0;
            this.relancer();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Garde les composants déjà connus, avec leur courbe.
    async _chercher() {
        const anciens = new Map(this.composants.map(c => [c.id, c]));
        this.composants = (await trouverComposants()).map(neuf => {
            const ancien = anciens.get(neuf.id);
            if (!ancien)
                return neuf;
            ancien.config = neuf.config;
            ancien.nom = neuf.nom;
            return ancien;
        });
    }
}
