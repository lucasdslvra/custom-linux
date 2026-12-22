import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {Applis} from './applis.js';

export default class ProjetsRecentsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(fenetre) {
        const reglages = this.getSettings();
        fenetre._reglages = reglages;
        const applis = new Applis();

        const groupe = new Adw.PreferencesGroup({title: 'Un clic sur un projet ouvre'});
        groupe.add(ligneAppli(reglages, 'editeur', 'Éditeur', 'Dernier utilisé pour ce projet', applis.editeurs));
        const avecTerminal = new Adw.SwitchRow({title: 'Un terminal dans son dossier'});
        reglages.bind('avec-terminal', avecTerminal, 'active', Gio.SettingsBindFlags.DEFAULT);
        groupe.add(avecTerminal);
        groupe.add(ligneAppli(reglages, 'terminal', 'Terminal', 'Automatique', applis.terminaux));

        const clavier = new Adw.PreferencesGroup();
        clavier.add(ligneRaccourci(reglages, fenetre));

        const page = new Adw.PreferencesPage();
        page.add(groupe);
        page.add(clavier);
        fenetre.add(page);
    }
}

function ligneAppli(reglages, cle, titre, automatique, applis) {
    const ids = ['', ...applis.map(a => a.get_id())];
    const ligne = new Adw.ComboRow({
        title: titre,
        model: Gtk.StringList.new([automatique, ...applis.map(a => a.get_name())]),
        selected: Math.max(0, ids.indexOf(reglages.get_string(cle))),
    });
    ligne.connect('notify::selected', () => reglages.set_string(cle, ids[ligne.selected]));
    return ligne;
}

function ligneRaccourci(reglages, fenetre) {
    const ligne = new Adw.ActionRow({
        title: 'Raccourci clavier',
        subtitle: 'Ouvre la liste des projets',
    });
    const bouton = new Gtk.Button({valign: Gtk.Align.CENTER});
    ligne.add_suffix(bouton);
    ligne.activatable_widget = bouton;

    let ecoute = null;
    const afficher = () => {
        const [touches] = reglages.get_strv('raccourci');
        const [ok, touche, modificateurs] = touches ? Gtk.accelerator_parse(touches) : [false];
        ligne.subtitle = 'Ouvre la liste des projets';
        bouton.label = ok ? Gtk.accelerator_get_label(touche, modificateurs) : 'Choisir';
    };
    const terminer = () => {
        if (!ecoute)
            return;
        fenetre.remove_controller(ecoute);
        ecoute = null;
        afficher();
    };

    bouton.connect('clicked', () => {
        if (ecoute) {
            terminer();
            return;
        }
        ligne.subtitle = 'Échap pour annuler, Retour arrière pour l\'enlever';
        bouton.label = 'Appuie sur les touches';
        ecoute = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
        ecoute.connect('key-pressed', (_c, touche, _code, etat) => {
            const modificateurs = etat & Gtk.accelerator_get_default_mod_mask();
            if (touche === Gdk.KEY_Escape && !modificateurs) {
                terminer();
            } else if (touche === Gdk.KEY_BackSpace && !modificateurs) {
                reglages.set_strv('raccourci', []);
                terminer();
            } else {
                const minuscule = Gdk.keyval_to_lower(touche);
                const fonction = touche >= Gdk.KEY_F1 && touche <= Gdk.KEY_F35;
                const suffisant = fonction || (modificateurs & ~Gdk.ModifierType.SHIFT_MASK) !== 0;
                if (suffisant && Gtk.accelerator_valid(minuscule, modificateurs)) {
                    reglages.set_strv('raccourci', [Gtk.accelerator_name(minuscule, modificateurs)]);
                    terminer();
                }
            }
            return Gdk.EVENT_STOP;
        });
        fenetre.add_controller(ecoute);
    });
    fenetre.connect('close-request', () => {
        terminer();
        return false;
    });
    afficher();
    return ligne;
}
