// Les fichiers à envoyer : choisis dans la fenêtre de Fichiers, ou copiés avec Ctrl + C.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

Gio._promisify(Gio.File.prototype, 'query_info_async');

const PORTAIL = 'org.freedesktop.portal.Desktop';
const LISTE = 'text/uri-list';

export function taille(octets) {
    const unites = ['o', 'ko', 'Mo', 'Go', 'To'];
    let i = 0;
    while (octets >= 1000 && i < unites.length - 1) {
        octets /= 1000;
        i++;
    }
    return `${octets.toLocaleString('fr-FR', {maximumFractionDigits: i > 1 && octets < 100 ? 1 : 0})} ${unites[i]}`;
}

// Renvoie {fichiers: [{uri, nom, taille}], dossiers} : LocalSend n'envoie que des fichiers.
export async function decrire(uris) {
    const infos = await Promise.all(uris.map(async uri => {
        try {
            const info = await Gio.File.new_for_uri(uri).query_info_async(
                'standard::display-name,standard::size,standard::type',
                Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, null);
            return {uri, nom: info.get_display_name(), taille: info.get_size(), type: info.get_file_type()};
        } catch {
            return null;
        }
    }));
    return {
        fichiers: infos.filter(i => i?.type === Gio.FileType.REGULAR),
        dossiers: infos.filter(i => i?.type === Gio.FileType.DIRECTORY).length,
    };
}

export function fichiersCopies() {
    const presse = St.Clipboard.get_default();
    const type = St.ClipboardType.CLIPBOARD;
    if (!presse.get_mimetypes(type).includes(LISTE))
        return Promise.resolve([]);
    return new Promise(resolve => presse.get_content(type, LISTE, (_p, octets) => {
        const texte = new TextDecoder().decode(octets?.toArray() ?? new Uint8Array());
        resolve(texte.split(/\r?\n/).filter(ligne => ligne && !ligne.startsWith('#')));
    }));
}

// La fenêtre de choix de GNOME.
export class Choix {
    constructor(titre, surChoix) {
        this._bus = Gio.DBus.session;
        this._titre = titre;
        this._surChoix = surChoix;
        const jeton = `airdrop${GLib.random_int()}`;
        const client = this._bus.get_unique_name().slice(1).replaceAll('.', '_');
        this._demande = `/org/freedesktop/portal/desktop/request/${client}/${jeton}`;
        this._ecoute = this._bus.signal_subscribe(PORTAIL, 'org.freedesktop.portal.Request', 'Response',
            this._demande, null, Gio.DBusSignalFlags.NONE, (_b, _e, _c, _i, _s, reponse) => {
                const [code, resultats] = reponse.recursiveUnpack();
                // 1 : fermée sans choisir.
                if (code > 1)
                    Main.notifyError('Impossible de choisir des fichiers', 'La fenêtre de Fichiers ne s’est pas ouverte.');
                this._finir(code === 0 ? resultats.uris ?? [] : []);
            });
        // Demandée par GNOME et non par une appli, la fenêtre s'ouvrirait derrière les autres.
        this._fenetre = global.display.connect('window-demands-attention', (_d, fenetre) => {
            if (fenetre.title === titre)
                Main.activateWindow(fenetre);
        });
        this._bus.call(PORTAIL, '/org/freedesktop/portal/desktop', 'org.freedesktop.portal.FileChooser', 'OpenFile',
            new GLib.Variant('(ssa{sv})', ['', titre, {
                handle_token: new GLib.Variant('s', jeton),
                multiple: new GLib.Variant('b', true),
                accept_label: new GLib.Variant('s', 'Choisir'),
            }]), null, Gio.DBusCallFlags.NONE, -1, null, (bus, resultat) => {
                try {
                    bus.call_finish(resultat);
                } catch (e) {
                    if (this._ecoute)
                        Main.notifyError('Impossible de choisir des fichiers', e.message);
                    this._finir([]);
                }
            });
    }

    _finir(uris) {
        if (!this._ecoute)
            return;
        this._oublier();
        this._surChoix(uris);
    }

    _oublier() {
        this._bus.signal_unsubscribe(this._ecoute);
        global.display.disconnect(this._fenetre);
        this._ecoute = 0;
    }

    fermer() {
        if (!this._ecoute)
            return;
        this._oublier();
        this._bus.call(PORTAIL, this._demande, 'org.freedesktop.portal.Request', 'Close', null, null,
            Gio.DBusCallFlags.NONE, -1, null, null);
    }
}

export function montrerDansFichiers(uris) {
    Gio.DBus.session.call('org.freedesktop.FileManager1', '/org/freedesktop/FileManager1', 'org.freedesktop.FileManager1',
        'ShowItems', new GLib.Variant('(ass)', [uris, '']), null, Gio.DBusCallFlags.NONE, -1, null, (bus, resultat) => {
            try {
                bus.call_finish(resultat);
            } catch (e) {
                Main.notifyError('Impossible d’ouvrir Fichiers', e.message);
            }
        });
}
