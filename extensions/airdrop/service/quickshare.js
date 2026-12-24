// Quick Share, le partage d'Android et de Samsung.
// Avahi annonce ce PC et trouve les téléphones, le Bluetooth les réveille, quickshare.py transfère les fichiers.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {propre} from './decouverte.js';
import {dossierTelechargements} from './reception.js';
import {enTexte} from './reseau.js';

Gio._promisify(Gio.DBusConnection.prototype, 'call');

const SERVICE = '_FC9F5ED42C8A._tcp';
const AVAHI = 'org.freedesktop.Avahi';
const BLUEZ = 'org.bluez';
const ANNONCE = '/io/github/lucasdslvra/airdrop/annonce';
const RELANCE = 30;
const TELEPHONES = [1, 2, 5];

// Android ne se montre sur le réseau que s'il entend cette annonce Bluetooth.
const DEBUT_REVEIL = [0xfc, 0x12, 0x8e, 0x01, 0x42, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const INTERFACE_REVEIL = `<node><interface name="org.bluez.LEAdvertisement1">
    <method name="Release"/>
    <property name="Type" type="s" access="read"/>
    <property name="ServiceData" type="a{sv}" access="read"/>
</interface></node>`;

const auHasard = nombre => Array.from({length: nombre}, () => GLib.random_int_range(0, 256));
const enBase64 = octets => GLib.base64_encode(Uint8Array.from(octets))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function deBase64(texte) {
    const simple = texte.replace(/-/g, '+').replace(/_/g, '/');
    return GLib.base64_decode(simple.padEnd(Math.ceil(simple.length / 4) * 4, '='));
}

function ficheDuPc(nom) {
    let octets = new TextEncoder().encode(nom);
    if (octets.length > 200)
        octets = new TextEncoder().encode(nom.slice(0, 50));
    // Type 3 : ordinateur portable. Puis 16 octets réservés aux comptes Google, au hasard ici.
    return [3 << 1, ...auHasard(16), octets.length, ...octets];
}

// Renvoie null pour un appareil qui cache son nom.
function lireFiche(texte) {
    const octets = deBase64(texte);
    if (octets.length < 18 || octets[0] & 16)
        return null;
    const nom = propre(enTexte(octets.slice(18, 18 + octets[17])), 60);
    return nom && {nom, mobile: TELEPHONES.includes(octets[0] >> 1 & 7)};
}

export class QuickShare {
    constructor(nom, {surAppareils, surEnvoi, surReception, surAide, surFin, dejaPris}) {
        Object.assign(this, {_nom: nom, _surAppareils: surAppareils, _surEnvoi: surEnvoi,
            _surReception: surReception, _surAide: surAide, _surFin: surFin, _dejaPris: dejaPris});
        this._trouves = new Map();
        this._abonnements = [];
        this._visible = this._ferme = this._cherche = false;
        // Reste le même tant que le programme tourne, pour ne pas apparaître deux fois sur le téléphone.
        const lettres = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        const identifiant = auHasard(4).map(o => lettres.charCodeAt(o % lettres.length));
        this._instance = enBase64([0x23, ...identifiant, 0xfc, 0x9f, 0x5e, 0, 0]);
        this._fiche = enBase64(ficheDuPc(nom));
        this.recoit = false;
        this._refusee = false;
        this.envoie = null;
        try {
            this._bus = Gio.DBus.system;
        } catch (e) {
            // LocalSend marche sans.
            printerr(`Quick Share : ${e.message}`);
            this._avahi = false;
            this._aider();
            return;
        }
        // Avahi redémarré oublie tout.
        this._veille = Gio.bus_watch_name(Gio.BusType.SYSTEM, AVAHI, Gio.BusNameWatcherFlags.AUTO_START,
            () => {
                this._avahi = true;
                this._groupe = null;
                this._publier();
                if (this._cherche)
                    this._parcourir();
            },
            () => {
                this._avahi = false;
                this._groupe = null;
                this._oublier();
                this._aider();
            });
        this._demarrer();
    }

    get occupe() {
        return this.recoit || !!this.envoie;
    }

    get appareils() {
        return [...this._trouves.values()].map(({id, nom, mobile}) =>
            ({id, nom, mobile, modele: 'Quick Share', chiffre: true}));
    }

    // --- Le programme de transfert ---

    _demarrer() {
        const dossier = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
        this._port = null;
        try {
            this._processus = Gio.Subprocess.new(['python3', '-B', `${dossier}/quickshare.py`, this._nom],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
        } catch (e) {
            printerr(`Quick Share ne démarre pas : ${e.message}`);
            this._absent = true;
            this._aider();
            return;
        }
        this._ecouter();
    }

    async _ecouter() {
        const sortie = new Gio.DataInputStream({base_stream: this._processus.get_stdout_pipe()});
        try {
            for (;;) {
                const [ligne] = await sortie.read_line_async(GLib.PRIORITY_DEFAULT, null);
                if (ligne === null)
                    break;
                this._recevoir(JSON.parse(ligne));
            }
        } catch (e) {
            printerr(`Quick Share : ${e.message}`);
        }
        this._processus = null;
        this._port = null;
        if (this.envoie)
            this._recevoir({type: 'envoi', etat: 'echec', message: 'Envoi interrompu'});
        if (this.recoit)
            this._recevoir({type: 'reception', etat: 'echec', nom: this._de, message: 'Réception interrompue'});
        this._retirer();
        if (!this._ferme && !this._absent) {
            GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, RELANCE, () => {
                if (!this._ferme)
                    this._demarrer();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    _recevoir(message) {
        const {type, ...etat} = message;
        if (type === 'absent') {
            this._absent = true;
            this._aider();
        } else if (type === 'ecoute') {
            this._port = etat.port;
            this._transmettreRecevoir();
            this._publier();
        } else if (type === 'envoi' && this.envoie) {
            const appareil = this.envoie;
            if (etat.etat === 'fini' || etat.etat === 'echec')
                this.envoie = null;
            this._surEnvoi(appareil, etat);
        } else if (type === 'reception') {
            this._recevoirReception(etat);
        }
        if (!this.occupe)
            this._surFin();
    }

    _recevoirReception(etat) {
        const fini = etat.etat === 'recu' || etat.etat === 'echec';
        if (etat.etat === 'demande') {
            if (this._dejaPris()) {
                this._refusee = true;
                this.decider(false);
                return;
            }
            this.recoit = true;
            this._de = etat.nom;
        } else if (fini && this._refusee) {
            this._refusee = false;
            return;
        }
        if (fini)
            this.recoit = false;
        this._surReception(etat);
    }

    _dire(ordre) {
        try {
            this._processus?.get_stdin_pipe().write_all(`${JSON.stringify(ordre)}\n`, null);
        } catch (e) {
            printerr(`Quick Share : ${e.message}`);
        }
    }

    // Renvoie faux si cet appareil n'utilise pas Quick Share.
    envoyer(id, uris) {
        const appareil = this._trouves.get(id);
        if (!appareil)
            return false;
        this.envoie = appareil;
        if (this._processus)
            this._dire({type: 'envoyer', adresses: [appareil.ip], port: appareil.port, uris});
        else
            this._recevoir({type: 'envoi', etat: 'echec', message: 'Quick Share redémarre, réessaie'});
        return true;
    }

    annuler() {
        this._dire({type: 'annuler'});
    }

    decider(accord) {
        this._dire({type: 'decider', accord});
    }

    annulerReception() {
        this._dire({type: 'annulerReception'});
    }

    _transmettreRecevoir() {
        this._dire({type: 'recevoir', actif: this._visible, dossier: dossierTelechargements()});
    }

    recevoir(actif) {
        this._visible = actif;
        this._transmettreRecevoir();
        if (actif)
            this._publier();
        else
            this._retirer();
    }

    // L'extension est partie : le transfert en cours se termine sans elle.
    fermer() {
        this._ferme = true;
        this.arreter();
        this._visible = false;
        this._retirer();
        this._processus?.get_stdin_pipe().close(null);
    }

    // --- Réseau : Avahi ---

    async _appelerAvahi(chemin, interface_, methode, parametres, retour) {
        const reponse = await this._bus.call(AVAHI, chemin, `${AVAHI}.${interface_}`, methode, parametres,
            retour && new GLib.VariantType(retour), Gio.DBusCallFlags.NONE, 10000, null);
        return reponse.recursiveUnpack();
    }

    async _publier() {
        if (!this._avahi || !this._port || !this._visible || this._groupe)
            return;
        // Réservé tout de suite : une seconde demande peut arriver pendant les appels.
        const groupe = this._groupe = {};
        try {
            [groupe.chemin] = await this._appelerAvahi('/', 'Server', 'EntryGroupNew', null, '(o)');
            const texte = [new TextEncoder().encode(`n=${this._fiche}`)];
            await this._appelerAvahi(groupe.chemin, 'EntryGroup', 'AddService', new GLib.Variant('(iiussssqaay)',
                [-1, -1, 0, this._instance, SERVICE, '', '', this._port, texte]), null);
            await this._appelerAvahi(groupe.chemin, 'EntryGroup', 'Commit', null, null);
        } catch (e) {
            printerr(`Annonce Quick Share impossible : ${e.message}`);
            if (this._groupe === groupe)
                this._groupe = null;
        }
        // Éteint entre-temps.
        if (this._groupe !== groupe)
            this._liberer(groupe);
    }

    _retirer() {
        const groupe = this._groupe;
        this._groupe = null;
        this._liberer(groupe);
    }

    _liberer(groupe) {
        if (groupe?.chemin)
            this._appelerAvahi(groupe.chemin, 'EntryGroup', 'Free', null, null).catch(() => {});
    }

    chercher() {
        if (this._cherche || !this._bus)
            return;
        this._cherche = true;
        this._parcourir();
        this._reveiller();
        this._aider();
    }

    arreter() {
        this._cherche = false;
        this._oublier();
        this._rendormir();
    }

    async _parcourir() {
        this._oublier();
        if (!this._avahi)
            return;
        const recherche = this._recherche = {};
        // Abonné avant de lancer la recherche : les premières réponses arrivent aussitôt.
        for (const [signal, action] of [['ItemNew', p => this._resoudre(recherche, p)], ['ItemRemove', p => this._perdre(p)]]) {
            this._abonnements.push(this._bus.signal_subscribe(AVAHI, `${AVAHI}.ServiceBrowser`, signal, null, null,
                Gio.DBusSignalFlags.NONE, (_b, _e, _c, _i, _s, parametres) => action(parametres.recursiveUnpack())));
        }
        try {
            [recherche.chemin] = await this._appelerAvahi('/', 'Server', 'ServiceBrowserNew',
                new GLib.Variant('(iissu)', [-1, 0, SERVICE, '', 0]), '(o)');
        } catch (e) {
            printerr(`Recherche Quick Share impossible : ${e.message}`);
        }
        if (this._recherche !== recherche)
            this._finirRecherche(recherche);
    }

    async _resoudre(recherche, [carte, protocole, nom, type, domaine]) {
        if (type !== SERVICE || nom === this._instance)
            return;
        try {
            const reponse = await this._appelerAvahi('/', 'Server', 'ResolveService',
                new GLib.Variant('(iisssiu)', [carte, protocole, nom, type, domaine, 0, 0]), '(iissssisqaayu)');
            const [ip, port, textes] = [reponse[7], reponse[8], reponse[9]];
            const texte = textes.map(t => enTexte(Uint8Array.from(t))).find(t => t.startsWith('n='));
            const fiche = texte && lireFiche(texte.slice(2));
            if (!fiche || this._recherche !== recherche)
                return;
            const id = `quickshare:${nom}`;
            this._trouves.set(id, {id, ip, port, ...fiche});
            this._surAppareils();
        } catch (e) {
            printerr(`Appareil Quick Share illisible : ${e.message}`);
        }
    }

    _perdre([, , nom]) {
        if (this._trouves.delete(`quickshare:${nom}`))
            this._surAppareils();
    }

    _finirRecherche(recherche) {
        if (recherche?.chemin)
            this._appelerAvahi(recherche.chemin, 'ServiceBrowser', 'Free', null, null).catch(() => {});
    }

    _oublier() {
        this._finirRecherche(this._recherche);
        this._recherche = null;
        for (const abonnement of this._abonnements)
            this._bus.signal_unsubscribe(abonnement);
        this._abonnements = [];
        if (this._trouves.size) {
            this._trouves.clear();
            this._surAppareils();
        }
    }

    // --- Bluetooth ---

    async _reveiller() {
        const reveil = this._reveil = {};
        try {
            const [objets] = (await this._bus.call(BLUEZ, '/', 'org.freedesktop.DBus.ObjectManager', 'GetManagedObjects',
                null, new GLib.VariantType('(a{oa{sa{sv}}})'), Gio.DBusCallFlags.NONE, 5000, null)).recursiveUnpack();
            const carte = Object.entries(objets).find(([, o]) =>
                o['org.bluez.Adapter1']?.Powered && o['org.bluez.LEAdvertisingManager1'])?.[0];
            if (!carte)
                throw new Error('Bluetooth éteint');
            if (this._reveil !== reveil)
                return;
            const objet = Gio.DBusExportedObject.wrapJSObject(INTERFACE_REVEIL, {
                Type: 'broadcast',
                ServiceData: {'0000fe2c-0000-1000-8000-00805f9b34fb': new GLib.Variant('ay', [...DEBUT_REVEIL, ...auHasard(10)])},
                Release: () => {},
            });
            objet.export(this._bus, ANNONCE);
            Object.assign(reveil, {carte, objet});
            await this._bus.call(BLUEZ, carte, 'org.bluez.LEAdvertisingManager1', 'RegisterAdvertisement',
                new GLib.Variant('(oa{sv})', [ANNONCE, {}]), null, Gio.DBusCallFlags.NONE, 5000, null);
            this._bluetooth = true;
        } catch (e) {
            printerr(`Annonce Bluetooth impossible : ${e.message}`);
            this._bluetooth = false;
        }
        this._aider();
    }

    _rendormir() {
        const reveil = this._reveil;
        this._reveil = null;
        if (!reveil?.carte)
            return;
        reveil.objet.unexport();
        this._bus.call(BLUEZ, reveil.carte, 'org.bluez.LEAdvertisingManager1', 'UnregisterAdvertisement',
            new GLib.Variant('(o)', [ANNONCE]), null, Gio.DBusCallFlags.NONE, 5000, null).catch(() => {});
    }

    // Ce qui empêche Quick Share de marcher sur ce PC, ou rien.
    _aider() {
        let aide = '';
        if (this._absent)
            aide = 'Quick Share n’est pas installé : relance l’installation de l’extension.';
        else if (this._avahi === false)
            aide = 'Quick Share a besoin d’Avahi, qui ne tourne pas.';
        else if (this._cherche && this._bluetooth === false)
            aide = 'Allume le Bluetooth du PC pour trouver les téléphones avec Quick Share.';
        this._surAide(aide);
    }
}
