// Les espaces enregistrés, dans un fichier lisible par toi seul.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const PRIVE = Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION;

export class Stockage {
    constructor() {
        const dossier = GLib.build_filenamev([GLib.get_user_data_dir(), 'espaces']);
        GLib.mkdir_with_parents(dossier, 0o700);
        this._fichier = Gio.File.new_for_path(GLib.build_filenamev([dossier, 'espaces.json']));
        this.espaces = this._lire();
    }

    // Remplace l'espace qui a le même id, ou l'ajoute à la fin.
    enregistrer(espace) {
        const rang = this.espaces.findIndex(e => e.id === espace.id);
        const liste = [...this.espaces];
        liste.splice(rang < 0 ? liste.length : rang, 1, espace);
        this._ecrire(liste);
    }

    supprimer(espace) {
        this._ecrire(this.espaces.filter(e => e.id !== espace.id));
    }

    _lire() {
        try {
            const [, octets] = this._fichier.load_contents(null);
            const liste = JSON.parse(new TextDecoder().decode(octets));
            if (!Array.isArray(liste))
                throw new Error('espaces.json ne contient pas une liste');
            return liste;
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)) {
                logError(e, 'Espaces de travail');
                // On met le fichier illisible de côté au lieu de l'écraser.
                GLib.rename(this._fichier.get_path(), `${this._fichier.get_path()}.abime`);
            }
            return [];
        }
    }

    // Lève une erreur si le disque refuse : la liste en mémoire ne change alors pas.
    _ecrire(liste) {
        const texte = JSON.stringify(liste, null, 2);
        this._fichier.replace_contents(new TextEncoder().encode(texte), null, false, PRIVE, null);
        this.espaces = liste;
    }
}
