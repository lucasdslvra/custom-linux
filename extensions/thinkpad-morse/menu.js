// L'icône de la barre du haut et son menu.
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

export const MorseIndicator = GObject.registerClass(
class MorseIndicator extends PanelMenu.Button {
    _init(led, reglages, ouvrirReglages) {
        super._init(0.0, 'ThinkPad Morse');
        this._led = led;
        this._reglages = reglages;

        this._icone = new St.Icon({
            icon_name: 'media-record-symbolic',
            style_class: 'system-status-icon',
        });
        this.add_child(this._icone);

        this._etat = new PopupMenu.PopupMenuItem('', {reactive: false});
        this.menu.addMenuItem(this._etat);

        // Champ de saisie du message
        const entryItem = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
        this._entry = new St.Entry({
            hint_text: 'Message à envoyer…',
            can_focus: true,
            x_expand: true,
        });
        this._entry.clutter_text.connect('activate', () => this._send());
        entryItem.add_child(this._entry);
        this.menu.addMenuItem(entryItem);

        this.menu.addAction('Envoyer en morse', () => this._send());

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Messages enregistrés'));
        this._messages = new PopupMenu.PopupMenuSection();
        this.menu.addMenuItem(this._messages);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        this.menu.addAction('Remettre la LED normale', () => this._led.arreter());
        this.menu.addAction('Réglages', ouvrirReglages);

        this.menu.connect('open-state-changed', (_menu, open) => {
            if (!open)
                return;
            // Le dernier message est proposé, déjà sélectionné : taper le remplace.
            this._entry.set_text(this._reglages.get_string('dernier-message'));
            this._entry.grab_key_focus();
            this._entry.clutter_text.set_selection(0, -1);
        });

        reglages.connectObject(
            'changed::en-cours', () => this._afficherEtat(),
            'changed::messages', () => this._afficherMessages(),
            this);
        this._afficherEtat();
        this._afficherMessages();
    }

    _send() {
        const text = this._entry.get_text().trim();
        if (!text)
            return;
        this._led.envoyer(text);
        this.menu.close();
    }

    _afficherEtat() {
        const message = this._reglages.get_string('en-cours');
        this._etat.visible = message !== '';
        this._etat.label.text = `En cours : ${message}`;
        if (message)
            this._icone.add_style_class_name('thinkpad-morse-actif');
        else
            this._icone.remove_style_class_name('thinkpad-morse-actif');
    }

    _afficherMessages() {
        this._messages.removeAll();
        const messages = this._reglages.get_strv('messages');
        for (const message of messages)
            this._messages.addAction(message, () => this._led.envoyer(message));
        if (messages.length === 0)
            this._messages.addMenuItem(new PopupMenu.PopupMenuItem('Ajoute-les dans les réglages', {reactive: false}));
    }
});
