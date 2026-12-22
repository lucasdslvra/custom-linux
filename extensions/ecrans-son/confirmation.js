// « Garder cette disposition ? », avec un compte à rebours. Sans réponse, c'est non.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';

import * as Dialog from 'resource:///org/gnome/shell/ui/dialog.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';

export const Confirmation = GObject.registerClass(
class Confirmation extends ModalDialog.ModalDialog {
    _init(nom, secondes) {
        super._init();
        this._secondes = secondes;
        this._contenu = new Dialog.MessageDialogContent({title: `Garder « ${nom} » ?`, description: this._phrase()});
        this.contentLayout.add_child(this._contenu);
        this.addButton({label: 'Revenir en arrière', action: () => this.repondre(false), key: Clutter.KEY_Escape});
        this.addButton({label: 'Garder', action: () => this.repondre(true), default: true});
    }

    demander() {
        return new Promise(resolve => {
            this._resoudre = resolve;
            this._minuteur = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
                this._secondes--;
                if (this._secondes > 0) {
                    this._contenu.description = this._phrase();
                    return GLib.SOURCE_CONTINUE;
                }
                this._minuteur = 0;
                this.repondre(false);
                return GLib.SOURCE_REMOVE;
            });
            if (!this.open())
                this.repondre(false);
        });
    }

    repondre(garder) {
        if (this._minuteur)
            GLib.source_remove(this._minuteur);
        this._minuteur = 0;
        this._resoudre?.(garder);
        this._resoudre = null;
        this.close();
    }

    _phrase() {
        const s = this._secondes > 1 ? 's' : '';
        return `Sans réponse, l’ancienne disposition revient dans ${this._secondes} seconde${s}.`;
    }
});
