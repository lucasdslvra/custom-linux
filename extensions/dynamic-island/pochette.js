// Télécharge la pochette et en tire deux images, la grande et la petite, et la couleur des ondes.
// Émet « change » quand elles sont prêtes.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup';

import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

// Dossier en mémoire, vidé par le système à la fermeture de session.
const DOSSIER = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'custom-linux-dynamic-island']);

export class Pochette extends EventEmitter {
    constructor(musique) {
        super();
        this.images = null;
        this._url = '';
        this._musique = musique;
        this._http = new Soup.Session({timeout: 15});
        GLib.mkdir_with_parents(DOSSIER, 0o700);
        musique.connectObject('change', () => this._suivre(), this);
        this._suivre();
    }

    destroy() {
        this._musique.disconnectObject(this);
        this._annuler?.cancel();
        this._http.abort();
        this._effacer(this.images);
        this.images = null;
    }

    _suivre() {
        const url = this._musique.image;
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
            console.warn(`Dynamic Island : pochette illisible (${e.message})`);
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
        if (images) {
            GLib.unlink(images.grande);
            GLib.unlink(images.petite);
        }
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
    return {
        grande: enregistrer(source.scale_simple(144, 144, lisse), 'grande'),
        petite: enregistrer(source.scale_simple(36, 36, lisse), 'petite'),
        couleur: couleurVive(source.scale_simple(6, 6, lisse)),
    };
}

// Les images de podcast ou de vidéo ne sont pas toujours carrées.
function carre(image) {
    const cote = Math.min(image.width, image.height);
    return image.new_subpixbuf((image.width - cote) >> 1, (image.height - cote) >> 1, cote, cote);
}

// La couleur la plus vive de la pochette, éclaircie pour rester lisible sur le noir.
function couleurVive(image) {
    const octets = image.get_pixels();
    let choisie = [255, 255, 255];
    let meilleure = 40;
    for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
            const debut = y * image.rowstride + x * image.n_channels;
            const pixel = [...octets.slice(debut, debut + 3)];
            const ecart = Math.max(...pixel) - Math.min(...pixel);
            if (ecart > meilleure) {
                meilleure = ecart;
                choisie = pixel;
            }
        }
    }
    const force = 235 / Math.max(...choisie);
    const claire = choisie.map(v => Math.round(Math.min(255, 50 + v * force * 0.8)));
    return `rgb(${claire.join(', ')})`;
}
