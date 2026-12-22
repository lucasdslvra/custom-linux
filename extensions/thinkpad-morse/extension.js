import GObject from 'gi://GObject';
import St from 'gi://St';
import Gio from 'gi://Gio';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const HELPER = '/usr/local/bin/thinkpad-morse';

const MorseIndicator = GObject.registerClass(
class MorseIndicator extends PanelMenu.Button {
    _init() {
        super._init(0.0, 'ThinkPad Morse');

        this.add_child(new St.Icon({
            icon_name: 'media-record-symbolic',
            style_class: 'system-status-icon',
        }));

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

        // Bouton d'envoi
        const sendItem = new PopupMenu.PopupMenuItem('Envoyer en morse');
        sendItem.connect('activate', () => this._send());
        this.menu.addMenuItem(sendItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());

        // Bouton de remise à l'état de base
        const resetItem = new PopupMenu.PopupMenuItem('Remettre la LED normale');
        resetItem.connect('activate', () => this._run(['--stop']));
        this.menu.addMenuItem(resetItem);

        this.menu.connect('open-state-changed', (_menu, open) => {
            if (open)
                this._entry.grab_key_focus();
        });
    }

    _send() {
        const text = this._entry.get_text().trim();
        if (!text)
            return;
        this._run([text]);
        this.menu.close();
    }

    _run(args) {
        try {
            const proc = Gio.Subprocess.new(
                ['pkexec', HELPER, ...args],
                Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_PIPE
            );
            proc.communicate_utf8_async(null, null, (p, res) => {
                try {
                    const [, , stderr] = p.communicate_utf8_finish(res);
                    if (!p.get_successful())
                        Main.notify('ThinkPad Morse', stderr?.trim() || 'Erreur inconnue');
                } catch (e) {
                    console.error(e);
                }
            });
        } catch (e) {
            Main.notify('ThinkPad Morse', e.message);
        }
    }
});

export default class ThinkpadMorseExtension extends Extension {
    enable() {
        this._indicator = new MorseIndicator();
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
    }
}
