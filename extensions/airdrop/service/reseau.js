// L'identité de ce PC et les requêtes chiffrées vers les appareils.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup?version=3.0';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');
Gio._promisify(Soup.Session.prototype, 'send_and_read_async');

const DOSSIER = GLib.build_filenamev([GLib.get_user_data_dir(), 'airdrop']);

export const enTexte = octets => new TextDecoder().decode(octets);
export const enOctets = texte => new TextEncoder().encode(texte);

// LocalSend reconnaît un appareil à l'empreinte SHA-256 de son certificat.
export const empreinte = certificat =>
    GLib.compute_checksum_for_data(GLib.ChecksumType.SHA256, certificat.certificate).toUpperCase();

export async function executer(argv) {
    const processus = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    const [sortie, erreur] = await processus.communicate_utf8_async(null, null);
    if (!processus.get_successful())
        throw new Error(erreur.trim());
    return sortie;
}

// Le certificat est créé au premier lancement, puis gardé : le téléphone reconnaît ainsi ce PC.
export async function lireIdentite() {
    const chemin = nom => GLib.build_filenamev([DOSSIER, nom]);
    try {
        return Gio.TlsCertificate.new_from_files(chemin('certificat.pem'), chemin('cle.pem'));
    } catch {
        GLib.mkdir_with_parents(DOSSIER, 0o700);
        await executer(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '36500',
            '-subj', '/CN=LocalSend User', '-keyout', chemin('cle.pem'), '-out', chemin('certificat.pem')]);
        GLib.chmod(chemin('cle.pem'), 0o600);
        return Gio.TlsCertificate.new_from_files(chemin('certificat.pem'), chemin('cle.pem'));
    }
}

// Une session par appareil. Avec attendue, seul l'appareil qui a cette empreinte est accepté.
export class Liaison {
    constructor(certificat, {protocole, ip, port}, {attendue = null, delai = 0} = {}) {
        this._certificat = certificat;
        this._attendue = attendue;
        this._racine = `${protocole}://${ip}:${port}/api/localsend/v2/`;
        // Le réseau local ne passe jamais par un proxy.
        this._session = new Soup.Session({timeout: delai, proxy_resolver: null});
        this.empreinte = null;
    }

    message(route, parametres = {}) {
        const requete = Object.entries(parametres)
            .map(([nom, valeur]) => `${nom}=${encodeURIComponent(valeur)}`).join('&');
        const message = Soup.Message.new('POST', `${this._racine}${route}${requete ? `?${requete}` : ''}`);
        message.set_force_http1(true);
        message.set_tls_client_certificate(this._certificat);
        // Les certificats de LocalSend sont signés par l'appareil lui-même : seule l'empreinte compte.
        message.connect('accept-certificate', (_m, certificat) => this._reconnaitre(certificat));
        // Une connexion reprise ne repasse pas par la question ci-dessus : on vérifie avant d'envoyer quoi que ce soit.
        message.connect('network-event', (_m, etape, connexion) => {
            if (etape === Gio.SocketClientEvent.TLS_HANDSHAKED && !this._reconnaitre(connexion.get_peer_certificate()))
                this._session.abort();
        });
        return message;
    }

    _reconnaitre(certificat) {
        this.empreinte = certificat && empreinte(certificat);
        return !!certificat && (!this._attendue || this.empreinte === this._attendue);
    }

    // Renvoie {code, corps}
    async envoyer(message, annuler = null) {
        const octets = await this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, annuler);
        let corps = null;
        try {
            corps = JSON.parse(enTexte(octets.toArray()));
        } catch {
            // Réponse vide.
        }
        return {code: message.get_status(), corps};
    }

    poster(route, contenu, parametres = {}, annuler = null) {
        const message = this.message(route, parametres);
        if (contenu)
            message.set_request_body_from_bytes('application/json', new GLib.Bytes(enOctets(JSON.stringify(contenu))));
        return this.envoyer(message, annuler);
    }

    fermer() {
        this._session.abort();
    }
}
