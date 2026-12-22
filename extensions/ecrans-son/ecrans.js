// Lit et change la disposition des écrans par le service de GNOME, celui de l'appli Paramètres.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

import {Confirmation} from './confirmation.js';
import {adapter, identiques, resteVisible, retenir, signature} from './dispositions.js';

const NOM = 'org.gnome.Mutter.DisplayConfig';
const VERIFIER = 0, GARDER = 2;
const MAX_ESSAYEES = 60;

function appeler(methode, parametres, reponse) {
    return new Promise((oui, non) => {
        Gio.DBus.session.call(NOM, '/org/gnome/Mutter/DisplayConfig', NOM, methode, parametres,
            reponse && new GLib.VariantType(reponse), Gio.DBusCallFlags.NONE, -1, null, (bus, resultat) => {
                try {
                    oui(bus.call_finish(resultat));
                } catch (e) {
                    Gio.DBusError.strip_remote_error(e);
                    non(e);
                }
            });
    });
}

function lireJson(reglages, cle, defaut) {
    try {
        return JSON.parse(reglages.get_string(cle));
    } catch {
        return defaut;
    }
}

export class Ecrans {
    constructor(reglages, surChangement) {
        this._reglages = reglages;
        this._surChangement = surChangement;
        this.etat = null;
        this.memoire = lireJson(reglages, 'memoire', {});
        this.occupe = false;
        this._moniteurs = global.backend.get_monitor_manager();
        this._moniteurs.connectObject('monitors-changed', () => this.actualiser(), this);
        this.actualiser();
    }

    destroy() {
        this._detruit = true;
        this._moniteurs.disconnectObject(this);
        // Une disposition pas encore validée est annulée.
        this._confirmation?.repondre(false);
    }

    get dispositions() {
        return lireJson(this._reglages, 'dispositions', []);
    }

    set dispositions(liste) {
        this._reglages.set_string('dispositions', JSON.stringify(liste));
    }

    async actualiser() {
        try {
            const etat = await this._lire();
            if (this._detruit)
                return;
            this.etat = etat;
            if (!this.occupe)
                this._retenir(etat);
        } catch (e) {
            console.error(`Écrans et son : lecture des écrans impossible : ${e.message}`);
        }
        if (!this._detruit)
            this._surChangement();
    }

    // Demande à GNOME si la disposition est possible, sans l'appliquer.
    async possible(blocs) {
        try {
            await this._envoyer(this.etat, blocs, VERIFIER);
            return true;
        } catch {
            return false;
        }
    }

    // Renvoie true si la disposition est gardée, false si elle est annulée.
    async appliquer(voulus, nom) {
        if (this.occupe)
            return false;
        this.occupe = true;
        let gardee = false;
        try {
            const etat = await this._lire();
            const blocs = adapter(voulus, etat);
            if (!blocs)
                throw new Error('Un écran de cette disposition n’est plus branché.');
            if (identiques(blocs, etat.blocs))
                return gardee = true;
            const sure = resteVisible(blocs, etat) &&
                this._reglages.get_strv('essayees').includes(signature(blocs));
            return gardee = await this._changer(etat, blocs, sure ? null : nom);
        } finally {
            this.occupe = false;
            // Annulée, elle est encore à l'écran un instant : ne pas la retenir. Le retour préviendra tout seul.
            if (gardee && !this._detruit)
                this.actualiser();
        }
    }

    // GNOME revient tout seul à l'ancienne disposition si personne ne la valide à temps,
    // même quand cette extension plante. On remplace seulement sa fenêtre de question.
    async _changer(etat, blocs, nom) {
        const wm = global.window_manager;
        const fenetreDeGnome = GObject.signal_handler_find(wm, {signalId: 'confirm-display-change'});
        let reponse = null;
        if (fenetreDeGnome)
            GObject.signal_handler_block(wm, fenetreDeGnome);
        const question = wm.connect('confirm-display-change', () => {
            if (this._detruit || !nom) {
                wm.complete_display_change(!this._detruit);
                reponse = Promise.resolve(!this._detruit);
                return;
            }
            this._confirmation = new Confirmation(nom, 
                this._moniteurs.get_display_configuration_timeout());
            reponse = this._confirmation.demander().then(garder => {
                wm.complete_display_change(garder);
                this._confirmation = null;
                return garder;
            });
        });
        try {
            await this._envoyer(etat, blocs, GARDER);
        } finally {
            wm.disconnect(question);
            if (fenetreDeGnome)
                GObject.signal_handler_unblock(wm, fenetreDeGnome);
        }
        return await reponse ?? false;
    }

    async _envoyer(etat, blocs, methode) {
        const proprietes = {};
        if (etat.modeReglable)
            proprietes['layout-mode'] = new GLib.Variant('u', etat.physique ? 2 : 1);
        const parCle = new Map(etat.ecrans.map(e => [e.cle, e]));
        await appeler('ApplyMonitorsConfig', new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})', [
            etat.serie, methode,
            blocs.map(b => [b.x, b.y, b.echelle, b.rotation, b.principal, b.ecrans.map(e => {
                const {connecteur, proprietes: p} = parCle.get(e.cle);
                return [connecteur, e.mode, p];
            })]),
            proprietes,
        ]), null);
    }

    async _lire() {
        const reponse = await appeler('GetCurrentState', null,
            '(ua((ssss)a(siiddada{sv})a{sv})a(iiduba(ssss)a{sv})a{sv})');
        const [serie, ecrans, blocs, proprietes] = reponse.deepUnpack();
        const lire = (dictionnaire, nom) => dictionnaire[nom]?.deepUnpack();

        // Deux écrans identiques peuvent annoncer le même numéro de série : la prise les distingue.
        const fiche = ([, ...reste]) => reste.join('|');
        const compte = f => ecrans.filter(([e]) => fiche(e) === fiche(f)).length;
        const cleDe = f => compte(f) > 1 ? `${fiche(f)}|${f[0]}` : fiche(f);

        const liste = ecrans.map(([f, modes, p]) => ({
            cle: cleDe(f),
            connecteur: f[0],
            interne: lire(p, 'is-builtin') ?? false,
            nom: this._nommer(f, p, lire),
            // Réglages à renvoyer tels quels, sinon GNOME les remettrait à zéro (HDR par exemple).
            proprietes: Object.fromEntries([['is-underscanning', 'underscanning'], ['color-mode', 'color-mode'],
                ['rgb-range', 'rgb-range']].filter(([lu]) => p[lu]).map(([lu, envoye]) => [envoye, p[lu]])),
            modes: modes.map(([id, largeur, hauteur, frequence, echelle, echelles, m]) => ({
                id, largeur, hauteur, frequence, echelle, echelles,
                prefere: lire(m, 'is-preferred') ?? false,
                actuel: lire(m, 'is-current') ?? false,
            })),
        }));
        const parConnecteur = new Map(liste.map(e => [e.connecteur, e]));
        // Après un changement, GNOME annonce parfois aussi l'ancien écran principal : on lui demande lequel est le bon.
        const {x: px, y: py} = global.display.get_monitor_geometry(global.display.get_primary_monitor());
        const plusieurs = blocs.filter(([, , , , principal]) => principal).length > 1;
        return {
            serie,
            ecrans: liste,
            physique: lire(proprietes, 'layout-mode') === 2,
            modeReglable: lire(proprietes, 'supports-changing-layout-mode') ?? false,
            blocs: blocs.map(([x, y, echelle, rotation, principal, membres]) => ({
                x, y, echelle, rotation,
                principal: plusieurs ? x === px && y === py : principal,
                ecrans: membres.map(([connecteur]) => {
                    const {cle, modes} = parConnecteur.get(connecteur);
                    return {cle, mode: modes.find(m => m.actuel)?.id};
                }),
            })),
        };
    }

    _nommer([connecteur, , produit], proprietes, lire) {
        if (lire(proprietes, 'is-builtin'))
            return 'Écran du PC';
        // Certains écrans n'annoncent qu'un code, comme 0x1234.
        if (/[a-z]/i.test(produit) && !/^0x/i.test(produit))
            return produit;
        return lire(proprietes, 'display-name') || connecteur;
    }

    _retenir(etat) {
        this.memoire = retenir(this.memoire, etat);
        const texte = JSON.stringify(this.memoire);
        if (texte !== this._reglages.get_string('memoire'))
            this._reglages.set_string('memoire', texte);
        const essayees = this._reglages.get_strv('essayees');
        const actuelle = signature(etat.blocs);
        if (actuelle && !essayees.includes(actuelle))
            this._reglages.set_strv('essayees', [actuelle, ...essayees].slice(0, MAX_ESSAYEES));
    }
}
