import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Apparence} from './apparence.js';
import {Boutons} from './boutons.js';
import {Opacite} from './opacite.js';

export default class extends Extension {
    enable() {
        this._modules = [new Apparence(), new Opacite(), new Boutons()];
    }

    disable() {
        this._modules?.forEach(m => m.destroy());
        this._modules = null;
    }
}
