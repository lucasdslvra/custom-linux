// Dialogue avec un lecteur (Spotify, navigateur, vidéo…) par MPRIS, l'interface standard sous Linux.
// Émet « change » (titre, lecture ou pause) et « position ».
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

const CHEMIN = '/org/mpris/MediaPlayer2';
const INTERFACE = 'org.mpris.MediaPlayer2.Player';

// Spotify donne le même nom, qu'il soit installé par paquet, par Flatpak ou par Snap.
const SPOTIFY = ['spotify.desktop', 'com.spotify.Client.desktop', 'spotify_spotify.desktop'];

const VERIFICATION_MS = 600;
const ECART_MAX = 3 * GLib.USEC_PER_SEC;

export class Lecteur extends EventEmitter {
    constructor(bus) {
        super();
        this.bus = bus;
        this._bureau = '';
        this._annuler = new Gio.Cancellable();
        this._vider();
        this._connecter().catch(e => this._signaler(e));
    }

    destroy() {
        this._annuler.cancel();
        this._arreterVerification();
        this._proxy?.disconnectObject(this);
        this._proxy = null;
    }

    get estSpotify() {
        return this.bus.startsWith('org.mpris.MediaPlayer2.spotify');
    }

    // Vrai quand le lecteur a un titre à montrer.
    get actif() {
        return this.titre !== '';
    }

    get application() {
        const systeme = Shell.AppSystem.get_default();
        const noms = this.estSpotify ? SPOTIFY : [`${this._bureau}.desktop`];
        return noms.map(id => systeme.lookup_app(id)).find(a => a) ?? null;
    }

    // Position en microsecondes, calculée entre deux réponses du lecteur.
    get position() {
        const ecoule = this.enLecture ? GLib.get_monotonic_time() - this._repereHeure : 0;
        const position = Math.max(0, this._reperePosition + ecoule);
        return this.duree > 0 ? Math.min(position, this.duree) : position;
    }

    lecturePause() {
        this._commande('PlayPause');
    }

    suivant() {
        this._commande('Next');
    }

    precedent() {
        this._commande('Previous');
    }

    ouvrir() {
        const appli = this.application;
        if (appli)
            appli.activate();
        else
            this._appeler('org.mpris.MediaPlayer2', 'Raise').catch(e => this._signaler(e));
    }

    allerA(position) {
        const depart = this.position;
        const piste = this._piste;
        this._caler(position);
        this.emit('position');

        // Selon les versions, Spotify ignore SetPosition : on vérifie, puis on passe par Seek.
        this._arreterVerification();
        if (GLib.Variant.is_object_path(piste)) {
            this._commande('SetPosition', new GLib.Variant('(ox)', [piste, Math.round(position)]));
            this._verification = GLib.timeout_add(GLib.PRIORITY_DEFAULT, VERIFICATION_MS, () => {
                this._verification = 0;
                this._verifierSaut(piste).catch(e => this._signaler(e));
                return GLib.SOURCE_REMOVE;
            });
        } else {
            this._sauter(position - depart);
        }
    }

    // Demande la vraie position au lecteur.
    async actualiserPosition() {
        // Juste après un saut, le lecteur peut encore donner l'ancienne position.
        if (!this.actif || this._verification)
            return;
        const piste = this._piste;
        const position = await this._lirePosition();
        if (position === null || piste !== this._piste || this._verification)
            return;
        this._caler(position);
        this.emit('position');
    }

    async _connecter() {
        this._proxy = await new Promise((resolve, reject) => {
            Gio.DBusProxy.new_for_bus(Gio.BusType.SESSION, Gio.DBusProxyFlags.DO_NOT_AUTO_START,
                null, this.bus, CHEMIN, INTERFACE, this._annuler, (_source, resultat) => {
                    try {
                        resolve(Gio.DBusProxy.new_for_bus_finish(resultat));
                    } catch (e) {
                        reject(e);
                    }
                });
        });
        if (this._annuler.is_cancelled()) {
            this._proxy = null;
            return;
        }
        this._proxy.connectObject(
            'g-properties-changed', () => this._lire(),
            'notify::g-name-owner', () => this._lire(),
            'g-signal', (_proxy, _emetteur, signal, parametres) => {
                if (signal === 'Seeked' && !this._verification) {
                    this._caler(Number(parametres.deepUnpack()[0]));
                    this.emit('position');
                }
            }, this);
        this._lire();

        // Nom de l'appli à ouvrir d'un clic sur la pochette. Certains lecteurs ne le donnent pas.
        try {
            const reponse = await this._appeler('org.freedesktop.DBus.Properties', 'Get',
                new GLib.Variant('(ss)', ['org.mpris.MediaPlayer2', 'DesktopEntry']));
            this._bureau = texte(reponse.recursiveUnpack()[0]);
        } catch {
            this._bureau = '';
        }
    }

    _vider() {
        this.titre = '';
        this.artiste = '';
        this.album = '';
        this.image = '';
        this.duree = 0;
        this.enLecture = false;
        this.peutReculer = false;
        this.peutAvancer = false;
        this.peutChercher = false;
        this._piste = '';
        this._caler(0);
    }

    _lire() {
        if (!this._proxy.g_name_owner) {
            this._arreterVerification();
            this._vider();
            this.emit('change');
            return;
        }

        const infos = this._propriete('Metadata') ?? {};
        const piste = texte(infos['mpris:trackid']);
        const titre = texte(infos['xesam:title']);
        const nouvelle = piste !== this._piste || titre !== this.titre;
        const position = nouvelle ? 0 : this.position;

        this.titre = titre;
        this.artiste = liste(infos['xesam:artist']) || liste(infos['xesam:albumArtist']);
        this.album = texte(infos['xesam:album']);
        // Les anciennes versions de Spotify donnent une adresse qui ne répond plus.
        this.image = texte(infos['mpris:artUrl'])
            .replace('https://open.spotify.com/image/', 'https://i.scdn.co/image/');
        this.duree = Number(infos['mpris:length'] ?? 0);
        this.enLecture = this._propriete('PlaybackStatus') === 'Playing';
        this.peutReculer = this._propriete('CanGoPrevious') ?? true;
        this.peutAvancer = this._propriete('CanGoNext') ?? true;
        this.peutChercher = this.duree > 0 && (this._propriete('CanSeek') ?? true);
        this._piste = piste;
        this._caler(position);
        if (nouvelle)
            this._arreterVerification();

        this.emit('change');
        this.actualiserPosition().catch(e => this._signaler(e));
    }

    _propriete(nom) {
        return this._proxy.get_cached_property(nom)?.recursiveUnpack() ?? null;
    }

    _caler(position) {
        this._reperePosition = position;
        this._repereHeure = GLib.get_monotonic_time();
    }

    // Renvoie null si la réponse n'est pas utilisable.
    async _lirePosition() {
        const reponse = await this._appeler('org.freedesktop.DBus.Properties', 'Get',
            new GLib.Variant('(ss)', [INTERFACE, 'Position']));
        const position = Number(reponse.recursiveUnpack()[0]);
        // Certains lecteurs répondent toujours 0 : on garde alors notre calcul.
        return position === 0 && this.enLecture ? null : position;
    }

    async _verifierSaut(piste) {
        const position = await this._lirePosition();
        if (position === null || piste !== this._piste)
            return;
        const ecart = this.position - position;
        if (Math.abs(ecart) > ECART_MAX)
            this._sauter(ecart);
    }

    _sauter(decalage) {
        this._commande('Seek', new GLib.Variant('(x)', [Math.round(decalage)]));
    }

    _arreterVerification() {
        if (this._verification)
            GLib.source_remove(this._verification);
        this._verification = 0;
    }

    _commande(methode, parametres = null) {
        this._appeler(INTERFACE, methode, parametres).catch(e => this._signaler(e));
    }

    _appeler(interfaceDBus, methode, parametres = null) {
        return new Promise((resolve, reject) => {
            Gio.DBus.session.call(this.bus, CHEMIN, interfaceDBus, methode, parametres, null,
                Gio.DBusCallFlags.NO_AUTO_START, 5000, this._annuler, (bus, resultat) => {
                    try {
                        resolve(bus.call_finish(resultat));
                    } catch (e) {
                        reject(e);
                    }
                });
        });
    }

    _signaler(erreur) {
        // Le lecteur peut se fermer pendant une question : ce n'est pas une erreur.
        if (!this._annuler.is_cancelled() && this._proxy?.g_name_owner)
            console.warn(`Dynamic Island : ${this.bus} : ${erreur.message}`);
    }
}

function texte(valeur) {
    return typeof valeur === 'string' ? valeur : '';
}

function liste(valeur) {
    return Array.isArray(valeur) ? valeur.filter(v => v).join(', ') : texte(valeur);
}
