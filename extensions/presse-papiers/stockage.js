// Un dossier avec la liste des éléments (liste.json) et leurs images.
// Dossier et fichiers ne sont lisibles que par toi.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const PRIVE = Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION;

export class Stockage {
    constructor(chemin) {
        this._dossier = Gio.File.new_for_path(chemin);
        this._liste = this._dossier.get_child('liste.json');
        this._minuterie = 0;
        GLib.mkdir_with_parents(chemin, 0o700);
    }

    lire() {
        let elements = [];
        try {
            const [, octets] = this._liste.load_contents(null);
            elements = JSON.parse(new TextDecoder().decode(octets)).map(e => {
                if (e.image)
                    e.image = this._dossier.get_child(e.image);
                return e;
            }).filter(e => !e.image || e.image.query_exists(null));
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)) {
                logError(e, 'Presse-papiers');
                // On met la liste illisible de côté au lieu de l'écraser.
                GLib.rename(this._liste.get_path(), `${this._liste.get_path()}.abimee`);
                return [];
            }
        }
        this._ranger(elements);
        return elements;
    }

    // Supprime les images qui ne sont plus dans la liste.
    _ranger(elements) {
        const utiles = new Set(elements.filter(e => e.image).map(e => e.image.get_basename()));
        const fichiers = this._dossier.enumerate_children('standard::name', 0, null);
        for (const info of fichiers) {
            const nom = info.get_name();
            if (nom.startsWith('image-') && !utiles.has(nom))
                supprimer(this._dossier.get_child(nom));
        }
        fichiers.close(null);
    }

    // elements : appelée au moment d'écrire, pour prendre la liste à jour.
    enregistrer(elements) {
        this._elements = elements;
        this._minuterie ||= GLib.timeout_add(GLib.PRIORITY_LOW, 500, () => {
            this._minuterie = 0;
            this._annuler?.cancel();
            this._annuler = new Gio.Cancellable();
            this._liste.replace_contents_bytes_async(
                this._octets(), null, false, PRIVE, this._annuler, (f, resultat) => {
                    try {
                        f.replace_contents_finish(resultat);
                    } catch (e) {
                        if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                            logError(e, 'Presse-papiers');
                    }
                });
            return GLib.SOURCE_REMOVE;
        });
    }

    // Écrit tout de suite ce qui attendait.
    fermer() {
        if (!this._minuterie)
            return;
        GLib.source_remove(this._minuterie);
        this._minuterie = 0;
        this._annuler?.cancel();
        try {
            this._liste.replace_contents(this._octets().toArray(), null, false, PRIVE, null);
        } catch (e) {
            logError(e, 'Presse-papiers');
        }
    }

    _octets() {
        const texte = JSON.stringify(this._elements().map(e => ({...e, image: e.image?.get_basename()})));
        return new GLib.Bytes(new TextEncoder().encode(texte));
    }

    // Écrit une image et rend son fichier.
    async ajouterImage(nom, octets) {
        const fichier = this._dossier.get_child(`image-${nom}`);
        await new Promise((ok, erreur) => {
            fichier.replace_contents_bytes_async(octets, null, false, PRIVE, null, (f, resultat) => {
                try {
                    f.replace_contents_finish(resultat);
                    ok();
                } catch (e) {
                    erreur(e);
                }
            });
        });
        return fichier;
    }
}

export function lireImage(fichier) {
    return new Promise((ok, erreur) => {
        fichier.load_bytes_async(null, (f, resultat) => {
            try {
                ok(f.load_bytes_finish(resultat)[0]);
            } catch (e) {
                erreur(e);
            }
        });
    });
}

export function supprimer(fichier) {
    fichier.delete_async(GLib.PRIORITY_LOW, null, (f, resultat) => {
        try {
            f.delete_finish(resultat);
        } catch {
            // Déjà supprimé.
        }
    });
}
