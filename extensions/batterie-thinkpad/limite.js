// Règle la limite de charge, et la remet après une charge complète ou un redémarrage.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {lire, lireBatterie} from './batterie.js';

Gio._promisify(Gio.DBusConnection.prototype, 'call');
Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

const COMMANDE = '/usr/local/bin/batterie-thinkpad';
const SANS_LIMITE = {debut: 0, fin: 100};
const ESSAIS = 3;
// Juste après la demande, l'état lu peut encore être celui d'avant.
const DELAI_ETAT = 2 * 60 * 1000;

export class Limite {
    constructor(reglages, surChangement, notifier) {
        this._reglages = reglages;
        this._surChangement = surChangement;
        this._notifier = notifier;
        this._file = Promise.resolve();
        this._attente = false;
        this._essais = 0;
        this._debutComplete = Date.now();
        this.batterie = null;
    }

    destroy() {
        this.detruit = true;
        this._surChangement = this._notifier = () => {};
    }

    // Limite appliquée en ce moment, ou null si la batterie peut monter à 100 %.
    get active() {
        const b = this.batterie;
        return b && b.fin !== null && b.fin < 100 ? {debut: b.debut ?? 0, fin: b.fin} : null;
    }

    // Limite choisie, même pendant une charge complète.
    get choisie() {
        return {debut: this._reglages.get_int('debut'), fin: this._reglages.get_int('fin')};
    }

    get complete() {
        return this._reglages.get_boolean('charge-complete');
    }

    // Raison pour laquelle la limite n'est pas réglable, ou null.
    get empechement() {
        if (this.batterie?.fin === null)
            return 'Linux ne sait pas limiter la charge de cette batterie.';
        if (!GLib.file_test(COMMANDE, GLib.FileTest.IS_EXECUTABLE))
            return 'Il manque un fichier du système. Lance ./outils/extension.sh installer batterie-thinkpad';
        return null;
    }

    actualiser() {
        // Une lecture déjà prévue suffit.
        if (this._attente)
            return this._file;
        this._attente = true;
        return this._enFile(async () => {
            this._attente = false;
            await this._lire();
            await this._suivre();
        });
    }

    // limite : {debut, fin}, ou null pour aller jusqu'à 100 %.
    choisir(limite) {
        return this._enFile(async () => {
            if (!await this._ecrire(limite ?? SANS_LIMITE, limite !== null))
                return;
            this._reglages.set_boolean('charge-complete', false);
            this._noter();
        });
    }

    chargerAFond() {
        return this._enFile(async () => {
            if (!this.active || !await this._ecrire(SANS_LIMITE))
                return;
            this._debutComplete = Date.now();
            this._reglages.set_boolean('charge-complete', true);
        });
    }

    remettre() {
        return this.choisir(this.choisie);
    }

    // Les lectures et les réglages passent l'un après l'autre, pour ne pas se contredire.
    _enFile(tache) {
        this._file = this._file.then(async () => {
            if (this.detruit)
                return;
            try {
                await tache();
            } catch (e) {
                console.error(e);
            }
            this._surChangement();
        });
        return this._file;
    }

    async _lire() {
        this.batterie = await lireBatterie();
    }

    async _suivre() {
        const b = this.batterie;
        if (this.detruit || !b || b.fin === null)
            return;
        const demarrage = await lire('/proc/sys/kernel/random/boot_id') ?? '';
        const connu = this._reglages.get_string('demarrage');
        if (connu && connu !== demarrage) {
            await this._reappliquer(demarrage);
            return;
        }
        if (!connu) {
            // Première fois : on part de la limite déjà réglée sur le PC.
            this._reglages.set_string('demarrage', demarrage);
            this._noter();
            return;
        }

        if (this._vus !== seuils(b)) {
            // Changés ailleurs, par exemple dans les Paramètres de GNOME : on suit.
            if (!this.complete || b.fin < 100) {
                this._reglages.set_boolean('charge-complete', false);
                this._noter();
            }
            this._vus = seuils(b);
        }
        if (this.complete && this._estPleine(b) && await this._ecrire(this.choisie)) {
            this._reglages.set_boolean('charge-complete', false);
            this._notifier('Batterie pleine', `Tu peux débrancher. La limite de ${this.choisie.fin} % est remise.`);
        }
    }

    _estPleine(b) {
        if (b.niveau >= 99)
            return true;
        // Une batterie presque pleine n'est pas toujours rechargée jusqu'au bout.
        return b.niveau >= 95 && ['Full', 'Not charging'].includes(b.etat) && Date.now() - this._debutComplete > DELAI_ETAT;
    }

    // Au démarrage du PC, GNOME remet parfois ses propres seuils.
    async _reappliquer(demarrage) {
        const voulue = this._reglages.get_boolean('limiter') && !this.complete ? this.choisie : SANS_LIMITE;
        const b = this.batterie;
        const pareille = b.fin === voulue.fin && (b.fin === 100 || b.debut === null || b.debut === voulue.debut);
        this._essais++;
        if (!pareille && !await this._ecrire(voulue, null, this._essais < ESSAIS) && this._essais < ESSAIS)
            return;
        if (this.detruit)
            return;
        this._reglages.set_string('demarrage', demarrage);
        this._vus = seuils(this.batterie);
    }

    // Garde en mémoire la limite lue sur la batterie.
    _noter() {
        const limite = this.active;
        this._reglages.set_boolean('limiter', limite !== null);
        if (limite) {
            this._reglages.set_int('debut', limite.debut);
            this._reglages.set_int('fin', limite.fin);
        }
        this._vus = seuils(this.batterie);
    }

    // upower : true ou false change aussi le choix affiché dans les Paramètres de GNOME.
    async _ecrire({debut, fin}, upower = null, silencieux = false) {
        let erreur = this.empechement;
        if (!erreur) {
            if (upower !== null)
                await this._prevenirUPower(upower);
            erreur = await lancer([`${debut}`, `${fin}`]);
        }
        await this._lire();
        if (this.detruit)
            return false;
        if (!erreur && this.batterie?.fin !== fin)
            erreur = 'La batterie a refusé ce réglage.';
        if (erreur) {
            console.warn(`Batterie ThinkPad : ${erreur}`);
            if (!silencieux)
                this._notifier('La limite de charge n’a pas changé', erreur);
            return false;
        }
        this._vus = seuils(this.batterie);
        return true;
    }

    // UPower applique ses propres seuils : il passe donc avant les nôtres.
    async _prevenirUPower(actif) {
        const appeler = (interfaceDBus, methode, parametres) => Gio.DBus.system.call('org.freedesktop.UPower',
            `/org/freedesktop/UPower/devices/battery_${this.batterie.nom}`, interfaceDBus, methode, parametres,
            null, Gio.DBusCallFlags.NONE, 3000, null);
        const appareil = 'org.freedesktop.UPower.Device';
        try {
            const reponse = await appeler('org.freedesktop.DBus.Properties', 'Get',
                new GLib.Variant('(ss)', [appareil, 'ChargeThresholdEnabled']));
            if (reponse.recursiveUnpack()[0] !== actif)
                await appeler(appareil, 'EnableChargeThreshold', new GLib.Variant('(b)', [actif]));
        } catch (e) {
            // Sans UPower, la limite marche quand même.
            console.debug(`Batterie ThinkPad : ${e.message}`);
        }
    }
}

const seuils = b => `${b?.debut}-${b?.fin}`;

// Renvoie null si tout va bien, sinon l'erreur.
async function lancer(args) {
    try {
        const processus = Gio.Subprocess.new(['pkexec', COMMANDE, ...args],
            Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_PIPE);
        const [, erreur] = await processus.communicate_utf8_async(null, null);
        return processus.get_successful() ? null : erreur?.trim() || 'Erreur inconnue';
    } catch (e) {
        return e.message;
    }
}
