// Lance des commandes et lit des fichiers sans bloquer GNOME.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');
Gio._promisify(Gio.File.prototype, 'load_contents_async');

const enCours = new Set();

// Renvoie {ok, sortie, erreur}. Une commande trop longue est coupée après delai secondes.
export async function executer(argv, delai = 10) {
    let processus;
    try {
        processus = Gio.Subprocess.new(argv,
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    } catch (e) {
        return {ok: false, sortie: '', erreur: e.message};
    }
    const annuler = new Gio.Cancellable();
    enCours.add(annuler);
    let minuterie = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, delai, () => {
        minuterie = 0;
        annuler.cancel();
        return GLib.SOURCE_REMOVE;
    });
    try {
        const [sortie, erreur] = await processus.communicate_utf8_async(null, annuler);
        return {ok: processus.get_successful(), sortie: sortie ?? '', erreur: (erreur ?? '').trim()};
    } catch {
        processus.force_exit();
        return {ok: false, sortie: '', erreur: `${argv[0]} ne répond pas.`};
    } finally {
        enCours.delete(annuler);
        if (minuterie)
            GLib.source_remove(minuterie);
    }
}

export function toutAnnuler() {
    for (const annuler of [...enCours])
        annuler.cancel();
}

export async function lire(chemin) {
    try {
        const [octets] = await Gio.File.new_for_path(chemin).load_contents_async(null);
        return new TextDecoder().decode(octets);
    } catch {
        return null;
    }
}

export function lien(chemin) {
    try {
        return GLib.file_read_link(chemin);
    } catch {
        return null;
    }
}

export function duree(secondes) {
    const minutes = Math.floor(secondes / 60);
    if (minutes < 1)
        return 'à l’instant';
    if (minutes < 60)
        return `depuis ${minutes} min`;
    if (minutes < 48 * 60)
        return `depuis ${Math.floor(minutes / 60)} h`;
    return `depuis ${Math.floor(minutes / 1440)} jours`;
}
