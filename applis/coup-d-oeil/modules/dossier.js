// Aperçu d'un dossier : son contenu, et sa taille totale.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

import {Renderer} from 'resource://org/gnome/NautilusPreviewer/plugin-api-1.js';
import {Element, comparer, compter, creerResume, creerVue, nouvelleListe} from './coup-d-oeil/arbre.js';

Gio._promisify(Gio.File.prototype, 'enumerate_children_async', 'enumerate_children_finish');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async', 'next_files_finish');
Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async', 'communicate_utf8_finish');

const ATTRIBUTS = 'standard::name,standard::display-name,standard::icon,standard::size,standard::type,standard::is-hidden';
const annule = erreur => erreur instanceof GLib.Error && erreur.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);

async function lire(dossier, liste, annulation) {
    const lecteur = await dossier.enumerate_children_async(
        ATTRIBUTS, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, annulation);
    const elements = [];
    for (;;) {
        // eslint-disable-next-line no-await-in-loop
        const infos = await lecteur.next_files_async(200, GLib.PRIORITY_DEFAULT, annulation);
        if (!infos.length)
            break;
        for (const info of infos) {
            if (info.get_is_hidden())
                continue;
            const estDossier = info.get_file_type() === Gio.FileType.DIRECTORY;
            elements.push(new Element({
                nom: info.get_display_name(),
                icone: info.get_icon(),
                detail: estDossier ? '' : GLib.format_size(info.get_size()),
                enfants: estDossier ? () => ouvrir(lecteur.get_child(info), annulation) : null,
            }));
        }
    }
    lecteur.close_async(GLib.PRIORITY_DEFAULT, null, null);
    liste.splice(0, 0, elements.sort(comparer));
}

// Le contenu d'un sous-dossier n'est lu que quand on le déplie.
function ouvrir(dossier, annulation) {
    const liste = nouvelleListe();
    lire(dossier, liste, annulation).catch(erreur => {
        if (!annule(erreur))
            console.warn(`Coup d'œil : ${erreur.message}`);
    });
    return liste;
}

async function mesurer(dossier, annulation) {
    const du = Gio.Subprocess.new(
        ['du', '--summarize', '--bytes', '--', dossier.get_path()],
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    const lien = annulation.connect(() => du.force_exit());
    try {
        const [sortie] = await du.communicate_utf8_async(null, annulation);
        return parseInt(sortie);
    } finally {
        // Pas de disconnect() pendant l'annulation elle-même : GLib se bloquerait.
        if (!annulation.is_cancelled())
            annulation.disconnect(lien);
    }
}

export const Klass = class CoupDoeilDossier extends Adw.Bin {
    static {
        GObject.registerClass({Implements: [Renderer]}, this);
    }

    constructor(dossier, _info, proprietes = {}) {
        super(proprietes);
        this.markInitialized();
        this._charger(dossier).catch(erreur => this.markFailed(erreur));
    }

    async _charger(dossier) {
        const annulation = this.cancellable;
        const liste = nouvelleListe();
        await lire(dossier, liste, annulation);
        const nombre = liste.get_n_items();
        const elements = nombre ? compter(nombre, 'élément') : 'Dossier vide';
        const resume = creerResume();
        resume.label = elements;
        this.child = creerVue(liste, resume);
        this.markReady();

        if (!nombre || !dossier.is_native())
            return;
        try {
            const taille = await mesurer(dossier, annulation);
            if (taille)
                resume.label = `${elements} · ${GLib.format_size(taille)}`;
        } catch (erreur) {
            if (!annule(erreur))
                console.warn(`Coup d'œil : ${erreur.message}`);
        }
    }
};

export const contentTypes = ['inode/directory'];
