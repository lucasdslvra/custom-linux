// Programme séparé de GNOME : un gros envoi ou un réseau lent ne ralentit pas le bureau.
// Reçoit des ordres et répond par des lignes de JSON.
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {Decouverte, PORT} from './decouverte.js';
import {Envoi} from './envoi.js';
import {QuickShare} from './quickshare.js';
import {Reception} from './reception.js';
import {empreinte, enTexte, lireIdentite} from './reseau.js';

Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async', 'read_line_finish_utf8');

const boucle = new GLib.MainLoop(null, false);
const NOM = GLib.get_host_name().replace(/\.(local|localdomain|home|lan)$/, '');
let decouverte, reception, quickshare, envoi = null, visible = false, seul = false;

function dire(message) {
    if (!seul)
        print(JSON.stringify(message));
}

// GNOME a arrêté l'extension pendant un transfert, par exemple au verrouillage : le résultat arrive d'ici.
function notifier(titre) {
    try {
        Gio.DBus.session.call_sync('org.freedesktop.Notifications', '/org/freedesktop/Notifications',
            'org.freedesktop.Notifications', 'Notify',
            new GLib.Variant('(susssasa{sv}i)', ['AirDrop', 0, 'send-to-symbolic', titre, '', [], {}, -1]),
            null, Gio.DBusCallFlags.NONE, 2000, null);
    } catch (e) {
        printerr(`Notification impossible : ${e.message}`);
    }
}

// Le contenu d'une demande tient largement là-dedans ; au-delà, on coupe avant de remplir la mémoire.
const DEMANDE_MAX = 8 * 1024 * 1024;

const adresseDe = message => message.get_remote_address()?.get_address().to_string();

function ouvrirServeur(certificat) {
    const serveur = new Soup.Server();
    serveur.set_tls_certificate(certificat);
    // action renvoie la réponse, un code, ou null quand elle répondra plus tard.
    const route = (chemin, action) => {
        serveur.add_early_handler(`/api/localsend/v2/${chemin}`, (_s, message) => {
            let taille = 0;
            message.connect('got-chunk', (_m, morceau) => {
                taille += morceau.get_size();
                if (taille > DEMANDE_MAX)
                    message.get_socket()?.close();
            });
        });
        serveur.add_handler(`/api/localsend/v2/${chemin}`, (_s, message, _c, requete) => {
            const lire = () => JSON.parse(enTexte(message.get_request_body().flatten().toArray()));
            let reponse;
            try {
                reponse = action({ip: adresseDe(message), requete: requete ?? {}, lire, message});
            } catch {
                reponse = 400;
            }
            if (reponse === null) {
                message.pause();
                return;
            }
            message.set_status(typeof reponse === 'number' ? reponse : 200, null);
            if (typeof reponse === 'object')
                message.set_response('application/json', Soup.MemoryUse.COPY, JSON.stringify(reponse));
        });
    };
    // LocalSend cherche les appareils sur son port habituel. S'il est pris, l'annonce donne l'autre.
    const ecouter = port => {
        const options = Soup.ServerListenOptions.HTTPS | Soup.ServerListenOptions.IPV4_ONLY;
        serveur.disconnect();
        try {
            serveur.listen_all(port, options);
        } catch {
            serveur.listen_all(0, options);
        }
        return serveur.get_uris()[0].get_port();
    };
    return {serveur, route, ecouter};
}

function quitterSiFini() {
    // La dernière réponse doit encore partir.
    if (seul && !envoi && !reception.occupe && !quickshare.occupe)
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 200, () => boucle.quit());
}

async function demarrer() {
    const certificat = await lireIdentite();
    const {serveur, route, ecouter} = ouvrirServeur(certificat);
    const infos = {
        alias: NOM, version: '2.1', deviceModel: 'Linux', deviceType: 'desktop',
        fingerprint: empreinte(certificat), port: ecouter(0), protocol: 'https', download: false,
    };
    const montrerAppareils = () => dire({type: 'appareils', appareils: [...proches, ...quickshare.appareils]});
    let proches = [];
    decouverte = new Decouverte(certificat, infos,
        appareils => {
            proches = appareils;
            montrerAppareils();
        },
        enCours => dire({type: 'balayage', enCours}));
    const surReception = etat => {
        dire({type: 'reception', ...etat});
        if (seul && etat.etat === 'recu')
            notifier(`${etat.chemins.length > 1 ? `${etat.chemins.length} fichiers reçus` : 'Fichier reçu'} de ${etat.nom}`);
        else if (seul && etat.etat === 'echec' && etat.message)
            notifier(`Réception interrompue : ${etat.message}`);
    };
    const surEnvoi = (appareil, etat) => {
        dire({type: 'envoi', ...etat});
        if (seul && etat.etat === 'fini')
            notifier(`Envoi terminé vers ${appareil.nom}`);
        else if (seul && (etat.etat === 'echec' || etat.etat === 'code'))
            notifier(`Envoi impossible vers ${appareil.nom}${etat.message ? ` : ${etat.message}` : ''}`);
    };
    reception = new Reception(certificat, surReception, () => quitterSiFini());
    quickshare = new QuickShare(NOM, {
        surAppareils: montrerAppareils,
        surEnvoi,
        surReception,
        surAide: aide => dire({type: 'quickshare', aide}),
        surFin: () => quitterSiFini(),
        // Une seule réception à la fois, tous téléphones confondus.
        dejaPris: () => reception.occupe,
    });
    route('register', ({ip, lire}) => {
        decouverte.repondu(ip, lire());
        return infos;
    });
    route('info', () => infos);
    route('cancel', ({ip, requete}) => {
        envoi?.annuleParAppareil(ip, requete.sessionId);
        reception.annuleParAppareil(ip, requete.sessionId);
        return {};
    });
    route('prepare-upload', ({ip, lire, message}) => {
        if (!visible || seul)
            return 403;
        return quickshare.recoit ? 409 : reception.demander(ip, lire(), message);
    });
    const upload = '/api/localsend/v2/upload';
    serveur.add_early_handler(upload, (_s, message, _c, requete) => {
        if (!reception.commencer(adresseDe(message), requete ?? {}, message))
            message.set_status(403, null);
    });
    serveur.add_handler(upload, (_s, message, _c, requete) =>
        message.set_status(reception.finir(requete ?? {}, message), null));
    dire({type: 'pret', nom: NOM});

    const ordres = {
        chercher: () => {
            decouverte.demarrer();
            quickshare.chercher();
        },
        repos: () => {
            decouverte.arreter();
            quickshare.arreter();
        },
        recevoir: ({actif}) => {
            if (actif === visible)
                return;
            visible = actif;
            quickshare.recevoir(actif);
            infos.port = ecouter(actif ? PORT : 0);
            if (actif)
                decouverte.ecouter();
            else
                decouverte.neplusEcouter();
        },
        decider: ({accord}) => (quickshare.recoit ? quickshare : reception).decider(accord),
        annulerReception: () => (quickshare.recoit ? quickshare : reception).annulerReception(),
        balayer: () => decouverte.balayer(),
        annuler: () => (envoi ?? quickshare).annuler(),
        envoyer: ({id, uris, code}) => {
            if (envoi || quickshare.envoie || quickshare.envoyer(id, uris))
                return;
            const appareil = decouverte.trouver(id);
            if (!appareil) {
                dire({type: 'envoi', etat: 'echec', message: 'Appareil introuvable'});
                return;
            }
            const suivi = new Envoi(certificat, infos, appareil, etat => surEnvoi(appareil, etat));
            envoi = suivi;
            suivi.lancer(uris, code).finally(() => {
                envoi = null;
                quitterSiFini();
            });
        },
    };
    const entree = new Gio.DataInputStream({base_stream: new GioUnix.InputStream({fd: 0, close_fd: false})});
    for (;;) {
        const [ligne] = await entree.read_line_async(GLib.PRIORITY_DEFAULT, null);
        if (ligne === null)
            break;
        const ordre = JSON.parse(ligne);
        ordres[ordre.type](ordre);
    }
    // L'extension est partie : on finit le transfert en cours, puis on s'arrête.
    seul = true;
    decouverte.arreter();
    decouverte.neplusEcouter();
    // Plus personne ne peut répondre à une demande.
    reception.decider(false);
    quickshare.fermer();
    quitterSiFini();
    return serveur;
}

demarrer().then(serveur => {
    // Garde le serveur en vie pendant la fin de l'envoi.
    globalThis.serveur = serveur;
}).catch(e => {
    dire({type: 'panne', message: e.message});
    printerr(e.message);
    boucle.quit();
});
boucle.run();
