import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const CHOIX = [
    ['titre-permanent', 'Garder le titre affiché', 'Sinon, il apparaît quelques secondes à chaque morceau et au survol'],
    ['niveaux', 'Volume et luminosité', 'Remplace le grand indicateur de GNOME'],
    ['charge', 'Batterie', 'Prévient au branchement et quand elle est faible'],
];

export default class DynamicIslandPreferences extends ExtensionPreferences {
    fillPreferencesWindow(fenetre) {
        const reglages = this.getSettings();
        fenetre._reglages = reglages;
        const page = new Adw.PreferencesPage();

        const pastille = new Adw.PreferencesGroup({title: 'Pastille'});
        for (const [cle, title, subtitle] of CHOIX) {
            const ligne = new Adw.SwitchRow({title, subtitle});
            reglages.bind(cle, ligne, 'active', Gio.SettingsBindFlags.DEFAULT);
            pastille.add(ligne);
        }
        page.add(pastille);

        const minuteurs = new Adw.PreferencesGroup({
            title: 'Minuteurs',
            description: 'Jusqu\'à cinq durées proposées, en minutes, séparées par des espaces.',
        });
        const durees = new Adw.EntryRow({
            title: 'Durées',
            text: reglages.get_value('durees').deepUnpack().join(' '),
            show_apply_button: true,
        });
        durees.connect('apply', () => {
            const minutes = (durees.text.match(/\d+/g) ?? []).map(Number).filter(m => m >= 1 && m <= 1440).slice(0, 5);
            if (minutes.length)
                reglages.set_value('durees', new GLib.Variant('ai', minutes));
            durees.text = reglages.get_value('durees').deepUnpack().join(' ');
        });
        minuteurs.add(durees);
        page.add(minuteurs);
        fenetre.add(page);
    }
}
