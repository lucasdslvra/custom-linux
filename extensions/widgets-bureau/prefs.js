import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Soup from 'gi://Soup?version=3.0';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

Gio._promisify(Soup.Session.prototype, 'send_and_read_async', 'send_and_read_finish');

const ADRESSE = 'https://geocoding-api.open-meteo.com/v1/search';

export default class extends ExtensionPreferences {
    fillPreferencesWindow(fenetre) {
        const reglages = this.getSettings();
        const widgets = new Adw.PreferencesGroup({title: 'Widgets'});
        for (const [cle, titre, detail] of [
            ['meteo', 'Météo', 'Le temps qu’il fait et les six prochaines heures'],
            ['agenda', 'Agenda', 'La date et tes prochains rendez-vous'],
            ['batterie', 'Batteries', 'Le PC et les appareils sans fil'],
        ]) {
            const ligne = new Adw.SwitchRow({title: titre, subtitle: detail});
            reglages.bind(cle, ligne, 'active', Gio.SettingsBindFlags.DEFAULT);
            widgets.add(ligne);
        }

        const page = new Adw.PreferencesPage();
        page.add(widgets);
        page.add(new Ville(reglages).groupe);
        fenetre.add(page);
        fenetre._reglages = reglages;
    }
}

// Cherche une ville par son nom, puis garde sa position.
class Ville {
    constructor(reglages) {
        this._reglages = reglages;
        this._session = new Soup.Session({timeout: 20});
        this._resultats = [];
        this.groupe = new Adw.PreferencesGroup({
            title: 'Ville de la météo',
            description: 'Prévisions d’<a href="https://open-meteo.com/">Open-Meteo.com</a>, sans compte. ' +
                'Seule la position de la ville est envoyée.',
        });
        this._choisie = new Adw.ActionRow({title: 'Ville choisie'});
        this._champ = new Adw.EntryRow({title: 'Chercher une ville, puis Entrée', show_apply_button: true});
        this._champ.connect('apply', () => this._chercher());
        this.groupe.add(this._choisie);
        this.groupe.add(this._champ);
        this._montrerChoix();
    }

    _montrerChoix() {
        const [ville] = this._reglages.get_value('lieu').deepUnpack();
        this._choisie.subtitle = GLib.markup_escape_text(ville || 'Aucune', -1);
    }

    async _chercher() {
        const nom = this._champ.text.trim();
        if (!nom)
            return;
        this._champ.sensitive = false;
        try {
            const message = Soup.Message.new('GET',
                `${ADRESSE}?name=${encodeURIComponent(nom)}&count=6&language=fr&format=json`);
            const octets = await this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, null);
            if (message.status_code !== 200)
                throw new Error(`réponse ${message.status_code}`);
            const {results = []} = JSON.parse(new TextDecoder().decode(octets.get_data()));
            this._montrer(results, 'Aucune ville trouvée');
        } catch (e) {
            console.warn(`Widgets de bureau : ${e.message}`);
            this._montrer([], 'Recherche impossible : vérifie ta connexion');
        }
        this._champ.sensitive = true;
    }

    _montrer(villes, vide) {
        this._resultats.splice(0).forEach(l => this.groupe.remove(l));
        for (const {name, admin1, country, latitude, longitude} of villes) {
            const ligne = new Adw.ActionRow({
                title: GLib.markup_escape_text(name, -1),
                subtitle: GLib.markup_escape_text([admin1, country].filter(t => t).join(', '), -1),
                activatable: true,
            });
            ligne.add_suffix(new Gtk.Image({icon_name: 'go-next-symbolic'}));
            ligne.connect('activated', () => {
                this._reglages.set_value('lieu', new GLib.Variant('(sdd)', [name, latitude, longitude]));
                this._champ.text = '';
                this._montrer([], null);
                this._montrerChoix();
            });
            this._ajouter(ligne);
        }
        if (!villes.length && vide)
            this._ajouter(new Adw.ActionRow({title: vide}));
    }

    _ajouter(ligne) {
        this.groupe.add(ligne);
        this._resultats.push(ligne);
    }
}
