// Ouvre l'éditeur, le terminal et le dossier d'un projet.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GnomeDesktop from 'gi://GnomeDesktop?version=4.0';
import Shell from 'gi://Shell';

import * as AppFavorites from 'resource:///org/gnome/shell/ui/appFavorites.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {commandeTerminal} from './applis.js';

const ATTENTE = 15; // secondes laissées au terminal pour montrer sa fenêtre

export class Lanceur {
    constructor(reglages) {
        this._reglages = reglages;
        this._attentes = new Set();
    }

    destroy() {
        for (const arreter of [...this._attentes])
            arreter();
    }

    ouvrir(projet, editeur, applis) {
        if (this._reglages.get_boolean('avec-terminal'))
            this.terminal(projet, applis);
        if (!editeur) {
            Main.notifyError('Aucun éditeur trouvé', 'Choisis-en un dans les réglages de Projets récents.');
            return;
        }
        // Un éditeur déjà ouvert sur le projet ne passe pas toujours devant tout seul.
        const ouverte = fenetres().find(f => idAppli(f) === editeur.get_id() && montre(f, projet.nom));
        if (ouverte)
            Main.activateWindow(ouverte);
        this._essayer(() => editeur.launch([Gio.File.new_for_path(projet.chemin)], contexte(editeur.get_id())));
    }

    // Revient au terminal déjà ouvert pour ce projet, sinon en ouvre un.
    terminal(projet, applis) {
        const ouverte = fenetres().find(f => f._projetRecent === projet.chemin);
        if (ouverte) {
            Main.activateWindow(ouverte);
            return;
        }
        const favoris = AppFavorites.getAppFavorites().getFavorites().map(a => a.get_id());
        const appli = applis.choisirTerminal(this._reglages.get_string('terminal'), favoris);
        if (!appli) {
            Main.notifyError('Aucun terminal trouvé', 'Installe Ptyxis, ou un autre terminal du guide de Projets récents.');
            return;
        }
        const arreter = this._reconnaitre(appli.get_id(), projet.chemin);
        const reussi = this._essayer(() => Gio.AppInfo.create_from_commandline(
            commandeTerminal(appli, projet.dossier), appli.get_name(),
            Gio.AppInfoCreateFlags.SUPPORTS_STARTUP_NOTIFICATION).launch([], contexte(appli.get_id())));
        if (!reussi)
            arreter();
    }

    fichiers(projet) {
        const adresse = Gio.File.new_for_path(projet.dossier).get_uri();
        this._essayer(() => Gio.AppInfo.launch_default_for_uri(adresse, contexte('org.gnome.Nautilus.desktop')));
    }

    _essayer(lancer) {
        try {
            lancer();
            return true;
        } catch (e) {
            Main.notifyError('Ouverture impossible', e.message);
            return false;
        }
    }

    // Marque la prochaine fenêtre de ce terminal. La marque reste sur la fenêtre, même après un verrouillage.
    _reconnaitre(id, chemin) {
        const suivies = new Map();
        let minuterie = 0;
        const arreter = () => {
            global.display.disconnect(creation);
            for (const [fenetre, signaux] of suivies)
                signaux.forEach(s => fenetre.disconnect(s));
            suivies.clear();
            if (minuterie)
                GLib.source_remove(minuterie);
            this._attentes.delete(arreter);
        };
        const creation = global.display.connect('window-created', (_d, fenetre) => {
            suivies.set(fenetre, [
                fenetre.connect('shown', () => {
                    if (idAppli(fenetre) !== id || fenetre._projetRecent)
                        return;
                    fenetre._projetRecent = chemin;
                    arreter();
                }),
                fenetre.connect('unmanaged', () => suivies.delete(fenetre)),
            ]);
        });
        minuterie = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, ATTENTE, () => {
            minuterie = 0;
            arreter();
            return GLib.SOURCE_REMOVE;
        });
        this._attentes.add(arreter);
        return arreter;
    }
}

const fenetres = () => global.get_window_actors().map(a => a.meta_window);
const idAppli = fenetre => Shell.WindowTracker.get_default().get_window_app(fenetre)?.get_id();

// Les éditeurs mettent le nom du projet dans leur titre : « page.js - boutique - Visual Studio Code ».
function montre(fenetre, nom) {
    return (fenetre.title ?? '').split(/\s+[-–—]\s+/).some(m => m === nom || m.startsWith(`${nom} (`));
}

function contexte(id) {
    const c = global.create_app_launch_context(0, -1);
    // Comme pour les applis lancées par GNOME : chacune a son groupe systemd, séparé de celui de GNOME.
    c.connect('launched', (_c, _appli, infos) => {
        const pid = infos?.lookup_value('pid', new GLib.VariantType('i'))?.get_int32();
        if (pid)
            GnomeDesktop.start_systemd_scope(id.replace(/\.desktop$/, ''), pid, null, null, null, null);
    });
    return c;
}
