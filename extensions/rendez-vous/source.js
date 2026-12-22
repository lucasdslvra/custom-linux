// Lance agenda.js, le programme qui lit les calendriers, et garde la dernière liste reçue.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

const RELANCES = [5, 30, 300]; // secondes d'attente si le programme s'arrête tout seul
const PAUSE = 2 * 60 * 1000; // entre deux synchronisations demandées

export class Source extends EventEmitter {
    constructor(dossier) {
        super();
        this.evenements = [];
        this.comptes = false;
        this.erreur = null;
        this.pret = false;
        this._programme = dossier.get_child('agenda.js').get_path();
        this._essais = 0;
        this._demande = 0;
        this._lancer();
    }

    destroy() {
        this._detruite = true;
        if (this._relance)
            GLib.source_remove(this._relance);
        this._lecture?.cancel();
        // L'entrée fermée, le programme se termine de lui-même.
        this._entree?.close_async(GLib.PRIORITY_DEFAULT, null, null);
    }

    // Demande aux serveurs les derniers changements.
    actualiser() {
        if (!this._entree || Date.now() - this._demande < PAUSE)
            return;
        this._demande = Date.now();
        this._entree.write_all_async(new TextEncoder().encode('actualiser\n'), GLib.PRIORITY_DEFAULT, null,
            (flux, resultat) => {
                try {
                    flux.write_all_finish(resultat);
                } catch {
                    // Programme arrêté : il sera relancé.
                }
            });
    }

    _lancer() {
        let processus;
        try {
            processus = Gio.Subprocess.new(['gjs', '-m', this._programme],
                Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE);
        } catch (e) {
            logError(e, 'Prochain rendez-vous');
            this._recevoir({erreur: 'bibliotheque'});
            return;
        }
        this._entree = processus.get_stdin_pipe();
        this._lecture = new Gio.Cancellable();
        this._lire(new Gio.DataInputStream({base_stream: processus.get_stdout_pipe()}));
    }

    _lire(sortie) {
        sortie.read_line_async(GLib.PRIORITY_DEFAULT, this._lecture, (flux, resultat) => {
            if (this._detruite)
                return;
            let ligne = null;
            try {
                [ligne] = flux.read_line_finish_utf8(resultat);
                if (ligne !== null)
                    this._recevoir(JSON.parse(ligne));
            } catch (e) {
                logError(e, 'Prochain rendez-vous');
            }
            if (ligne !== null)
                this._lire(flux);
            else
                this._relancer();
        });
    }

    _recevoir({evenements = [], comptes = false, erreur = null}) {
        this.evenements = evenements;
        this.comptes = comptes;
        this.erreur = erreur;
        this.pret = true;
        if (!erreur)
            this._essais = 0;
        this.emit('change');
    }

    _relancer() {
        this._entree = null;
        // Sans la bibliothèque des calendriers, recommencer ne sert à rien.
        if (this.erreur)
            return;
        const attente = RELANCES[Math.min(this._essais++, RELANCES.length - 1)];
        this._relance = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, attente, () => {
            this._relance = 0;
            this._lancer();
            return GLib.SOURCE_REMOVE;
        });
    }
}
