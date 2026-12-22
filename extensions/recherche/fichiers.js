// Parle à fichiers.py, qui tourne à part pour ne jamais ralentir GNOME.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export class Fichiers {
    constructor(script, reglages) {
        this._script = script;
        this._reglages = reglages;
        this._numero = 0;
        this._programme = null;
    }

    // recevoir({fichiers, projets, pret}) : appelée à chaque réponse à la dernière demande.
    ouvrir(recevoir) {
        this.fermer();
        const annulation = new Gio.Cancellable();
        try {
            this._programme = Gio.Subprocess.new(
                ['python3', '-I', this._script, ...this._reglages.get_strv('dossiers-ignores')],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
        } catch (e) {
            logError(e, 'Recherche');
            return;
        }
        this._annulation = annulation;
        this._ecouter(this._programme, recevoir, annulation).catch(e => {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                logError(e, 'Recherche');
        });
    }

    // Renvoie faux si le programme ne peut pas répondre.
    demander(texte) {
        this._numero++;
        const demande = `${JSON.stringify({n: this._numero, texte})}\n`;
        try {
            // Une ligne tient toujours dans le tuyau : l'écriture n'attend pas.
            this._programme.get_stdin_pipe().write_all(new TextEncoder().encode(demande), null);
            return true;
        } catch {
            return false;
        }
    }

    // Le programme finit d'enregistrer ce qu'il a trouvé, puis s'arrête de lui-même.
    fermer() {
        this._annulation?.cancel();
        this._annulation = null;
        this._programme?.get_stdin_pipe().close_async(GLib.PRIORITY_DEFAULT, null, null);
        this._ancien = this._programme ?? this._ancien;
        this._programme = null;
    }

    destroy() {
        this.fermer();
        this._ancien?.force_exit();
        this._ancien = null;
    }

    async _ecouter(programme, recevoir, annulation) {
        const sortie = new Gio.DataInputStream({base_stream: programme.get_stdout_pipe()});
        for (;;) {
            const ligne = await new Promise((resoudre, rejeter) =>
                sortie.read_line_async(GLib.PRIORITY_DEFAULT, annulation, (flux, resultat) => {
                    try {
                        resoudre(flux.read_line_finish_utf8(resultat)[0]);
                    } catch (e) {
                        rejeter(e);
                    }
                }));
            if (ligne === null) {
                recevoir({fichiers: [], projets: [], pret: true});
                return;
            }
            const reponse = JSON.parse(ligne);
            if (reponse.n === this._numero)
                recevoir(reponse);
        }
    }
}
