// Lecture des petits fichiers de /proc et /sys, et mise en forme des valeurs.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'query_filesystem_info_async');

const decodeur = new TextDecoder();

// Contenu du fichier, ou null s'il n'existe pas ou si le capteur ne répond pas.
export async function lire(chemin) {
    try {
        const [octets] = await Gio.File.new_for_path(chemin).load_contents_async(null);
        return decodeur.decode(octets).trim();
    } catch {
        return null;
    }
}

export async function lireNombre(chemin) {
    const texte = chemin ? await lire(chemin) : null;
    const nombre = texte ? Number(texte) : NaN;
    return Number.isFinite(nombre) ? nombre : null;
}

export function lister(dossier) {
    let dir;
    try {
        dir = GLib.Dir.open(dossier, 0);
    } catch {
        return [];
    }
    const noms = [];
    for (let nom = dir.read_name(); nom !== null; nom = dir.read_name())
        noms.push(nom);
    dir.close();
    return noms.sort((a, b) => a.localeCompare(b, 'en', {numeric: true}));
}

export function existe(chemin) {
    return GLib.file_test(chemin, GLib.FileTest.EXISTS);
}

// Chemin réel, une fois tous les liens symboliques suivis.
export function reel(chemin) {
    let resultat = '/';
    for (const partie of chemin.split('/').filter(p => p)) {
        const suivant = GLib.build_filenamev([resultat, partie]);
        try {
            const cible = GLib.file_read_link(suivant);
            resultat = reel(GLib.canonicalize_filename(cible, resultat));
        } catch {
            resultat = suivant;
        }
    }
    return resultat;
}

export function nombre(valeur, decimales = 0) {
    return valeur.toFixed(decimales).replace('.', ',');
}

function echelle(valeur, base, unites) {
    let i = 0;
    while (valeur >= base && i < unites.length - 1) {
        valeur /= base;
        i++;
    }
    return `${nombre(valeur, i >= 2 && valeur < 100 ? 1 : 0)} ${unites[i]}`;
}

export const pourcent = v => `${nombre(v)} %`;
export const degres = v => `${nombre(v)} °C`;
export const debit = v => echelle(v, 1000, ['o/s', 'Ko/s', 'Mo/s', 'Go/s']);
export const taille = v => echelle(v, 1000, ['o', 'Ko', 'Mo', 'Go', 'To']);
// La mémoire se compte en puissances de 2 : 16 Go affichés pour une barrette de 16 Go.
export const memoire = v => echelle(v, 1024, ['o', 'Ko', 'Mo', 'Go', 'To']);
export const frequence = mhz => mhz >= 1000 ? `${nombre(mhz / 1000, 1)} GHz` : `${nombre(mhz)} MHz`;

export function duree(heures) {
    const minutes = Math.round(heures * 60);
    const h = Math.floor(minutes / 60);
    return h ? `${h} h ${String(minutes % 60).padStart(2, '0')}` : `${minutes} min`;
}
