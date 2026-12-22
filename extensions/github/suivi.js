// Décide quand interroger GitHub, garde les réponses et repère les tests qui viennent d'échouer.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {toutAnnuler} from './commandes.js';
import {Erreur, lireDepots, lireNotifications, marquerLue, toutMarquerLu} from './github.js';

const REPOS = 120; // s entre deux lectures
const TESTS_EN_COURS = 60; // s, quand un test tourne. GitHub demande au moins 60 s pour les notifications.
const DEPART = 3; // s, pour laisser la session ou le réseau démarrer

// Échecs déjà signalés. Gardés ici car GNOME arrête l'extension pendant que l'écran est verrouillé.
let connus = null;
let compte = null;

export class Suivi {
    // surChangement() : à chaque nouvelle donnée. surEchec(e) : un test vient d'échouer. surErreur(titre, texte)
    constructor(surChangement, surEchec, surErreur) {
        this._surChangement = surChangement;
        this._surEchec = surEchec;
        this._surErreur = surErreur;
        this.login = null;
        this.prs = [];
        this.relire = [];
        this.branches = [];
        this.notifications = [];
        this.complet = true;
        this.erreur = null; // pour tout le panneau
        this.erreurNotifications = null;
        this.date = 0; // dernière lecture réussie, en ms
        this.charge = false;
        this._lues = new Map(); // id → date de la notification marquée comme lue ici
        this._minuterie = 0;
        this._reseau = Gio.NetworkMonitor.get_default();
        this._signal = this._reseau.connect('network-changed', (_r, disponible) => {
            // Aussi au réveil du PC : les minuteries ne comptent pas le temps de veille.
            if (disponible && (this.erreur || this._age() > REPOS))
                this._programmer(DEPART);
        });
        this._programmer(DEPART);
    }

    destroy() {
        this._fini = true;
        this._reseau.disconnect(this._signal);
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = 0;
        toutAnnuler();
    }

    // Tout ce qui échoue : tes PR, puis la branche principale de tes dépôts.
    get echecs() {
        return [...this.prs, ...this.branches].filter(x => x.tests.etat === 'echec');
    }

    // À l'ouverture du panneau : relit seulement si les infos datent un peu.
    ouvrir() {
        if (this.erreur || this._age() > TESTS_EN_COURS)
            this.actualiser();
    }

    async actualiser() {
        if (this.charge || this._fini)
            return;
        this.charge = true;
        this._surChangement();
        const [depots, notifications] = await Promise.allSettled([lireDepots(), lireNotifications()]);
        if (this._fini)
            return;
        this.charge = false;
        this.erreur = erreurDe(depots);
        this.erreurNotifications = erreurDe(notifications);
        if (!this.erreur) {
            Object.assign(this, depots.value);
            this.date = Date.now();
            this._signalerEchecs();
        }
        if (!this.erreurNotifications) {
            const {liste, complet} = notifications.value;
            // GitHub peut mettre un moment à retirer une notification déjà lue.
            this.notifications = liste.filter(n => this._lues.get(n.id) !== n.date);
            this.complet = complet;
        }
        const enCours = [...this.prs, ...this.branches].some(x => x.tests.etat === 'cours');
        this._programmer(enCours ? TESTS_EN_COURS : REPOS);
        this._surChangement();
    }

    async lire(notification) {
        await this._marquer([notification], () => marquerLue(notification.id));
    }

    async toutLire() {
        const date = this.notifications[0]?.date; // la plus récente affichée
        if (date)
            await this._marquer(this.notifications, () => toutMarquerLu(date));
    }

    async _marquer(liste, demander) {
        for (const n of liste)
            this._lues.set(n.id, n.date);
        this.notifications = this.notifications.filter(n => !liste.includes(n));
        this._surChangement();
        try {
            await demander();
        } catch (e) {
            if (this._fini)
                return;
            for (const n of liste)
                this._lues.delete(n.id);
            this.notifications = [...this.notifications, ...liste.filter(n => !this.notifications.some(m => m.id === n.id))]
                .sort((a, b) => b.date.localeCompare(a.date));
            this._surErreur('La notification reste non lue', e.message);
            this._surChangement();
        }
    }

    _signalerEchecs() {
        if (compte !== this.login)
            connus = null;
        compte = this.login;
        const cles = new Map(this.echecs.map(e => [`${e.cle} ${e.commit}`, e]));
        // Au premier passage, le panneau suffit : ces échecs ne viennent pas d'arriver.
        if (connus) {
            for (const [cle, echec] of cles) {
                if (!connus.has(cle))
                    this._surEchec(echec);
            }
        }
        connus = new Set(cles.keys());
    }

    _age() {
        return (Date.now() - this.date) / 1000;
    }

    _programmer(delai) {
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delai, () => {
            this._minuterie = 0;
            this.actualiser();
            return GLib.SOURCE_REMOVE;
        });
    }
}

function erreurDe({status, reason}) {
    if (status === 'fulfilled')
        return null;
    if (reason instanceof Erreur)
        return reason;
    console.error(`GitHub : ${reason?.message}\n${reason?.stack}`);
    return new Erreur('Réponse de GitHub illisible.');
}
