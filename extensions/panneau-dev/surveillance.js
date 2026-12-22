// Décide quoi lire et quand, garde l'état des arrêts en cours, puis prévient l'affichage.
import GLib from 'gi://GLib';

import {toutAnnuler} from './commandes.js';
import {commander, lireConteneurs, trouverMoteurs} from './conteneurs.js';
import {arreterProgramme, empreinte, lirePorts} from './ports.js';

const OUVERT = 2000;       // ms entre deux lectures, panneau ouvert
const FERME = 5000;        // panneau fermé : seulement l'empreinte des ports
const APRES_ACTION = 400;  // pour voir vite un programme se fermer
const PATIENCE = 3;        // secondes avant de proposer de forcer l'arrêt
const CONTENEURS = 4;      // secondes entre deux lectures des conteneurs

const maintenant = () => GLib.get_monotonic_time() / 1e6;

const RANG = {running: 0, restarting: 0, paused: 1};

export class Surveillance {
    // prevenir() est appelé après chaque lecture, signaler(titre, texte) quand une action échoue.
    constructor(prevenir, signaler) {
        this._prevenir = prevenir;
        this.signaler = signaler;
        this.serveurs = [];
        this.autres = [];
        this.conteneurs = [];
        this.messages = [];
        this.moteurs = null;
        this.erreur = null;
        this._programmes = [];
        this._arrets = new Map();  // id du programme : heure de la demande
        this._actions = new Map(); // clé du conteneur : « stop » ou « start »
        this._terminees = [];      // actions finies, dont on attend le nouvel état
        this._rangs = new Map();   // clé du conteneur : son rang à l'ouverture du panneau
        this._ouvert = false;
        this._minuterie = 0;
        this._empreinte = null;
        this._lusA = 0;
        this.relancer();
    }

    destroy() {
        this._fini = true;
        this._annuler();
        toutAnnuler();
    }

    set ouvert(ouvert) {
        this._ouvert = ouvert;
        if (ouvert) {
            this.moteurs = null;
            this._rangs.clear();
            this._lusA = 0;
        }
        this.relancer();
    }

    // null, « encours » ou « bloque » quand le programme ne se ferme pas.
    arretDe(programme) {
        const demande = this._arrets.get(programme.id);
        if (demande === undefined)
            return null;
        return maintenant() - demande > PATIENCE ? 'bloque' : 'encours';
    }

    actionDe(conteneur) {
        return this._actions.get(conteneur.cle) ?? null;
    }

    async arreter(programme) {
        const force = this.arretDe(programme) === 'bloque';
        this._arrets.set(programme.id, maintenant());
        this._prevenir();
        const {ok, erreur} = await arreterProgramme(programme, force);
        if (this._fini)
            return;
        if (!ok) {
            this._arrets.delete(programme.id);
            this.signaler(`Impossible d’arrêter ${programme.titre}`, erreur);
        }
        this.relancer();
    }

    async agir(conteneur, action) {
        if (this._actions.has(conteneur.cle))
            return;
        this._actions.set(conteneur.cle, action);
        this._prevenir();
        const {ok, erreur} = await commander(conteneur, action);
        if (this._fini)
            return;
        if (!ok) {
            const verbe = action === 'stop' ? 'd’arrêter' : 'de démarrer';
            this.signaler(`Impossible ${verbe} ${conteneur.nom}`, erreur.split('\n').at(-1));
        }
        // Le bouton reste occupé jusqu'à la nouvelle lecture, sinon il afficherait l'ancien état.
        this._terminees = [...this._terminees, conteneur.cle];
        this._lusA = 0;
        this.relancer();
    }

    relancer() {
        this._annuler();
        if (this._enCours)
            this._encore = true;
        else
            this._tourner().catch(e => logError(e, 'Panneau dev'));
    }

    _annuler() {
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = 0;
    }

    async _tourner() {
        this._enCours = true;
        this._encore = false;
        try {
            const trace = await empreinte();
            const lectures = [];
            if (this._ouvert || this._arrets.size || trace !== this._empreinte)
                lectures.push(this._lirePorts());
            if (this._ouvert && maintenant() - this._lusA >= CONTENEURS)
                lectures.push(this._lireConteneurs());
            await Promise.all(lectures);
            this._empreinte = trace;
        } finally {
            this._enCours = false;
        }
        if (this._fini)
            return;
        this._trier();
        this._prevenir();
        if (this._encore) {
            this.relancer();
            return;
        }
        const presse = [...this._arrets.values()].some(t => maintenant() - t < PATIENCE + 1);
        this._minuterie = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE,
            presse ? APRES_ACTION : this._ouvert ? OUVERT : FERME, () => {
                this._minuterie = 0;
                this.relancer();
                return GLib.SOURCE_REMOVE;
            });
    }

    async _lirePorts() {
        const {programmes, erreur} = await lirePorts();
        this.erreur = erreur;
        this._programmes = programmes;
        const presents = new Set(programmes.map(p => p.id));
        for (const id of this._arrets.keys()) {
            if (!presents.has(id))
                this._arrets.delete(id);
        }
    }

    async _lireConteneurs() {
        const terminees = this._terminees;
        this._terminees = [];
        const moteurs = this.moteurs ?? await trouverMoteurs();
        const lus = await Promise.all(moteurs.map(lireConteneurs));
        this.moteurs = moteurs;
        this.messages = lus.map(l => l.message).filter(m => m);
        const conteneurs = lus.flatMap(l => l.conteneurs);
        // Les conteneurs actifs d'abord, mais l'ordre ne bouge plus tant que le panneau est ouvert :
        // sinon un autre conteneur glisserait sous la souris après un arrêt.
        for (const c of conteneurs) {
            if (!this._rangs.has(c.cle))
                this._rangs.set(c.cle, RANG[c.etat] ?? 2);
        }
        this.conteneurs = conteneurs.sort((a, b) =>
            this._rangs.get(a.cle) - this._rangs.get(b.cle) ||
            a.projet.localeCompare(b.projet) || a.nom.localeCompare(b.nom));
        for (const cle of terminees)
            this._actions.delete(cle);
        this._lusA = maintenant();
    }

    // Le port d'un conteneur est déjà sur la ligne du conteneur : on ne le montre pas deux fois.
    _trier() {
        const pris = new Set(this.conteneurs.flatMap(c => c.ports.map(p => p.port)));
        const visibles = this._programmes
            .map(p => p.relais ? {...p, ports: p.ports.filter(x => !pris.has(x.port))} : p)
            .filter(p => p.ports.length);
        this.serveurs = visibles.filter(p => p.dev);
        this.autres = visibles.filter(p => !p.dev);
    }
}
