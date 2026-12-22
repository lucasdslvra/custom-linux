import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {Lecteur} from './lecteur.js';
import {Panneau} from './panneau.js';
import {Pochette} from './pochette.js';
import {Titre} from './titre.js';

export default class extends Extension {
    enable() {
        this._lecteur = new Lecteur();
        this._pochette = new Pochette(this._lecteur);
        this._titre = new Titre(this._lecteur, this._pochette, this.uuid);
        this._panneau = new Panneau(this._lecteur, this._pochette);
    }

    disable() {
        for (const nom of ['_panneau', '_titre', '_pochette', '_lecteur']) {
            this[nom]?.destroy();
            this[nom] = null;
        }
    }
}
