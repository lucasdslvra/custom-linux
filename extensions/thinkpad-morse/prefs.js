import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class ThinkpadMorsePreferences extends ExtensionPreferences {
    fillPreferencesWindow(fenetre) {
        const reglages = this.getSettings();
        fenetre._reglages = reglages;
        const page = new Adw.PreferencesPage();
        page.add(groupeClignotement(reglages));
        page.add(groupeLancement(reglages, fenetre));
        page.add(groupeMessages(reglages));
        fenetre.add(page);
    }
}

function groupeClignotement(reglages) {
    const groupe = new Adw.PreferencesGroup({
        title: 'Clignotement',
        description: 'Ces réglages s\'appliquent au prochain envoi.',
    });
    const vitesse = new Adw.SpinRow({
        title: 'Durée d\'un point',
        subtitle: 'En millisecondes : plus c\'est petit, plus c\'est rapide',
        adjustment: new Gtk.Adjustment({lower: 50, upper: 2000, step_increment: 10, page_increment: 100}),
    });
    const repetitions = new Adw.SpinRow({
        title: 'Nombre d\'envois',
        subtitle: '0 : en boucle, jusqu\'à ce que tu l\'arrêtes',
        adjustment: new Gtk.Adjustment({lower: 0, upper: 100, step_increment: 1, page_increment: 10}),
    });
    reglages.bind('vitesse', vitesse, 'value', Gio.SettingsBindFlags.DEFAULT);
    reglages.bind('repetitions', repetitions, 'value', Gio.SettingsBindFlags.DEFAULT);
    groupe.add(vitesse);
    groupe.add(repetitions);
    return groupe;
}

function groupeLancement(reglages, fenetre) {
    const groupe = new Adw.PreferencesGroup({title: 'Lancement'});
    const reprendre = new Adw.SwitchRow({
        title: 'Reprendre après un redémarrage',
        subtitle: 'Relance le message qui tournait en boucle',
    });
    reglages.bind('reprendre', reprendre, 'active', Gio.SettingsBindFlags.DEFAULT);
    groupe.add(reprendre);
    groupe.add(ligneRaccourci(reglages, fenetre));
    return groupe;
}

function ligneRaccourci(reglages, fenetre) {
    const ligne = new Adw.ActionRow({
        title: 'Raccourci clavier',
        subtitle: 'Envoie le dernier message, ou arrête celui en cours',
    });
    const bouton = new Gtk.Button({valign: Gtk.Align.CENTER});
    ligne.add_suffix(bouton);
    ligne.activatable_widget = bouton;

    let ecoute = null;
    const afficher = () => {
        const [touches] = reglages.get_strv('raccourci');
        const [ok, touche, modificateurs] = touches ? Gtk.accelerator_parse(touches) : [false];
        ligne.subtitle = 'Envoie le dernier message, ou arrête celui en cours';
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

function groupeMessages(reglages) {
    const groupe = new Adw.PreferencesGroup({
        title: 'Messages enregistrés',
        description: 'Un clic dans le menu suffit pour les envoyer.',
    });
    const ajout = new Adw.EntryRow({title: 'Ajouter un message', show_apply_button: true});
    ajout.connect('apply', () => {
        const message = ajout.text.trim();
        const messages = reglages.get_strv('messages');
        if (message && !messages.includes(message))
            reglages.set_strv('messages', [...messages, message]);
        ajout.text = '';
    });

    let lignes = [];
    const afficher = () => {
        lignes.forEach(ligne => groupe.remove(ligne));
        groupe.remove(ajout);
        lignes = reglages.get_strv('messages').map(message => {
            const ligne = new Adw.ActionRow({title: message, use_markup: false});
            const retirer = new Gtk.Button({
                icon_name: 'user-trash-symbolic',
                tooltip_text: 'Supprimer',
                valign: Gtk.Align.CENTER,
                css_classes: ['flat'],
            });
            retirer.connect('clicked', () => {
                reglages.set_strv('messages', reglages.get_strv('messages').filter(m => m !== message));
            });
            ligne.add_suffix(retirer);
            groupe.add(ligne);
            return ligne;
        });
        groupe.add(ajout);
    };
    groupe.add(ajout);
    reglages.connect('changed::messages', afficher);
    afficher();
    return groupe;
}
