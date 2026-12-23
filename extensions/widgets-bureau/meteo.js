// La météo : la carte, et les prévisions d'Open-Meteo gardées pour trois jours.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import Soup from 'gi://Soup?version=3.0';
import St from 'gi://St';

import {boite, texte} from './elements.js';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');
Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');

const ADRESSE = 'https://api.open-meteo.com/v1/forecast';
const MINUTE = 60;
const HEURE = 60 * MINUTE;
const FRAICHEUR = 30 * MINUTE; // entre deux téléchargements
const RELANCE = 5 * MINUTE;    // après un échec
const HEURES = 6;              // affichées en bas de la carte

// Codes de l'Organisation météorologique mondiale : [texte, icône, ciel gris].
const CIELS = {
    0: ['Dégagé', 'clair'], 1: ['Plutôt dégagé', 'clair'], 2: ['Éclaircies', 'eclaircies'],
    3: ['Couvert', 'nuage', true],
    45: ['Brouillard', 'brouillard', true], 48: ['Brouillard givrant', 'brouillard', true],
    51: ['Bruine', 'pluie', true], 53: ['Bruine', 'pluie', true], 55: ['Bruine', 'pluie', true],
    56: ['Bruine verglaçante', 'pluie', true], 57: ['Bruine verglaçante', 'pluie', true],
    61: ['Pluie faible', 'pluie', true], 63: ['Pluie', 'pluie', true], 65: ['Forte pluie', 'pluie', true],
    66: ['Pluie verglaçante', 'pluie', true], 67: ['Pluie verglaçante', 'pluie', true],
    71: ['Neige faible', 'neige', true], 73: ['Neige', 'neige', true], 75: ['Forte neige', 'neige', true],
    77: ['Neige en grains', 'neige', true],
    80: ['Averses', 'pluie', true], 81: ['Averses', 'pluie', true], 82: ['Fortes averses', 'pluie', true],
    85: ['Averses de neige', 'neige', true], 86: ['Averses de neige', 'neige', true],
    95: ['Orage', 'orage', true], 96: ['Orage et grêle', 'orage', true], 99: ['Orage et grêle', 'orage', true],
};
const INCONNU = ['', 'nuage', true];

export class Meteo {
    constructor(extension, bureau) {
        this._extension = extension;
        this._reglages = extension.getSettings();
        this._annuler = new Gio.Cancellable();
        this._session = new Soup.Session({timeout: 20});
        this._reseau = Gio.NetworkMonitor.get_default();
        this._cache = Gio.File.new_build_filenamev([GLib.get_user_cache_dir(), 'widgets-bureau', 'meteo.json']);
        this._previsions = null; // {lieu, recu, donnees}
        this._essai = 0;

        this._carte = bureau.ajouter('meteo', 'Météo', () => this._ouvrir());
        this._reglages.connectObject('changed::lieu', () => {
            this._essai = 0;
            this.minute();
        }, this);
        this._reseau.connectObject('network-changed', (_r, disponible) => disponible && this.minute(), this);
        this._lireCache().catch(() => {}).finally(() => !this._annuler.is_cancelled() && this.minute());
    }

    destroy() {
        this._annuler.cancel();
        this._session.abort();
        this._reglages.disconnectObject(this);
        this._reseau.disconnectObject(this);
        this._carte.destroy();
    }

    minute() {
        this._afficher();
        const [ville] = this._lieu;
        const maintenant = secondes();
        const vieilles = !this._valides || maintenant - this._previsions.recu >= FRAICHEUR;
        if (!ville || !vieilles || this._enCours || maintenant < this._essai || !this._reseau.network_available)
            return;
        this._essai = maintenant + RELANCE;
        this._enCours = true;
        this._telecharger().catch(e => {
            if (!this._annuler.is_cancelled())
                console.warn(`Widgets de bureau, météo : ${e.message}`);
        }).finally(() => {
            this._enCours = false;
            if (!this._annuler.is_cancelled())
                this._afficher();
        });
    }

    get _lieu() {
        return this._reglages.get_value('lieu').deepUnpack();
    }

    // Les prévisions gardées sont-elles celles de la ville choisie ?
    get _valides() {
        return this._previsions?.lieu.join() === this._lieu.join();
    }

    async _telecharger() {
        const lieu = this._lieu;
        const [, latitude, longitude] = lieu;
        const parametres = Object.entries({
            latitude, longitude,
            current: 'temperature_2m,weather_code,is_day',
            hourly: 'temperature_2m,weather_code,is_day',
            timeformat: 'unixtime', timezone: 'auto', forecast_days: 3,
        }).map(([cle, valeur]) => `${cle}=${valeur}`).join('&');
        const message = Soup.Message.new('GET', `${ADRESSE}?${parametres}`);
        const octets = await this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, this._annuler);
        if (message.status_code !== 200)
            throw new Error(`réponse ${message.status_code}`);
        const reponse = JSON.parse(new TextDecoder().decode(octets.get_data()));
        const {current, hourly, utc_offset_seconds: decalage} = reponse;
        this._previsions = {lieu, recu: secondes(), donnees: {current, hourly, decalage}};
        const dossier = this._cache.get_parent().get_path();
        GLib.mkdir_with_parents(dossier, 0o700);
        await this._cache.replace_contents_bytes_async(
            new TextEncoder().encode(JSON.stringify(this._previsions)), null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, this._annuler);
    }

    // Au démarrage et après un déverrouillage, évite un téléchargement et une carte vide.
    async _lireCache() {
        const [octets] = await this._cache.load_contents_async(this._annuler);
        this._previsions ??= JSON.parse(new TextDecoder().decode(octets));
    }

    _ouvrir() {
        const [ville] = this._lieu;
        const appli = Shell.AppSystem.get_default().lookup_app('org.gnome.Weather.desktop');
        if (ville && appli)
            appli.activate();
        else
            this._extension.openPreferences();
    }

    _afficher() {
        const [ville] = this._lieu;
        let vue = {message: 'Clique pour choisir ta ville'};
        if (ville)
            vue = (this._valides && resumer(this._previsions, secondes())) || {ville, message: 'Prévisions indisponibles'};
        // Rien n'est redessiné tant que le contenu est le même.
        const cle = JSON.stringify(vue);
        if (cle === this._cle)
            return;
        this._cle = cle;
        this._carte.montrer(vue.message ? this._message(vue) : this._previsionsDe(vue));
        for (const ciel of ['wb-nuit', 'wb-gris'])
            this._carte.remove_style_class_name(ciel);
        if (vue.nuit)
            this._carte.add_style_class_name('wb-nuit');
        if (vue.gris)
            this._carte.add_style_class_name('wb-gris');
    }

    _message({ville, message}) {
        return boite('wb-colonne', true, [
            texte(ville ?? 'Météo', 'wb-ville'),
            texte(message, 'wb-petit'),
        ]);
    }

    _previsionsDe({ville, degres, ciel, icone, max, min, heures}) {
        const gauche = boite('wb-colonne', true, [texte(ville, 'wb-ville'), texte(degres, 'wb-degres')]);
        gauche.x_expand = true;
        const droite = boite('wb-colonne wb-resume', true, [
            this._icone(icone, 22), texte(ciel, 'wb-petit'), texte(`Max ${max}  Min ${min}`, 'wb-petit')]);
        droite.get_children().forEach(e => (e.x_align = Clutter.ActorAlign.END));
        const bas = boite('wb-heures', false, heures.map(h => {
            const colonne = boite('wb-heure', true, [
                texte(h.heure, 'wb-petit', 170), this._icone(h.icone, 20), texte(h.degres, 'wb-petit')]);
            colonne.get_children().forEach(e => (e.x_align = Clutter.ActorAlign.CENTER));
            colonne.x_expand = true;
            return colonne;
        }));
        bas.y_expand = true;
        bas.y_align = Clutter.ActorAlign.END;
        return boite('wb-colonne', true, [boite('', false, [gauche, droite]), bas]);
    }

    _icone(nom, taille) {
        const fichier = this._extension.dir.get_child('icons').get_child(`${nom}.svg`);
        return new St.Icon({gicon: new Gio.FileIcon({file: fichier}), icon_size: taille});
    }
}

// Ce que montre la carte à cet instant, ou null si les prévisions gardées sont trop vieilles.
export function resumer({lieu: [ville], recu, donnees: {current, hourly, decalage}}, maintenant) {
    const heures = hourly.time.map((heure, i) => ({
        heure, degres: hourly.temperature_2m[i], code: hourly.weather_code[i], jour: Boolean(hourly.is_day[i]),
    })).filter(h => h.degres !== null);
    const debut = heures.findIndex(h => h.heure + HEURE > maintenant);
    if (debut < 0 || heures[debut].heure > maintenant)
        return null;
    // Sans réseau depuis un moment, la prévision de l'heure remplace la dernière mesure.
    const mesure = maintenant - recu < HEURE
        ? {degres: current.temperature_2m, code: current.weather_code, jour: Boolean(current.is_day)}
        : heures[debut];
    const date = h => Math.floor((h + decalage) / (24 * HEURE));
    const duJour = heures.filter(h => date(h.heure) === date(maintenant)).map(h => h.degres);
    const [ciel, , gris] = CIELS[mesure.code] ?? INCONNU;
    return {
        ville, degres: arrondir(mesure.degres),
        ciel, icone: icone(mesure), gris: Boolean(gris), nuit: !mesure.jour,
        max: arrondir(Math.max(...duJour, mesure.degres)),
        min: arrondir(Math.min(...duJour, mesure.degres)),
        heures: heures.slice(debut + 1, debut + 1 + HEURES).map(h => ({
            // L'heure de la ville, pas celle du PC.
            heure: `${Math.floor((h.heure + decalage) % (24 * HEURE) / HEURE)} h`,
            icone: icone(h),
            degres: arrondir(h.degres),
        })),
    };
}

function icone({code, jour}) {
    const [, nom] = CIELS[code] ?? INCONNU;
    return ['clair', 'eclaircies'].includes(nom) ? `${nom}-${jour ? 'jour' : 'nuit'}` : nom;
}

function arrondir(degres) {
    return `${Math.round(degres) || 0}°`; // « || 0 » : pas de « -0° »
}

function secondes() {
    return Math.floor(Date.now() / 1000);
}
