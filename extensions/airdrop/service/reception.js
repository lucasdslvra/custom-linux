// Reçoit les fichiers d'un appareil : une demande à la fois, rien n'est écrit sans accord.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {propre} from './decouverte.js';
import {Liaison} from './reseau.js';

const FICHIERS_MAX = 5000;
const TEXTE_MAX = 64 * 1024;
// En secondes : délai pour accepter, puis coupure quand plus rien n'arrive.
const DELAI_ACCORD = 180;
const DELAI_SILENCE = 60;

function jeton() {
    const flux = Gio.File.new_for_path('/dev/urandom').read(null);
    const octets = flux.read_bytes(16, null).toArray();
    flux.close(null);
    return Array.from(octets, o => o.toString(16).padStart(2, '0')).join('');
}

// Le nom vient de l'appareil : il ne doit ni sortir du dossier, ni créer de fichier caché.
function morceaux(nom) {
    const sains = String(nom).split(/[/\\]/)
        .map(m => m.replace(/\p{C}/gu, '').trim().replace(/^\.+/, ''))
        .filter(m => m)
        .map(m => {
            // 255 octets au plus pour un nom, en gardant l'extension et de la place pour « (2) ».
            const [, debut, fin] = m.match(/^(.*?)(\.[^.]{1,12})?$/su);
            let court = [...debut];
            while (new TextEncoder().encode(court.join('') + (fin ?? '')).length > 230)
                court = court.slice(0, -5);
            return court.join('') + (fin ?? '');
        });
    return sains.length ? sains : ['Fichier'];
}

export function dossierTelechargements() {
    return GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD) ??
        GLib.build_filenamev([GLib.get_home_dir(), 'Téléchargements']);
}

function placeLibre(dossier, nom) {
    const [, debut, fin] = nom.match(/^(.*?)(\.[^.]+)?$/su);
    for (let i = 1; ; i++) {
        const fichier = dossier.get_child(i === 1 ? nom : `${debut} (${i})${fin ?? ''}`);
        if (!fichier.query_exists(null))
            return fichier;
    }
}

export class Reception {
    // surEtat({etat, ...}) : demande, reception, recu, texte, echec. surFin() quand plus rien n'est en cours.
    constructor(certificat, surEtat, surFin) {
        this._certificat = certificat;
        this._surEtat = surEtat;
        this._surFin = surFin;
        this._session = null;
    }

    get occupe() {
        return !!this._session;
    }

    // Répond tout de suite par un code, ou garde le message en attente de la décision et renvoie null.
    demander(ip, {info, files}, message) {
        const fiches = Object.values(files ?? {});
        if (!fiches.length || fiches.length > FICHIERS_MAX || typeof info?.alias !== 'string' ||
            !fiches.every(f => typeof f?.id === 'string' && typeof f.fileName === 'string' &&
                Number.isSafeInteger(f.size) && f.size >= 0))
            return 400;
        if (this._session)
            return 409;
        const nom = propre(info.alias, 60) || ip;

        // Un texte ou un lien arrive tout entier dans la demande : rien à transférer.
        const [seul] = fiches;
        if (fiches.length === 1 && String(seul.fileType).startsWith('text') &&
            typeof seul.preview === 'string' && seul.preview && seul.preview.length <= TEXTE_MAX) {
            this._surEtat({etat: 'texte', nom, texte: seul.preview});
            return 204;
        }

        const total = fiches.reduce((somme, f) => somme + f.size, 0);
        this._session = {
            id: jeton(), ip, info, nom, message, total, recu: 0, chemins: [],
            fichiers: new Map(fiches.map(f => [f.id, {nom: f.fileName, taille: f.size, jeton: jeton(), etat: 'attente'}])),
        };
        let reste = DELAI_ACCORD;
        this._surveiller(() => {
            // Le message en attente n'est plus lu : des données ou une fermeture veulent dire que l'appareil est parti.
            const parti = message.get_socket()?.condition_check(GLib.IOCondition.IN | GLib.IOCondition.HUP);
            if (parti || reste-- <= 0)
                this._repondre(403, 'Demande abandonnée');
        });
        this._surEtat({
            etat: 'demande', nom, total,
            noms: fiches.slice(0, 20).map(f => propre(morceaux(f.fileName).at(-1), 80)), nombre: fiches.length,
        });
        return null;
    }

    _surveiller(action) {
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
            action();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _repondre(code, echec, corps = null) {
        const {message} = this._session;
        this._session.message = null;
        message.set_status(code, null);
        if (corps)
            message.set_response('application/json', Soup.MemoryUse.COPY, JSON.stringify(corps));
        message.unpause();
        if (echec !== null)
            this._terminer({etat: 'echec', message: echec});
    }

    decider(accord) {
        const session = this._session;
        if (!session?.message)
            return;
        if (!accord) {
            this._repondre(403, '');
            return;
        }
        try {
            const dossier = dossierTelechargements();
            GLib.mkdir_with_parents(dossier, 0o755);
            session.dossier = Gio.File.new_for_path(dossier);
            const place = session.dossier.query_filesystem_info('filesystem::free', null)
                .get_attribute_uint64('filesystem::free');
            if (place < session.total) {
                this._repondre(500, 'Pas assez de place sur le disque');
                return;
            }
        } catch (e) {
            this._repondre(500, e.message);
            return;
        }
        session.dernier = Date.now();
        this._surveiller(() => {
            if (Date.now() - session.dernier > DELAI_SILENCE * 1000)
                this._abandonner('Connexion perdue');
        });
        this._repondre(200, null, {
            sessionId: session.id,
            files: Object.fromEntries([...session.fichiers].map(([id, f]) => [id, f.jeton])),
        });
        this._avancer(true);
    }

    // Appelé avant le contenu. Renvoie faux si ce fichier n'est pas attendu.
    commencer(ip, {sessionId, fileId, token}, message) {
        const session = this._session;
        const fichier = session?.fichiers.get(fileId);
        if (!fichier || session.message || session.id !== sessionId || session.ip !== ip ||
            fichier.jeton !== token || fichier.etat !== 'attente')
            return false;
        fichier.etat = 'cours';
        fichier.recu = 0;
        fichier.message = message;
        message.get_request_body().set_accumulate(false);
        try {
            const noms = morceaux(fichier.nom);
            fichier.final = noms.pop();
            fichier.dossier = noms.reduce((dossier, nom) => dossier.get_child(nom), session.dossier);
            GLib.mkdir_with_parents(fichier.dossier.get_path(), 0o755);
            // Un nom provisoire tant que le fichier n'est pas complet.
            fichier.provisoire = fichier.dossier.get_child(`.airdrop-${jeton()}.part`);
            fichier.flux = fichier.provisoire.create(Gio.FileCreateFlags.NONE, null);
        } catch (e) {
            this._rater(fichier, e);
        }
        let pause = GLib.get_monotonic_time();
        message.connect('got-chunk', (_m, morceau) => {
            if (fichier.etat !== 'cours')
                return;
            const taille = morceau.get_size();
            fichier.recu += taille;
            session.recu += taille;
            session.dernier = Date.now();
            try {
                if (fichier.recu > fichier.taille)
                    throw new Error('plus gros qu’annoncé');
                fichier.flux.write_all(morceau.toArray(), null);
                this._avancer();
            } catch (e) {
                this._rater(fichier, e);
            }
            // Un appareil rapide occuperait le programme jusqu'au bout : on laisse passer les ordres, dont « Annuler ».
            if (GLib.get_monotonic_time() - pause > 50000) {
                message.pause();
                GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                    message.unpause();
                    pause = GLib.get_monotonic_time();
                    return GLib.SOURCE_REMOVE;
                });
            }
        });
        // Connexion coupée avant la fin.
        message.connect('finished', () => {
            if (fichier.etat === 'cours')
                this._rater(fichier, new Error('connexion coupée'));
            this._verifierFin(session);
        });
        return true;
    }

    // Le contenu est arrivé. Renvoie le code de réponse.
    finir({fileId}, message) {
        const session = this._session;
        const fichier = session?.fichiers.get(fileId);
        if (fichier?.message !== message || fichier.etat !== 'cours')
            return 500;
        try {
            if (fichier.recu !== fichier.taille)
                throw new Error('incomplet');
            fichier.flux.close(null);
            fichier.flux = null;
            const place = placeLibre(fichier.dossier, fichier.final);
            fichier.provisoire.move(place, Gio.FileCopyFlags.NONE, null, null);
            fichier.etat = 'fini';
            session.chemins.push(place.get_uri());
            return 200;
        } catch (e) {
            this._rater(fichier, e);
            return 500;
        }
    }

    _rater(fichier, erreur) {
        printerr(`Fichier non reçu : ${erreur.message}`);
        fichier.etat = 'rate';
        try {
            fichier.flux?.close(null);
        } catch {
            // Disque plein : le reste ne peut pas être écrit.
        }
        fichier.flux = null;
        try {
            fichier.provisoire?.delete(null);
        } catch {
            // Jamais créé.
        }
    }

    _avancer(force = false) {
        const session = this._session;
        const maintenant = GLib.get_monotonic_time();
        if (!force && maintenant - (session.affiche ?? 0) < 100000)
            return;
        session.affiche = maintenant;
        this._surEtat({etat: 'reception', part: session.total ? Math.min(session.recu / session.total, 1) : 0});
    }

    _verifierFin(session) {
        if (session !== this._session || [...session.fichiers.values()].some(f => f.etat === 'attente' || f.etat === 'cours'))
            return;
        const {chemins} = session;
        if (chemins.length)
            this._terminer({etat: 'recu', chemins, manquants: session.fichiers.size - chemins.length});
        else
            this._terminer({etat: 'echec', message: 'Aucun fichier n’a pu être enregistré'});
    }

    _terminer(etat) {
        const {nom} = this._session;
        this._session = null;
        GLib.source_remove(this._minuterie);
        this._minuterie = 0;
        this._surEtat({nom, ...etat});
        this._surFin();
    }

    // Garde les fichiers déjà complets.
    _abandonner(raison) {
        const session = this._session;
        const messages = [];
        for (const fichier of session.fichiers.values()) {
            if (fichier.etat === 'cours') {
                this._rater(fichier, new Error(raison));
                messages.push(fichier.message);
            }
        }
        this._terminer({etat: 'echec', message: raison});
        for (const message of messages)
            message.get_socket()?.close();
    }

    // Demandé depuis ce PC : l'appareil est prévenu.
    async annulerReception() {
        const session = this._session;
        if (!session)
            return;
        if (session.message) {
            this.decider(false);
            return;
        }
        this._abandonner('');
        const {port, protocol, fingerprint} = session.info;
        if (!Number.isInteger(port) || port <= 0 || port > 65535)
            return;
        const https = protocol !== 'http';
        const liaison = new Liaison(this._certificat, {protocole: https ? 'https' : 'http', ip: session.ip, port},
            {attendue: https ? String(fingerprint).toUpperCase() : null, delai: 2});
        try {
            await liaison.poster('cancel', null, {sessionId: session.id});
        } catch {
            // Il n'est plus joignable.
        }
        liaison.fermer();
    }

    // L'appareil annule. Avant l'accord, il ne connaît pas encore le numéro de session.
    annuleParAppareil(ip, id) {
        const session = this._session;
        if (session?.ip !== ip)
            return;
        if (session.message && (!id || id === session.id))
            this._repondre(403, 'Annulé sur l’appareil');
        else if (!session.message && id === session.id)
            this._abandonner('Annulé sur l’appareil');
    }
}
