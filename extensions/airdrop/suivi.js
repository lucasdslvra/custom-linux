// Parle au programme qui s'occupe du réseau, et garde l'état affiché par la barre et le panneau.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async');

const decodeur = new TextDecoder();
const FINIS = ['fini', 'echec'];

export class Suivi {
    // surChangement(), surFin(envoi), surReception(reception)
    constructor(chemin, reglages, surChangement, surFin, surReception) {
        this._programme = `${chemin}/service/principal.js`;
        this._surChangement = surChangement;
        this._surFin = surFin;
        this._surReception = surReception;
        this._reglages = reglages;
        this._relance = 0;
        this._ouvert = false;
        this._vider();
        this.fichiers = [];
        // {id, appareil, uris, etat, part, message, faux, chiffres} ; reste affiché jusqu'à la prochaine ouverture.
        this.envoi = null;
        // {etat: 'demande' ou 'reception', nom, noms, nombre, total, part, chiffres}
        this.reception = null;
        this._ecouteReglage = reglages.connect('changed::recevoir', () => this._appliquerRecevoir());
        if (this.recevoir)
            this._demarrer();
    }

    get recevoir() {
        return this._reglages.get_boolean('recevoir');
    }

    set recevoir(actif) {
        this._reglages.set_boolean('recevoir', actif);
    }

    _appliquerRecevoir() {
        if (!this._processus)
            this._demarrer();
        else
            this._dire({type: 'recevoir', actif: this.recevoir});
        this._reposer();
        this._surChangement();
    }

    _vider() {
        this.nom = null;
        this.panne = null;
        this.aide = '';
        this.appareils = [];
        this.balayage = false;
        this.balaye = false;
    }

    get occupe() {
        return !!this.envoi && !FINIS.includes(this.envoi.etat);
    }

    ouvrir() {
        this._ouvert = true;
        if (!this.occupe)
            this.envoi = null;
        if (!this._processus)
            this._demarrer();
        this._dire({type: 'chercher'});
        this._surChangement();
    }

    fermer() {
        this._ouvert = false;
        this._reposer();
    }

    // Rien à faire : le programme s'arrête, ou se contente d'écouter si ce PC peut recevoir.
    _reposer() {
        if (this._ouvert || this.occupe)
            return;
        if (this.recevoir || this.reception)
            this._dire({type: 'repos'});
        else
            this._arreter();
    }

    _demarrer() {
        this._vider();
        this._oublierRelance();
        try {
            this._processus = Gio.Subprocess.new(['gjs', '-m', this._programme],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
        } catch (e) {
            this.panne = e.message;
            return;
        }
        this._ecouter(this._processus);
        this._dire({type: 'recevoir', actif: this.recevoir});
    }

    _oublierRelance() {
        if (this._relance)
            GLib.source_remove(this._relance);
        this._relance = 0;
    }

    async _ecouter(processus) {
        const sortie = new Gio.DataInputStream({base_stream: processus.get_stdout_pipe()});
        try {
            for (;;) {
                const [ligne] = await sortie.read_line_async(GLib.PRIORITY_DEFAULT, null);
                if (processus !== this._processus)
                    return;
                if (ligne === null)
                    break;
                this._recevoir(JSON.parse(decodeur.decode(ligne)));
            }
        } catch (e) {
            if (processus !== this._processus)
                return;
            console.warn(`AirDrop : ${e.message}`);
        }
        // Le programme s'est arrêté sans qu'on le demande.
        this._processus = null;
        this.appareils = [];
        this.panne ??= 'La recherche s’est arrêtée. Referme et rouvre ce panneau.';
        if (this.occupe)
            this._avancer({etat: 'echec', message: 'Envoi interrompu'});
        if (this.reception)
            this._avancerReception({etat: 'echec', nom: this.reception.nom, message: 'Réception interrompue'});
        if (this.recevoir) {
            this._oublierRelance();
            this._relance = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => {
                this._relance = 0;
                if (!this._processus)
                    this._demarrer();
                if (this._ouvert)
                    this._dire({type: 'chercher'});
                return GLib.SOURCE_REMOVE;
            });
        }
        this._surChangement();
    }

    _arreter() {
        // L'entrée fermée, le programme finit le transfert en cours puis s'arrête.
        this._processus?.get_stdin_pipe().close_async(GLib.PRIORITY_DEFAULT, null, null);
        this._processus = null;
    }

    _dire(ordre) {
        try {
            this._processus?.get_stdin_pipe().write_all(`${JSON.stringify(ordre)}\n`, null);
        } catch (e) {
            console.warn(`AirDrop : ${e.message}`);
        }
    }

    _recevoir(message) {
        if (message.type === 'pret')
            this.nom = message.nom;
        else if (message.type === 'appareils')
            this.appareils = message.appareils;
        else if (message.type === 'quickshare')
            this.aide = message.aide;
        else if (message.type === 'balayage')
            this.balayage = message.enCours;
        else if (message.type === 'panne')
            this.panne = message.message;
        else if (message.type === 'envoi' && this.envoi)
            this._avancer(message);
        else if (message.type === 'reception')
            this._avancerReception(message);
        this._surChangement();
    }

    _avancerReception(message) {
        if (message.etat === 'demande')
            this.reception = {...message, part: 0};
        else if (message.etat === 'reception')
            Object.assign(this.reception, {etat: 'reception', part: message.part});
        else if (message.etat !== 'texte')
            this.reception = null;
        this._surReception(message);
        this._reposer();
    }

    decider(accord) {
        if (this.reception?.etat === 'demande')
            this._dire({type: 'decider', accord});
    }

    annulerReception() {
        this._dire({type: 'annulerReception'});
    }

    _avancer({etat, part = 0, message = '', nombre = 0, faux = false, chiffres = ''}) {
        Object.assign(this.envoi, {etat, part, message, nombre, faux, chiffres});
        if (etat === 'fini')
            this.fichiers = [];
        if (FINIS.includes(etat) || etat === 'code')
            this._surFin(this.envoi);
        this._reposer();
    }

    choisir(fichiers) {
        this.fichiers = fichiers;
        this._surChangement();
    }

    balayer() {
        this.balaye = true;
        this._dire({type: 'balayer'});
    }

    envoyer(appareil) {
        if (this.occupe || !this.fichiers.length)
            return;
        this.envoi = {id: appareil.id, appareil, uris: this.fichiers.map(f => f.uri), etat: 'attente'};
        this._transmettre();
    }

    donnerCode(code) {
        if (this.envoi?.etat !== 'code')
            return;
        this.envoi.etat = 'attente';
        this._transmettre(code);
    }

    _transmettre(code) {
        this._dire({type: 'envoyer', id: this.envoi.id, uris: this.envoi.uris, code});
        this._surChangement();
    }

    annuler() {
        if (this.envoi?.etat === 'code') {
            this.envoi = null;
            this._surChangement();
            this._reposer();
        } else {
            this._dire({type: 'annuler'});
        }
    }

    destroy() {
        this._ouvert = false;
        this._oublierRelance();
        this._reglages.disconnect(this._ecouteReglage);
        this._surChangement = this._surFin = this._surReception = () => {};
        this._arreter();
    }
}
