// La liste des éléments copiés.
// Récents : dans /run/user, donc en mémoire vive, effacés à la fermeture de session.
// Épinglés : dans ~/.local/share, ils restent.
import GLib from 'gi://GLib';

import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

import {lireImage, Stockage, supprimer} from './stockage.js';

const ELEMENTS = 100;                // éléments non épinglés
const IMAGES = 100 * 1024 * 1024;    // octets d'images non épinglées
const TEXTES = 5 * 1000 * 1000;      // caractères de textes non épinglés
const SECRET = 60;                   // secondes avant d'oublier un mot de passe probable
const NETTOYAGE = 6 * 60 * 1000;     // ms pendant lesquelles vider le presse-papiers oublie la dernière copie

// Un élément : id, genre (texte, image ou fichiers), empreinte, date, appli, epingle, secret,
// puis texte, ou image, type, poids, largeur et hauteur.
export class Historique extends EventEmitter {
    constructor() {
        super();
        this._minuteries = new Set();
        this._recents = new Stockage(`${GLib.get_user_runtime_dir()}/presse-papiers`);
        this._epingles = new Stockage(`${GLib.get_user_data_dir()}/presse-papiers`);
        this.elements = [...this._epingles.lire(), ...this._recents.lire()];
        this._trier();
    }

    destroy() {
        this._fini = true;
        for (const m of this._minuteries)
            GLib.source_remove(m);
        this._minuteries.clear();
        this._recents.fermer();
        this._epingles.fermer();
        this.elements = [];
    }

    // octets : le contenu d'une image, absent pour le reste.
    async ajouter(neuf, octets) {
        const connu = this._trouver(neuf);
        if (connu) {
            this.remonter(connu, neuf);
            return;
        }
        const element = {id: GLib.uuid_string_random(), epingle: false, secret: false, ...neuf};
        if (octets) {
            element.image = await this._recents.ajouterImage(element.id, octets);
            if (this._fini || this._trouver(element)) {
                supprimer(element.image);
                return;
            }
        }
        this.elements.push(element);
        this._dernier = element;
        if (element.secret)
            this._oublierBientot(element);
        this._limiter();
        this._changer();
    }

    _trouver({genre, empreinte}) {
        return this.elements.find(e => e.genre === genre && e.empreinte === empreinte);
    }

    remonter(element, {date = Date.now(), appli = element.appli} = {}) {
        element.date = date;
        element.appli = appli;
        this._dernier = element;
        if (element.secret)
            this._oublierBientot(element);
        this._changer();
    }

    supprimer(element) {
        this.elements = this.elements.filter(e => e !== element);
        if (element.image)
            supprimer(element.image);
        this._changer();
    }

    toutEffacer() {
        for (const e of this.elements) {
            if (!e.epingle && e.image)
                supprimer(e.image);
        }
        this.elements = this.elements.filter(e => e.epingle);
        this._changer();
    }

    async epingler(element, epingle) {
        if (element.image) {
            // L'image change de dossier.
            const avant = element.image;
            const vers = epingle ? this._epingles : this._recents;
            const apres = await vers.ajouterImage(element.id, await lireImage(avant));
            if (this._fini || !this.elements.includes(element) || element.image !== avant) {
                if (element.image?.get_path() !== apres.get_path())
                    supprimer(apres);
                return;
            }
            element.image = apres;
            supprimer(avant);
        }
        element.epingle = epingle;
        // L'épingler, c'est choisir de le garder.
        element.secret = false;
        this._limiter();
        this._changer();
    }

    // Un gestionnaire de mots de passe vide le presse-papiers peu après une copie :
    // ce qu'il avait copié ne doit pas rester ici.
    presseVide() {
        const e = this._dernier;
        if (e && !e.epingle && this.elements.includes(e) && Date.now() - e.date < NETTOYAGE)
            this.supprimer(e);
    }

    _oublierBientot(element) {
        const date = element.date;
        const minuterie = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, SECRET, () => {
            this._minuteries.delete(minuterie);
            // Copié à nouveau entre-temps : une autre minuterie s'en charge.
            if (element.secret && element.date === date && this.elements.includes(element))
                this.supprimer(element);
            return GLib.SOURCE_REMOVE;
        });
        this._minuteries.add(minuterie);
    }

    _limiter() {
        this._trier();
        let nombre = 0, images = 0, textes = 0;
        this.elements = this.elements.filter((e, i) => {
            if (e.epingle)
                return true;
            nombre++;
            images += e.poids ?? 0;
            textes += e.texte?.length ?? 0;
            // La copie la plus récente reste toujours.
            if (i === 0 || (nombre <= ELEMENTS && images <= IMAGES && textes <= TEXTES))
                return true;
            if (e.image)
                supprimer(e.image);
            return false;
        });
    }

    _trier() {
        this.elements.sort((a, b) => b.date - a.date);
    }

    _changer() {
        this._trier();
        // Un mot de passe probable n'est jamais écrit.
        this._recents.enregistrer(() => this.elements.filter(e => !e.epingle && !e.secret));
        this._epingles.enregistrer(() => this.elements.filter(e => e.epingle));
        this.emit('change');
    }
}
