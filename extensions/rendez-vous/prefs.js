import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class extends ExtensionPreferences {
    fillPreferencesWindow(fenetre) {
        const reglages = this.getSettings();
        const lignes = {
            'titre': ['active', new Adw.SwitchRow({
                title: 'Afficher le nom du rendez-vous',
                subtitle: 'Sinon, la barre ne montre que l’heure',
            })],
            'seulement-visio': ['active', new Adw.SwitchRow({
                title: 'Seulement les réunions en ligne',
                subtitle: 'Ignore dans la barre les rendez-vous sans lien',
            })],
            'avance': ['value', new Adw.SpinRow({
                title: 'Bouton Rejoindre',
                subtitle: 'Nombre de minutes avant le début où il apparaît dans la barre',
                adjustment: new Gtk.Adjustment({lower: 1, upper: 60, step_increment: 1, page_increment: 5}),
            })],
        };
        const groupe = new Adw.PreferencesGroup({title: 'Dans la barre'});
        for (const [cle, [propriete, ligne]] of Object.entries(lignes)) {
            reglages.bind(cle, ligne, propriete, Gio.SettingsBindFlags.DEFAULT);
            groupe.add(ligne);
        }
        const page = new Adw.PreferencesPage();
        page.add(groupe);
        fenetre.add(page);
        fenetre._reglages = reglages;
    }
}
