// Lance des commandes sans bloquer GNOME.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

const enCours = new Set();

// Renvoie {code, sortie, erreur}. Une commande trop longue est coupée après delai secondes.
export async function executer(argv, variables = {}, delai = 30) {
    const lanceur = new Gio.SubprocessLauncher({
        flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE,
    });
    for (const [nom, valeur] of Object.entries(variables))
        lanceur.setenv(nom, valeur, true);
    let processus;
    try {
        processus = lanceur.spawnv(argv);
    } catch (e) {
        return {code: -1, sortie: '', erreur: e.message};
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
        const code = processus.get_if_exited() ? processus.get_exit_status() : -1;
        return {code, sortie: sortie ?? '', erreur: (erreur ?? '').trim()};
    } catch {
        processus.force_exit();
        return {code: -1, sortie: '', erreur: `${argv[0]} ne répond pas.`};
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
