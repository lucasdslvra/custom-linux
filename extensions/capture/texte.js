// Lit le texte d'une image avec Tesseract, sur le PC, sans rien envoyer sur Internet.
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_async');

const PIXELS_MAX = 10 * 1000 * 1000;

export class TesseractAbsent extends Error {}

export async function lireTexte(pixbuf, langues, annulable) {
    const tesseract = GLib.find_program_in_path('tesseract');
    if (!tesseract)
        throw new TesseractAbsent();
    const [disponibles, octets] = await Promise.all([
        lancer([tesseract, '--list-langs'], null, annulable),
        enImage(agrandir(pixbuf), annulable),
    ]);
    const installees = disponibles.split('\n').map(l => l.trim());
    const choisies = langues.filter(l => installees.includes(l));
    const options = choisies.length ? ['-l', choisies.join('+')] : [];

    const lire = async mode => nettoyer(
        await lancer([tesseract, 'stdin', 'stdout', ...options, '--psm', mode], octets, annulable));
    // 3 reconnaît les colonnes et les paragraphes. Il peut manquer un mot isolé, que 6 trouve.
    return await lire('3') || lire('6');
}

// Les petites lettres sont bien mieux lues en double taille.
function agrandir(pixbuf) {
    const {width, height} = pixbuf;
    return width * height * 4 > PIXELS_MAX
        ? pixbuf
        : pixbuf.scale_simple(width * 2, height * 2, GdkPixbuf.InterpType.BILINEAR);
}

function enImage(pixbuf, annulable) {
    const flux = Gio.MemoryOutputStream.new_resizable();
    return new Promise((ok, echec) => {
        pixbuf.save_to_streamv_async(flux, 'png', ['compression'], ['1'], annulable, (_p, resultat) => {
            try {
                GdkPixbuf.Pixbuf.save_to_stream_finish(resultat);
                flux.close(null);
                ok(flux.steal_as_bytes());
            } catch (e) {
                echec(e);
            }
        });
    });
}

async function lancer(commande, entree, annulable) {
    const {STDIN_PIPE, STDOUT_PIPE, STDERR_PIPE, NONE} = Gio.SubprocessFlags;
    // Demander une entrée sans rien lui donner fait planter GNOME.
    const lanceur = new Gio.SubprocessLauncher({flags: STDOUT_PIPE | STDERR_PIPE | (entree ? STDIN_PIPE : NONE)});
    lanceur.setenv('OMP_THREAD_LIMIT', '1', true);
    const processus = lanceur.spawnv(commande);
    try {
        const [sortie, erreurs] = await processus.communicate_async(entree, annulable);
        const texte = octets => new TextDecoder().decode(octets.toArray());
        if (!processus.get_successful())
            throw new Error(texte(erreurs).trim() || 'Tesseract s’est arrêté.');
        return texte(sortie);
    } catch (e) {
        processus.force_exit();
        throw e;
    }
}

function nettoyer(texte) {
    return texte.replaceAll('\f', '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
}
