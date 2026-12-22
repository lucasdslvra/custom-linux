// Les minuteurs : départ, pause, sonnerie. Ils suivent l'heure réelle, donc une mise en veille
// ne les retarde pas, et sont enregistrés pour survivre à une fermeture de session.
// Émet « change » (ajout, pause, fin) et « seconde ».
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

const REPETITION_MS = 2500;
const SONNERIE_MAX_MS = 60_000;
// Fini depuis plus longtemps que ça pendant que le PC était éteint : on l'oublie.
const OUBLI_MS = 60 * 60_000;
export const DUREE_MAX_S = 24 * 3600;

export class Minuteurs extends EventEmitter {
    constructor(reglages) {
        super();
        this._reglages = reglages;
        this._numero = 0;
        this.liste = this._relire();
        this._suivre();
    }

    destroy() {
        this._arreterHorloge();
        this._taire();
    }

    // Celui qui finit en premier, les pauses en dernier.
    get prochain() {
        const enCours = this.liste.filter(m => !m.sonne);
        return enCours.sort((a, b) => a.pause - b.pause || restant(a) - restant(b))[0] ?? null;
    }

    get sonnerie() {
        return this.liste.find(m => m.sonne) ?? null;
    }

    ajouter(secondes) {
        const duree = secondes * 1000;
        this.liste.push({id: ++this._numero, duree, fin: Date.now() + duree, reste: duree, pause: false, sonne: false});
        this._changer();
    }

    basculer(minuteur) {
        if (minuteur.pause)
            minuteur.fin = Date.now() + minuteur.reste;
        else
            minuteur.reste = restant(minuteur);
        minuteur.pause = !minuteur.pause;
        this._changer();
    }

    retirer(minuteur) {
        this.liste = this.liste.filter(m => m !== minuteur);
        this._changer();
    }

    arreterSonnerie() {
        this.liste = this.liste.filter(m => !m.sonne);
        this._changer();
    }

    _relire() {
        let gardes = [];
        try {
            gardes = JSON.parse(this._reglages.get_string('minuteurs'));
        } catch (e) {
            console.warn(`Dynamic Island : minuteurs illisibles (${e.message})`);
        }
        return gardes
            .filter(m => m.pause || m.fin > Date.now() - OUBLI_MS)
            .map(m => ({id: ++this._numero, duree: m.duree, fin: m.fin, reste: m.reste, pause: m.pause, sonne: false}));
    }

    _changer() {
        this._reglages.set_string('minuteurs', JSON.stringify(this.liste.filter(m => !m.sonne)));
        this._suivre();
        this.emit('change');
    }

    // Se réveille au passage de chaque seconde, seulement si un minuteur tourne.
    _suivre() {
        this._arreterHorloge();
        if (this.sonnerie)
            this._sonner();
        else
            this._taire();

        const enCours = this.liste.filter(m => !m.sonne && !m.pause);
        if (!enCours.length)
            return;
        const attente = Math.min(...enCours.map(m => restant(m) % 1000 || 1000));
        this._horloge = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.ceil(attente) + 5, () => {
            this._horloge = 0;
            const finis = enCours.filter(m => restant(m) <= 0);
            if (finis.length) {
                finis.forEach(m => (m.sonne = true));
                this._changer();
            } else {
                this._suivre();
                this.emit('seconde');
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _arreterHorloge() {
        if (this._horloge)
            GLib.source_remove(this._horloge);
        this._horloge = 0;
    }

    _sonner() {
        if (this._sonnette)
            return;
        this._silence = new Gio.Cancellable();
        const debut = GLib.get_monotonic_time();
        const jouer = () => global.display.get_sound_player()
            .play_from_theme('alarm-clock-elapsed', 'Minuteur terminé', this._silence);
        jouer();
        this._sonnette = GLib.timeout_add(GLib.PRIORITY_DEFAULT, REPETITION_MS, () => {
            // Au bout d'une minute, la pastille reste affichée mais se tait.
            if ((GLib.get_monotonic_time() - debut) / 1000 < SONNERIE_MAX_MS)
                jouer();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _taire() {
        if (this._sonnette)
            GLib.source_remove(this._sonnette);
        this._sonnette = 0;
        this._silence?.cancel();
        this._silence = null;
    }
}

// Temps restant en millisecondes.
export function restant(minuteur) {
    return minuteur.pause ? minuteur.reste : Math.max(0, minuteur.fin - Date.now());
}

// 75 000 ms donne « 1:15 ».
export function chrono(ms) {
    const total = Math.ceil(ms / 1000);
    const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
    const deux = n => String(n).padStart(2, '0');
    return h ? `${h}:${deux(m)}:${deux(s)}` : `${m}:${deux(s)}`;
}

// 75 000 ms donne « 1 min 15 ».
export function nomDuree(ms) {
    const total = Math.round(ms / 1000);
    const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
    if (h)
        return m ? `${h} h ${m}` : `${h} h`;
    if (m)
        return s ? `${m} min ${s}` : `${m} min`;
    return `${s} s`;
}

// Comprend « 12 » (minutes), « 1:30 », « 90s », « 1h20 » et « 2 min 30 ». Renvoie des secondes, ou null.
export function lireDuree(saisie) {
    const texte = saisie.toLowerCase().replace(/\s+/g, '').replace(',', '.');
    let secondes = null;
    let morceaux;
    if ((morceaux = texte.match(/^(\d+(?:\.\d+)?)(?:m|mn|min)?$/)))
        secondes = Number(morceaux[1]) * 60;
    else if ((morceaux = texte.match(/^(\d+)(?:s|sec)$/)))
        secondes = Number(morceaux[1]);
    else if ((morceaux = texte.match(/^(\d+)(?::|m|mn|min)(\d{1,2})s?$/)))
        secondes = Number(morceaux[1]) * 60 + Number(morceaux[2]);
    else if ((morceaux = texte.match(/^(\d+)h(\d{1,2})?(?:m|mn|min)?$/)))
        secondes = Number(morceaux[1]) * 3600 + Number(morceaux[2] ?? 0) * 60;
    secondes = Math.round(secondes ?? 0);
    return secondes >= 1 && secondes <= DUREE_MAX_S ? secondes : null;
}
