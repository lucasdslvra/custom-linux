// Envoie des fichiers à un appareil : demande d'abord son accord, puis transfère un fichier après l'autre.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Liaison} from './reseau.js';

Gio._promisify(Gio.File.prototype, 'query_info_async');
Gio._promisify(Gio.File.prototype, 'read_async');

// Coupure après ce temps sans qu'un octet passe, en secondes.
const DELAI = 30;
const REFUS = {
    403: 'Refusé',
    409: 'Occupé par un autre envoi',
    429: 'Trop de codes faux, réessaie plus tard',
};

class Echec extends Error {}

async function decrire(uri, i) {
    const fichier = Gio.File.new_for_uri(uri);
    try {
        const infos = await fichier.query_info_async(
            'standard::display-name,standard::size,standard::content-type,time::modified',
            Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, null);
        return {
            fichier,
            fiche: {
                id: `${i}`,
                fileName: infos.get_display_name(),
                size: infos.get_size(),
                fileType: infos.get_content_type() ?? 'application/octet-stream',
                metadata: {modified: infos.get_modification_date_time()?.to_utc().format('%Y-%m-%dT%H:%M:%SZ')},
            },
        };
    } catch {
        throw new Echec(`« ${fichier.get_basename()} » est introuvable`);
    }
}

export class Envoi {
    // surEtat({etat, ...}) : attente, envoi, fini, code ou echec
    constructor(certificat, infos, appareil, surEtat) {
        this._certificat = certificat;
        this._infos = infos;
        this._appareil = appareil;
        this._surEtat = surEtat;
        this._annuler = new Gio.Cancellable();
        this._session = null;
    }

    async lancer(uris, code) {
        const options = {attendue: this._appareil.protocole === 'https' ? this._appareil.id : null};
        // La personne peut prendre son temps pour accepter : pas de délai pour la demande.
        const demande = new Liaison(this._certificat, this._appareil, options);
        const transfert = new Liaison(this._certificat, this._appareil, {...options, delai: DELAI});
        try {
            this._surEtat({etat: 'attente'});
            const elements = await Promise.all(uris.map(decrire));
            const {code: reponse, corps} = await demande.poster('prepare-upload', {
                info: this._infos,
                files: Object.fromEntries(elements.map(({fiche}) => [fiche.id, fiche])),
            }, code ? {pin: code} : {}, this._annuler);
            if (reponse === 401) {
                this._surEtat({etat: 'code', faux: !!code});
                return;
            }
            if (reponse === 204) {
                this._surEtat({etat: 'fini', nombre: elements.length});
                return;
            }
            if (reponse !== 200 || !corps?.sessionId)
                throw new Echec(REFUS[reponse] ?? `Erreur de l’appareil (${reponse})`);

            this._session = corps.sessionId;
            const acceptes = elements.filter(({fiche}) => corps.files?.[fiche.id]);
            await this._transferer(transfert, acceptes, corps.files);
            this._session = null;
            this._surEtat({etat: 'fini', nombre: acceptes.length});
        } catch (e) {
            let message = 'Connexion perdue';
            if (this._parAppareil)
                message = 'Annulé sur l’appareil';
            else if (this._annuler.is_cancelled())
                message = 'Annulé';
            else if (e instanceof Echec)
                message = e.message;
            else
                printerr(`Envoi interrompu : ${e.message}`);
            if (!this._parAppareil)
                await this._liberer(options);
            this._surEtat({etat: 'echec', message});
        } finally {
            demande.fermer();
            transfert.fermer();
        }
    }

    async _transferer(liaison, elements, jetons) {
        const total = elements.reduce((somme, {fiche}) => somme + fiche.size, 0);
        let termine = 0, dernier = 0;
        const avancer = fait => {
            const maintenant = GLib.get_monotonic_time();
            if (maintenant - dernier < 100000)
                return;
            dernier = maintenant;
            this._surEtat({etat: 'envoi', part: total ? Math.min(fait / total, 1) : 1});
        };
        avancer(0);
        for (const {fichier, fiche} of elements) {
            let flux;
            try {
                flux = await fichier.read_async(GLib.PRIORITY_DEFAULT, this._annuler);
            } catch {
                throw new Echec(`« ${fiche.fileName} » est illisible`);
            }
            const message = liaison.message('upload',
                {sessionId: this._session, fileId: fiche.id, token: jetons[fiche.id]});
            message.set_request_body(fiche.fileType, flux, fiche.size);
            let passe = 0;
            message.connect('restarted', () => (passe = 0));
            message.connect('wrote-body-data', (_m, taille) => {
                passe += taille;
                avancer(termine + passe);
            });
            const {code} = await liaison.envoyer(message, this._annuler);
            if (code !== 200)
                throw new Echec(`L’appareil n’a pas pu enregistrer « ${fiche.fileName} »`);
            termine += fiche.size;
        }
    }

    // Prévient l'appareil, sinon il attendrait la suite.
    async _liberer(options) {
        const liaison = new Liaison(this._certificat, this._appareil, {...options, delai: 2});
        try {
            await liaison.poster('cancel', null, this._session ? {sessionId: this._session} : {});
        } catch {
            // Il n'est plus joignable.
        }
        liaison.fermer();
    }

    annuler() {
        this._annuler.cancel();
    }

    annuleParAppareil(ip, session) {
        if (ip !== this._appareil.ip || !this._session || session !== this._session)
            return;
        this._parAppareil = true;
        this._annuler.cancel();
    }
}
