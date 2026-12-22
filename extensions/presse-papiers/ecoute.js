// Surveille le presse-papiers et le remplit.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {lireImage} from './stockage.js';
import {estMarqueSecret, ressembleAUnSecret} from './secrets.js';

const PRESSE = St.ClipboardType.CLIPBOARD;
const TEXTES = ['text/plain;charset=utf-8', 'UTF8_STRING', 'text/plain', 'STRING'];
const IMAGES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'];
const FICHIERS = 'text/uri-list';
const TEXTE_MAX = 1000 * 1000;       // caractères
const IMAGE_MAX = 25 * 1024 * 1024;  // octets

export class Ecoute {
    constructor(historique, reglages) {
        this._historique = historique;
        this._reglages = reglages;
        this._presse = St.Clipboard.get_default();
        this._numero = 0;
        this._attente = 0;
        this._copie = null;
        this._selection = global.display.get_selection();
        this._signal = this._selection.connect('owner-changed', (_s, type, source) => {
            if (type === Meta.SelectionType.SELECTION_CLIPBOARD && !this._nous)
                this._noter(source);
        });
    }

    destroy() {
        this._numero++;
        this._selection.disconnect(this._signal);
        if (this._attente)
            GLib.source_remove(this._attente);
    }

    // Remet un élément dans le presse-papiers.
    async ecrire(element) {
        const numero = ++this._numero;
        let type = element.type, octets;
        if (element.genre === 'image') {
            octets = await lireImage(element.image);
            // Autre chose a été copié pendant la lecture.
            if (numero !== this._numero)
                return;
        } else {
            type = element.genre === 'fichiers' ? FICHIERS : TEXTES[0];
            octets = new GLib.Bytes(new TextEncoder().encode(element.texte));
        }
        this._nous = true;
        try {
            this._presse.set_content(PRESSE, type, octets);
        } finally {
            this._nous = false;
        }
        this._historique.remonter(element);
    }

    // On note tout de suite qui copie, puis on lit une fois les changements terminés.
    _noter(source) {
        if (!source) {
            this._quitte = true;
        } else if (!(this._quitte && source instanceof Meta.SelectionSourceMemory)) {
            this._quitte = false;
            this._numero++;
            const interne = source instanceof Meta.SelectionSourceMemory;
            const fenetre = global.display.focus_window;
            const appli = fenetre && Shell.WindowTracker.get_default().get_window_app(fenetre);
            this._copie = {
                types: source.get_mimetypes(),
                date: Date.now(),
                interne,
                appli: interne ? '' : appli?.get_name() ?? '',
                identite: interne ? '' : `${appli?.get_id()} ${appli?.get_name()} ${fenetre?.get_wm_class()}`.toLowerCase(),
            };
        }
        // Sinon, l'appli vient de se fermer et GNOME remet sa dernière copie : on l'a déjà vue,
        // et un mot de passe y aurait perdu sa marque.
        this._attente ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
            this._attente = 0;
            this._quitte = false;
            const copie = this._copie;
            this._copie = null;
            if (copie)
                this._lire(copie).catch(e => logError(e, 'Presse-papiers'));
            return GLib.SOURCE_REMOVE;
        });
    }

    async _lire({types, date, interne, appli, identite}) {
        if (this._reglages.get_boolean('pause') || estMarqueSecret(types))
            return;
        if (this._reglages.get_strv('applis-exclues').some(nom => nom && identite.includes(nom.toLowerCase())))
            return;

        const numero = this._numero;
        const perime = () => numero !== this._numero;
        const image = IMAGES.find(t => types.includes(t));
        const base = {date, appli};

        // Le gestionnaire de fichiers donne aussi les chemins en texte : les fichiers passent avant.
        if (types.includes(FICHIERS) && !image) {
            const texte = await this._texte(FICHIERS);
            if (perime())
                return;
            const adresses = (texte ?? '').split(/\r?\n/).filter(l => l && !l.startsWith('#'));
            if (adresses.length && adresses.every(a => a.startsWith('file://'))) {
                const liste = `${adresses.join('\r\n')}\r\n`;
                await this._historique.ajouter({...base, genre: 'fichiers', texte: liste, empreinte: empreinte(liste)});
                return;
            }
        }

        // Un tableur donne du texte et une image : le texte passe avant.
        const type = TEXTES.find(t => types.includes(t));
        if (type) {
            const texte = await this._texte(type);
            if (perime() || texte === null)
                return;
            if (/^\0*$/.test(texte))
                this._historique.presseVide();
            else if (texte.trim() && texte.length <= TEXTE_MAX)
                await this._historique.ajouter({...base, genre: 'texte', texte, empreinte: empreinte(texte), secret: ressembleAUnSecret(texte)});
            return;
        }

        if (image) {
            const octets = await this._contenu(image);
            const poids = octets?.get_size() ?? 0;
            if (perime() || !poids || poids > IMAGE_MAX)
                return;
            await this._historique.ajouter({
                ...base, genre: 'image', type: image, poids, ...dimensions(image, octets),
                appli: interne ? 'Capture d’écran' : appli,
                empreinte: GLib.compute_checksum_for_bytes(GLib.ChecksumType.MD5, octets),
            }, octets);
        }
    }

    // GNOME libère le contenu dès la fin de l'appel : on en garde une copie tout de suite.
    _contenu(type) {
        return new Promise(ok => this._presse.get_content(PRESSE, type, (_p, octets) => {
            ok(octets ? new GLib.Bytes(octets.toArray()) : null);
        }));
    }

    async _texte(type) {
        const octets = await this._contenu(type);
        return octets ? new TextDecoder().decode(octets.toArray()) : null;
    }
}

function empreinte(texte) {
    return GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, texte, -1);
}

// Un PNG donne ses dimensions dans ses premiers octets. Les autres formats s'en passent.
function dimensions(type, octets) {
    if (type !== 'image/png' || octets.get_size() < 24)
        return {};
    const debut = new DataView(octets.toArray().slice(16, 24).buffer);
    return {largeur: debut.getUint32(0), hauteur: debut.getUint32(4)};
}
