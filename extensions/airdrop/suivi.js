// Parle au programme qui s'occupe du réseau, et garde l'état affiché par la barre et le panneau.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async');

const decodeur = new TextDecoder();
const FINIS = ['fini', 'echec'];

export class Suivi {
    // surChangement(), surFin(envoi)
    constructor(chemin, surChangement, surFin) {
        this._programme = `${chemin}/service/principal.js`;
        this._surChangement = surChangement;
        this._surFin = surFin;
        this._ouvert = false;
        this._vider();
        this.fichiers = [];
        // {id, appareil, uris, etat, part, message, faux} ; reste affiché jusqu'à la prochaine ouverture.
        this.envoi = null;
    }

    _vider() {
        this.nom = null;
        this.panne = null;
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
        this._surChangement();
    }

    fermer() {
        this._ouvert = false;
        this._reposer();
    }

    // Rien à faire : le programme s'arrête, et ce PC n'est plus visible des autres appareils.
    _reposer() {
        if (!this._ouvert && !this.occupe)
            this._arreter();
    }

    _demarrer() {
        this._vider();
        try {
            this._processus = Gio.Subprocess.new(['gjs', '-m', this._programme],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
        } catch (e) {
            this.panne = e.message;
            return;
        }
        this._ecouter(this._processus);
        this._dire({type: 'chercher'});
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
        this._surChangement();
    }

    _arreter() {
        // L'entrée fermée, le programme finit l'envoi en cours puis s'arrête.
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
        else if (message.type === 'balayage')
            this.balayage = message.enCours;
        else if (message.type === 'panne')
            this.panne = message.message;
        else if (message.type === 'envoi' && this.envoi)
            this._avancer(message);
        this._surChangement();
    }

    _avancer({etat, part = 0, message = '', nombre = 0, faux = false}) {
        Object.assign(this.envoi, {etat, part, message, nombre, faux});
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
        this._surChangement = this._surFin = () => {};
        this._arreter();
    }
}
