// Pilote la LED avec la commande thinkpad-morse, et sait quel message est en cours.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const COMMANDE = '/usr/local/bin/thinkpad-morse';
const DECLENCHEUR = '/sys/class/leds/tpacpi::lid_logo_dot/trigger';

// Le morse ne connaît ici que A-Z et 0-9 : « Été » devient « Ete ».
export function nettoyer(texte) {
    return texte
        .replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').replace(/ß/g, 'ss')
        .normalize('NFD')
        .replace(/[^A-Za-z0-9\s]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

export class Led {
    constructor(reglages) {
        this._reglages = reglages;
        this._minuteur = 0;
        this._envoi = 0;

        // Une boucle continue pendant le verrouillage, mais pas après un redémarrage.
        const enCours = this.message;
        if (enCours && !clignote()) {
            this._noter('');
            if (reglages.get_boolean('reprendre') && reglages.get_int('repetitions') === 0)
                this.envoyer(enCours);
        }
    }

    destroy() {
        // Sans le minuteur, la LED resterait éteinte à la fin du message.
        if (this._minuteur)
            this.arreter();
        this._envoi = -1;
        this._reglages = null;
    }

    get message() {
        return this._reglages.get_string('en-cours');
    }

    async envoyer(texte) {
        const message = nettoyer(texte);
        if (!message) {
            prevenir('Rien à envoyer : écris des lettres ou des chiffres.');
            return;
        }
        const interrompu = this._oublierMinuteur();
        const envoi = ++this._envoi;
        const repetitions = this._reglages.get_int('repetitions');
        const args = [message, `${this._reglages.get_int('vitesse')}`];
        if (repetitions > 0)
            args.push(`${repetitions}`);

        this._reglages.set_string('dernier-message', texte.trim());
        const sortie = await lancer(args);
        if (envoi !== this._envoi)
            return;
        if (sortie === null) {
            // L'ancien message continue, mais plus rien ne l'arrêterait à la fin.
            if (interrompu)
                this.arreter();
            return;
        }

        this._noter(texte.trim());
        if (repetitions === 0)
            return;
        const duree = parseInt(sortie);
        if (!duree) {
            prevenir('La commande de la LED est trop ancienne : relance ./outils/extension.sh installer thinkpad-morse');
            return;
        }
        this._minuteur = GLib.timeout_add(GLib.PRIORITY_DEFAULT, duree, () => {
            this._minuteur = 0;
            this.arreter();
            return GLib.SOURCE_REMOVE;
        });
    }

    arreter() {
        this._oublierMinuteur();
        this._envoi++;
        this._noter('');
        lancer(['--stop']);
    }

    // Pour le raccourci clavier : arrête le message en cours, sinon renvoie le dernier.
    basculer() {
        if (this.message)
            this.arreter();
        else
            this.envoyer(this._reglages.get_string('dernier-message') || this._reglages.get_strv('messages')[0] || 'SOS');
    }

    _noter(message) {
        this._reglages.set_string('en-cours', message);
    }

    // Renvoie true si un minuteur tournait.
    _oublierMinuteur() {
        if (!this._minuteur)
            return false;
        GLib.source_remove(this._minuteur);
        this._minuteur = 0;
        return true;
    }
}

function clignote() {
    try {
        const [, contenu] = GLib.file_get_contents(DECLENCHEUR);
        return new TextDecoder().decode(contenu).includes('[pattern]');
    } catch {
        return false;
    }
}

function prevenir(texte) {
    Main.notify('ThinkPad Morse', texte);
}

// Renvoie ce que la commande affiche, ou null si elle échoue.
function lancer(args) {
    return new Promise(resolve => {
        try {
            const processus = Gio.Subprocess.new(
                ['pkexec', COMMANDE, ...args],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE
            );
            processus.communicate_utf8_async(null, null, (p, resultat) => {
                try {
                    const [, sortie, erreur] = p.communicate_utf8_finish(resultat);
                    if (p.get_successful()) {
                        resolve(sortie ?? '');
                        return;
                    }
                    prevenir(erreur?.trim() || 'Erreur inconnue');
                } catch (e) {
                    console.error(e);
                }
                resolve(null);
            });
        } catch (e) {
            prevenir(e.message);
            resolve(null);
        }
    });
}
