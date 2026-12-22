// L'icône de la barre et son menu.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {ecrire, FORMATS} from './couleur.js';

const TOUCHES = {Super: 'Super', Shift: 'Maj', Control: 'Ctrl', Primary: 'Ctrl', Alt: 'Alt'};

export const Menu = GObject.registerClass(
class Menu extends PanelMenu.Button {
    _init(reglages, outils, actions) {
        super._init(0.5, 'Capture', false);
        this._reglages = reglages;
        this._actions = actions;
        this.add_child(new St.Icon({icon_name: 'screenshot-ui-area-symbolic', style_class: 'system-status-icon'}));

        for (const {titre, icone, raccourci, ouvrir} of outils) {
            const ligne = new PopupMenu.PopupImageMenuItem(titre, icone.gicon ?? icone.icon_name);
            const touches = new St.Label({
                style_class: 'capture-touches', x_expand: true, x_align: Clutter.ActorAlign.END,
                y_align: Clutter.ActorAlign.CENTER, opacity: 150,
            });
            const montrer = () => (touches.text = nommer(reglages.get_strv(raccourci)[0]));
            reglages.connectObject(`changed::${raccourci}`, montrer, this);
            montrer();
            ligne.add_child(touches);
            // Le menu disparaît d'un coup, pour ne pas être sur la capture.
            ligne.connect('activate', () => {
                this.menu.actor.hide();
                ouvrir();
            });
            this.menu.addMenuItem(ligne);
        }

        this._traitCouleurs = new PopupMenu.PopupSeparatorMenuItem();
        this.menu.addMenuItem(this._traitCouleurs);
        this._couleurs = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._couleurs);
        reglages.connectObject(
            'changed::couleurs', () => this._montrerCouleurs(), 'changed::format', () => this._montrerCouleurs(), this);
        this._montrerCouleurs();

        this._trait = new PopupMenu.PopupSeparatorMenuItem();
        this.menu.addMenuItem(this._trait);
        this._fermer = this.menu.addAction('', () => actions.fermerEpingles());
    }

    montrerEpingles(nombre) {
        this._fermer.visible = this._trait.visible = nombre > 0;
        this._fermer.label.text = nombre > 1 ? `Fermer les ${nombre} épingles` : 'Fermer l’épingle';
    }

    _montrerCouleurs() {
        this._couleurs.removeAll();
        const couleurs = this._reglages.get_strv('couleurs').filter(c => /^#[0-9a-f]{6}$/.test(c));
        this._traitCouleurs.visible = couleurs.length > 0;
        if (!couleurs.length)
            return;
        const choisi = this._reglages.get_string('format');
        const entete = rangee('capture-entete');
        entete.add_child(new St.Label({
            text: 'Couleurs récentes', x_expand: true, y_align: Clutter.ActorAlign.CENTER, style_class: 'capture-titre',
        }));
        for (const format of FORMATS) {
            const bouton = new St.Button({
                label: format.toUpperCase(), style_class: 'capture-format', can_focus: true, toggle_mode: true,
                checked: format === choisi,
            });
            bouton.connect('clicked', () => {
                bouton.checked = true;
                this._reglages.set_string('format', format);
            });
            entete.add_child(bouton);
        }
        this._couleurs.addMenuItem(entete);

        const pastilles = rangee('capture-pastilles');
        for (const hex of couleurs) {
            const pastille = new St.Button({
                style_class: 'capture-pastille', style: `background-color: ${hex};`, can_focus: true,
                accessible_name: ecrire(hex, choisi),
            });
            pastille.connect('clicked', () => {
                this.menu.close();
                this._actions.copierCouleur(hex);
            });
            pastilles.add_child(pastille);
        }
        this._couleurs.addMenuItem(pastilles);
    }

    destroy() {
        this._reglages.disconnectObject(this);
        super.destroy();
    }
});

function rangee(classe) {
    return new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false, style_class: classe});
}

// « <Super><Shift>t » devient « Super Maj T ».
function nommer(raccourci = '') {
    const touche = raccourci.replace(/<[^>]*>/g, '');
    const autres = [...raccourci.matchAll(/<([^>]*)>/g)].map(([, nom]) => TOUCHES[nom] ?? nom);
    return [...autres, touche.length === 1 ? touche.toUpperCase() : touche].join(' ').trim();
}
