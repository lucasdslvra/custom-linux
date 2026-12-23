// Aperçu d'une archive : la liste de ses fichiers, lue par bsdtar sans rien extraire.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

import {Renderer} from 'resource://org/gnome/NautilusPreviewer/plugin-api-1.js';
import {Element, comparer, compter, creerResume, creerVue, nouvelleListe} from './coup-d-oeil/arbre.js';

Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async', 'read_line_finish_utf8');
Gio._promisify(Gio.Subprocess.prototype, 'wait_async', 'wait_finish');

// Au-delà, la liste s'arrête : personne ne la lit en entier et l'aperçu doit rester immédiat.
const MAXIMUM = 5000;
// droits, liens, propriétaire, groupe, taille, date en trois morceaux, chemin
const LIGNE = /^([a-z-])\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\S+\s+\S+\s(.+)$/;
const ICONE_DOSSIER = Gio.ThemedIcon.new('folder');

const nouveauNoeud = () => ({dossiers: new Map(), fichiers: new Map()});

function ranger(racine, chemin, taille, estDossier) {
    const morceaux = chemin.split('/').filter(m => m && m !== '.');
    const nom = estDossier ? null : morceaux.pop();
    let noeud = racine;
    for (const morceau of morceaux) {
        if (!noeud.dossiers.has(morceau))
            noeud.dossiers.set(morceau, nouveauNoeud());
        noeud = noeud.dossiers.get(morceau);
    }
    if (nom)
        noeud.fichiers.set(nom, taille);
}

function enListe(noeud) {
    const elements = [];
    for (const [nom, contenu] of noeud.dossiers)
        elements.push(new Element({nom, icone: ICONE_DOSSIER, enfants: () => enListe(contenu)}));
    for (const [nom, taille] of noeud.fichiers) {
        const [type] = Gio.content_type_guess(nom, null);
        elements.push(new Element({nom, icone: Gio.content_type_get_icon(type), detail: GLib.format_size(taille)}));
    }
    const liste = nouvelleListe();
    liste.splice(0, 0, elements.sort(comparer));
    return liste;
}

export const Klass = class CoupDoeilArchive extends Adw.Bin {
    static {
        GObject.registerClass({Implements: [Renderer]}, this);
    }

    constructor(archive, _info, proprietes = {}) {
        super(proprietes);
        this.markInitialized();
        this._charger(archive).catch(erreur => this.markFailed(erreur));
    }

    stop() {
        this._bsdtar?.force_exit();
    }

    async _charger(archive) {
        const chemin = archive.get_path();
        if (!chemin) {
            throw new GLib.Error(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_SUPPORTED,
                "Copie d'abord cette archive sur ton PC pour voir son contenu");
        }
        const lanceur = new Gio.SubprocessLauncher({
            flags: Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE,
        });
        lanceur.setenv('LC_ALL', 'C.UTF-8', true);
        this._bsdtar = lanceur.spawnv(['bsdtar', '-tvf', chemin]);
        const lecteur = new Gio.DataInputStream({base_stream: this._bsdtar.get_stdout_pipe()});

        const racine = nouveauNoeud();
        let [nombre, taille, complet] = [0, 0, true];
        for (;;) {
            // eslint-disable-next-line no-await-in-loop
            const [texte] = await lecteur.read_line_async(GLib.PRIORITY_DEFAULT, this.cancellable);
            if (texte === null)
                break;
            const morceaux = LIGNE.exec(texte);
            if (!morceaux)
                continue;
            if (nombre === MAXIMUM) {
                complet = false;
                this._bsdtar.force_exit();
                break;
            }
            const estDossier = morceaux[1] === 'd';
            // Un lien s'écrit « nom -> cible » : on ne garde que le nom.
            const entree = morceaux[1] === 'l' ? morceaux[3].split(' -> ')[0] : morceaux[3];
            ranger(racine, entree, Number(morceaux[2]), estDossier);
            if (!estDossier) {
                nombre++;
                taille += Number(morceaux[2]);
            }
        }
        await this._bsdtar.wait_async(this.cancellable);
        if (complet && !this._bsdtar.get_successful() && !nombre) {
            throw new GLib.Error(Gio.IOErrorEnum, Gio.IOErrorEnum.INVALID_DATA,
                'Archive illisible ou protégée par un mot de passe');
        }

        const resume = creerResume();
        if (!complet)
            resume.label = `Les ${MAXIMUM.toLocaleString('fr')} premiers fichiers`;
        else if (nombre)
            resume.label = `${compter(nombre, 'fichier')} · ${GLib.format_size(taille)} une fois extrait${nombre > 1 ? 's' : ''}`;
        else
            resume.label = 'Archive vide';
        this.child = creerVue(enListe(racine), resume);
        this.markReady();
    }
};

// Sans bsdtar, Sushi garde sa fiche d'origine : une icône et une taille.
export const contentTypes = !GLib.find_program_in_path('bsdtar') ? [] : [
    'application/zip',
    'application/x-tar',
    'application/x-compressed-tar',
    'application/x-bzip2-compressed-tar',
    'application/x-xz-compressed-tar',
    'application/x-lzma-compressed-tar',
    'application/x-zstd-compressed-tar',
    'application/x-7z-compressed',
    'application/vnd.rar',
    'application/x-cpio',
    'application/x-rpm',
    'application/vnd.efi.iso',
];
