// Suit tous les lecteurs ouverts et choisit celui à montrer : d'abord un lecteur qui joue,
// et Spotify avant les autres. Émet « change » et « position ».
import Gio from 'gi://Gio';

import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

import {Lecteur} from './lecteur.js';

const PREFIXE = 'org.mpris.MediaPlayer2.';
// playerctld répète les autres lecteurs.
const IGNORES = [`${PREFIXE}playerctld`];

export class Musique extends EventEmitter {
    constructor() {
        super();
        this.lecteur = null;
        this._lecteurs = new Map();
        this._annuler = new Gio.Cancellable();
        this._abonnement = Gio.DBus.session.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus',
            'NameOwnerChanged', '/org/freedesktop/DBus', 'org.mpris.MediaPlayer2',
            Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE, (_bus, _emetteur, _chemin, _interface, _signal, parametres) => {
                const [nom, , proprietaire] = parametres.deepUnpack();
                if (proprietaire)
                    this._ajouter(nom);
                else
                    this._retirer(nom);
            });
        Gio.DBus.session.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus',
            'ListNames', null, null, Gio.DBusCallFlags.NONE, -1, this._annuler, (bus, resultat) => {
                try {
                    bus.call_finish(resultat).deepUnpack()[0].forEach(nom => this._ajouter(nom));
                } catch (e) {
                    if (!this._annuler.is_cancelled())
                        console.warn(`Dynamic Island : ${e.message}`);
                }
            });
    }

    destroy() {
        this._annuler.cancel();
        Gio.DBus.session.signal_unsubscribe(this._abonnement);
        this._lecteurs.forEach(lecteur => lecteur.destroy());
        this._lecteurs.clear();
        this.lecteur = null;
    }

    get image() {
        return this.lecteur?.image ?? '';
    }

    _ajouter(nom) {
        if (!nom.startsWith(PREFIXE) || IGNORES.includes(nom) || this._lecteurs.has(nom))
            return;
        const lecteur = new Lecteur(nom);
        this._lecteurs.set(nom, lecteur);
        lecteur.connect('change', () => this._choisir());
        lecteur.connect('position', () => {
            if (lecteur === this.lecteur)
                this.emit('position');
        });
    }

    _retirer(nom) {
        this._lecteurs.get(nom)?.destroy();
        this._lecteurs.delete(nom);
        this._choisir();
    }

    _choisir() {
        const note = l => (l.enLecture ? 8 : 0) + (l === this.lecteur ? 2 : 0) + (l.estSpotify ? 3 : 0);
        this.lecteur = [...this._lecteurs.values()]
            .filter(l => l.actif)
            .sort((a, b) => note(b) - note(a))[0] ?? null;
        this.emit('change');
    }
}
