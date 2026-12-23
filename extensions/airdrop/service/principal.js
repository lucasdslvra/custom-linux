// Programme séparé de GNOME : un gros envoi ou un réseau lent ne ralentit pas le bureau.
// Reçoit des ordres et répond par des lignes de JSON.
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

import {Decouverte} from './decouverte.js';
import {Envoi} from './envoi.js';
import {empreinte, enTexte, lireIdentite} from './reseau.js';

Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async', 'read_line_finish_utf8');

const boucle = new GLib.MainLoop(null, false);
const NOM = GLib.get_host_name().replace(/\.(local|localdomain|home|lan)$/, '');
let decouverte, envoi = null, seul = false;

function dire(message) {
    if (!seul)
        print(JSON.stringify(message));
}

// GNOME a arrêté l'extension pendant un envoi, par exemple au verrouillage : le résultat arrive d'ici.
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

function ouvrirServeur(certificat) {
    const serveur = new Soup.Server();
    serveur.set_tls_certificate(certificat);
    const route = (chemin, action) => serveur.add_handler(`/api/localsend/v2/${chemin}`, (_s, message, _c, requete) => {
        const ip = message.get_remote_address()?.get_address().to_string();
        let reponse = {}, code = 200;
        try {
            reponse = action(ip, requete ?? {}, message) ?? {};
        } catch {
            code = 400;
        }
        message.set_status(code, null);
        message.set_response('application/json', Soup.MemoryUse.COPY, JSON.stringify(reponse));
    });
    serveur.listen_all(0, Soup.ServerListenOptions.HTTPS | Soup.ServerListenOptions.IPV4_ONLY);
    return {serveur, route, port: serveur.get_uris()[0].get_port()};
}

async function demarrer() {
    const certificat = await lireIdentite();
    const {serveur, route, port} = ouvrirServeur(certificat);
    const infos = {
        alias: NOM, version: '2.1', deviceModel: 'Linux', deviceType: 'desktop',
        fingerprint: empreinte(certificat), port, protocol: 'https', download: false,
    };
    decouverte = new Decouverte(certificat, infos,
        appareils => dire({type: 'appareils', appareils}),
        enCours => dire({type: 'balayage', enCours}));
    route('register', (ip, _r, message) => {
        decouverte.repondu(ip, JSON.parse(enTexte(message.get_request_body().flatten().toArray())));
        return infos;
    });
    route('cancel', (ip, requete) => envoi?.annuleParAppareil(ip, requete.sessionId));
    dire({type: 'pret', nom: NOM});

    const ordres = {
        chercher: () => decouverte.demarrer(),
        balayer: () => decouverte.balayer(),
        annuler: () => envoi?.annuler(),
        envoyer: ({id, uris, code}) => {
            const appareil = decouverte.trouver(id);
            if (envoi)
                return;
            if (!appareil) {
                dire({type: 'envoi', etat: 'echec', message: 'Appareil introuvable'});
                return;
            }
            const suivi = new Envoi(certificat, infos, appareil, etat => {
                dire({type: 'envoi', ...etat});
                if (seul && etat.etat === 'fini')
                    notifier(`Envoi terminé vers ${appareil.nom}`);
                else if (seul && (etat.etat === 'echec' || etat.etat === 'code'))
                    notifier(`Envoi impossible vers ${appareil.nom}${etat.message ? ` : ${etat.message}` : ''}`);
            });
            envoi = suivi;
            suivi.lancer(uris, code).finally(() => {
                envoi = null;
                if (seul)
                    boucle.quit();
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
    // L'extension est partie : on finit l'envoi en cours, puis on s'arrête.
    seul = true;
    decouverte.arreter();
    if (!envoi)
        boucle.quit();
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
