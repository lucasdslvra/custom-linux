// Trouve les appareils où LocalSend est ouvert.
// Ce PC s'annonce sur le réseau, chaque appareil répond à son petit serveur, puis est vérifié en retour.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GLibUnix from 'gi://GLibUnix';

import {empreinte, enOctets, enTexte, executer, Liaison} from './reseau.js';

export const PORT = 53317;
const GROUPE = '224.0.0.167';
const PERIODE = 3;
// Sans nouvelles pendant ce temps, l'appareil est rappelé.
const SILENCE = 7000;
const DELAI = 2000;
const SIMULTANES = 48;
// Réseaux internes au PC : aucun téléphone n'y est.
const INTERNES = /^(lo|docker|podman|br-|virbr|veth|vnet|cni|flannel|tun|tap|wg|tailscale|zt)/;

export const propre = (texte, longueur) => String(texte ?? '').replace(/\p{C}/gu, ' ').trim().slice(0, longueur);

async function adresses() {
    try {
        const cartes = JSON.parse(await executer(['ip', '-j', '-4', 'address', 'show', 'up']));
        return cartes.filter(c => !INTERNES.test(c.ifname))
            .flatMap(c => c.addr_info.filter(a => a.scope === 'global').map(a => ({carte: c.ifname, ip: a.local})));
    } catch (e) {
        printerr(`Cartes réseau illisibles : ${e.message}`);
        return [];
    }
}

export class Decouverte {
    // surChangement(appareils), surBalayage(enCours)
    constructor(certificat, infos, surChangement, surBalayage) {
        this._certificat = certificat;
        this._infos = infos;
        this._surChangement = surChangement;
        this._surBalayage = surBalayage;
        this._appareils = new Map();
        this._appels = new Set();
        this._minuterie = this._oreille = this._attente = 0;
    }

    trouver(id) {
        return this._appareils.get(id);
    }

    demarrer() {
        if (this._minuterie)
            return;
        // Ceux de la dernière ouverture ont pu partir depuis.
        if (this._appareils.size) {
            this._appareils.clear();
            this._prevenir();
        }
        this._annoncer();
        this._minuterie = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, PERIODE, () => {
            this._annoncer();
            this._verifier();
            return GLib.SOURCE_CONTINUE;
        });
    }

    arreter() {
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = 0;
    }

    // Reste à l'écoute des appareils qui ouvrent LocalSend, et leur répond : ce PC apparaît alors chez eux.
    ecouter() {
        if (this._reseau)
            return;
        this._reseau = Gio.NetworkMonitor.get_default();
        // Changer de Wi-Fi fait perdre l'abonnement au groupe.
        this._changement = this._reseau.connect('network-changed', () => {
            if (this._attente)
                GLib.source_remove(this._attente);
            this._attente = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 2, () => {
                this._attente = 0;
                this._abonner();
                return GLib.SOURCE_REMOVE;
            });
        });
        this._abonner();
    }

    neplusEcouter() {
        if (!this._reseau)
            return;
        this._reseau.disconnect(this._changement);
        this._reseau = null;
        if (this._attente)
            GLib.source_remove(this._attente);
        this._attente = 0;
        this._fermerOreille();
    }

    _fermerOreille() {
        if (this._oreille)
            GLib.source_remove(this._oreille);
        this._oreille = 0;
        this._prise?.close();
        this._prise = null;
    }

    async _abonner() {
        const cartes = await adresses();
        if (!this._reseau)
            return;
        this._fermerOreille();
        try {
            this._prise = Gio.Socket.new(Gio.SocketFamily.IPV4, Gio.SocketType.DATAGRAM, Gio.SocketProtocol.UDP);
            this._prise.blocking = false;
            // Le port est partagé avec l'appli LocalSend, si elle est aussi ouverte sur ce PC.
            this._prise.bind(Gio.InetSocketAddress.new_from_string('0.0.0.0', PORT), true);
            for (const carte of new Set(cartes.map(c => c.carte)))
                this._prise.join_multicast_group(Gio.InetAddress.new_from_string(GROUPE), false, carte);
            this._oreille = GLibUnix.fd_add_full(GLib.PRIORITY_DEFAULT, this._prise.get_fd(), GLib.IOCondition.IN, () => {
                this._entendre();
                return GLib.SOURCE_CONTINUE;
            });
        } catch (e) {
            printerr(`Écoute impossible : ${e.message}`);
        }
        this._annoncer();
    }

    _entendre() {
        try {
            const [octets, adresse] = this._prise.receive_bytes_from(4096, 0, null);
            const {fingerprint, port, protocol} = JSON.parse(enTexte(octets.toArray()));
            if (fingerprint !== this._infos.fingerprint && Number.isInteger(port) && port > 0 && port < 65536) {
                this._appeler({
                    ip: adresse.get_address().to_string(), port, protocole: protocol === 'http' ? 'http' : 'https',
                });
            }
        } catch {
            // Paquet illisible.
        }
    }

    async _annoncer() {
        const cible = Gio.InetSocketAddress.new_from_string(GROUPE, PORT);
        const annonce = enOctets(JSON.stringify({...this._infos, announce: true}));
        for (const {ip} of await adresses()) {
            try {
                const prise = Gio.Socket.new(Gio.SocketFamily.IPV4, Gio.SocketType.DATAGRAM, Gio.SocketProtocol.UDP);
                // L'adresse choisit la carte réseau : Wi-Fi et câble reçoivent chacun l'annonce.
                prise.bind(Gio.InetSocketAddress.new_from_string(ip, 0), false);
                prise.send_to(cible, annonce, null);
                prise.close();
            } catch (e) {
                printerr(`Annonce impossible depuis ${ip} : ${e.message}`);
            }
        }
    }

    // Un appareil s'est présenté. Ce qu'il dit n'est pas prouvé : on le rappelle avant de le montrer.
    repondu(ip, {fingerprint, port, protocol}) {
        const connu = this._appareils.get(fingerprint);
        if (connu && connu.ip === ip && connu.port === port) {
            connu.vu = Date.now();
            return;
        }
        if (Number.isInteger(port) && port > 0 && port < 65536)
            this._appeler({ip, port, protocole: protocol === 'http' ? 'http' : 'https'});
    }

    _verifier() {
        for (const appareil of this._appareils.values()) {
            if (Date.now() - appareil.vu < SILENCE)
                continue;
            this._appeler(appareil).then(id => {
                if (id === appareil.id || this._appareils.get(appareil.id) !== appareil || Date.now() - appareil.vu < SILENCE)
                    return;
                this._appareils.delete(appareil.id);
                this._prevenir();
            });
        }
    }

    // Renvoie l'identité de l'appareil qui a répondu.
    async _appeler(adresse) {
        const {ip, port, protocole} = adresse;
        const cle = `${ip}:${port}`;
        if (this._appels.has(cle))
            return adresse.id;
        this._appels.add(cle);
        const liaison = new Liaison(this._certificat, adresse);
        const annuler = new Gio.Cancellable();
        const minuterie = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DELAI, () => {
            annuler.cancel();
            return GLib.SOURCE_CONTINUE;
        });
        try {
            const {code, corps} = await liaison.poster('register', this._infos, {}, annuler);
            const id = protocole === 'https' ? liaison.empreinte : propre(corps?.fingerprint, 128);
            if (code !== 200 || !corps || !id || id === empreinte(this._certificat))
                return null;
            const ancien = this._appareils.get(id);
            const appareil = {
                id, ip, port, protocole, vu: Date.now(),
                nom: propre(corps.alias, 60) || ip,
                modele: propre(corps.deviceModel, 40),
                mobile: corps.deviceType === 'mobile',
            };
            this._appareils.set(id, appareil);
            if (!ancien || ancien.nom !== appareil.nom || ancien.modele !== appareil.modele)
                this._prevenir();
            return id;
        } catch {
            return null;
        } finally {
            GLib.source_remove(minuterie);
            liaison.fermer();
            this._appels.delete(cle);
        }
    }

    _prevenir() {
        this._surChangement([...this._appareils.values()]
            .map(({id, nom, modele, mobile, protocole}) => ({id, nom, modele, mobile, chiffre: protocole === 'https'})));
    }

    // Certains réseaux Wi-Fi bloquent les annonces : on essaie alors chaque adresse voisine.
    async balayer() {
        if (this._balaye)
            return;
        this._balaye = true;
        this._surBalayage(true);
        const cibles = (await adresses()).flatMap(({ip}) => {
            const debut = ip.slice(0, ip.lastIndexOf('.'));
            return Array.from({length: 254}, (_, i) => `${debut}.${i + 1}`).filter(voisin => voisin !== ip);
        });
        await Promise.all(Array.from({length: SIMULTANES}, async () => {
            while (cibles.length)
                await this._appeler({ip: cibles.shift(), port: PORT, protocole: 'https'});
        }));
        this._balaye = false;
        this._surBalayage(false);
    }
}
