// Télécharge la pochette et en tire trois images : la grande, la petite pour la barre du haut
// et un fond très flou aux couleurs de l'album. Émet « change » quand elles sont prêtes.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup';

import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

// Dossier en mémoire, vidé par le système à la fermeture de session.
const DOSSIER = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'custom-linux-spotify']);

export class Pochette extends EventEmitter {
    constructor(lecteur) {
        super();
        this.images = null;
        this._url = '';
        this._lecteur = lecteur;
        this._http = new Soup.Session({timeout: 15});
        GLib.mkdir_with_parents(DOSSIER, 0o700);
        lecteur.connectObject('change', () => this._suivre(), this);
        this._suivre();
    }

    destroy() {
        this._lecteur.disconnectObject(this);
        this._annuler?.cancel();
        this._http.abort();
        this._effacer(this.images);
        this.images = null;
    }

    _suivre() {
        const url = this._lecteur.image;
        if (url === this._url)
            return;
        this._url = url;
        this._annuler?.cancel();
        this._annuler = new Gio.Cancellable();
        if (url)
            this._charger(url, this._annuler);
        else
            this._remplacer(null);
    }

    async _charger(url, annuler) {
        let images = null;
        try {
            const octets = await this._telecharger(url, annuler);
            if (annuler.is_cancelled())
                return;
            images = preparer(octets, GLib.compute_checksum_for_string(GLib.ChecksumType.SHA1, url, -1));
        } catch (e) {
            if (annuler.is_cancelled())
                return;
            console.warn(`Spotify : pochette illisible (${e.message})`);
            // Permet un nouvel essai au prochain changement (réseau coupé, par exemple).
            this._url = '';
        }
        this._remplacer(images);
    }

    _telecharger(url, annuler) {
        return new Promise((resolve, reject) => {
            if (!/^https?:/.test(url)) {
                Gio.File.new_for_uri(url).load_bytes_async(annuler, (fichier, resultat) => {
                    try {
                        resolve(fichier.load_bytes_finish(resultat)[0]);
                    } catch (e) {
                        reject(e);
                    }
                });
                return;
            }
            const message = Soup.Message.new('GET', url);
            this._http.send_and_read_async(message, GLib.PRIORITY_DEFAULT, annuler, (http, resultat) => {
                try {
                    const octets = http.send_and_read_finish(resultat);
                    if (message.status_code !== Soup.Status.OK)
                        throw new Error(`réponse ${message.status_code}`);
                    resolve(octets);
                } catch (e) {
                    reject(e);
                }
            });
        });
    }

    _remplacer(images) {
        const anciennes = this.images;
        this.images = images;
        this.emit('change');
        if (anciennes?.grande !== images?.grande)
            this._effacer(anciennes);
    }

    _effacer(images) {
        for (const chemin of Object.values(images ?? {}))
            GLib.unlink(chemin);
    }
}

function preparer(octets, nom) {
    const flux = Gio.MemoryInputStream.new_from_bytes(octets);
    const source = carre(GdkPixbuf.Pixbuf.new_from_stream(flux, null));
    const lisse = GdkPixbuf.InterpType.BILINEAR;
    const enregistrer = (image, type) => {
        const chemin = GLib.build_filenamev([DOSSIER, `${nom}-${type}.png`]);
        image.savev(chemin, 'png', [], []);
        return chemin;
    };
    // Réduire à quelques pixels puis agrandir en deux fois donne un flou très doux.
    const fond = source.scale_simple(4, 4, lisse).scale_simple(24, 24, lisse).scale_simple(400, 400, lisse);
    fond.saturate_and_pixelate(fond, 1.25, false);
    return {
        grande: enregistrer(source.scale_simple(192, 192, lisse), 'grande'),
        petite: enregistrer(source.scale_simple(36, 36, lisse), 'petite'),
        fond: enregistrer(fond, 'fond'),
    };
}

// Les images de podcast ou de vidéo ne sont pas toujours carrées.
function carre(image) {
    const cote = Math.min(image.width, image.height);
    return image.new_subpixbuf((image.width - cote) >> 1, (image.height - cote) >> 1, cote, cote);
}
