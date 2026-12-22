// Prend la place du grand indicateur de GNOME pour le volume, le micro et la luminosité.
// Il garde les messages sans niveau, les autres écrans et le plein écran.
import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class Niveaux {
    constructor(ile, reglages) {
        this._injections = new InjectionManager();
        this._injections.overrideMethod(Main.osdWindowManager, '_showOsdWindow', original =>
            function (ecran, icone, texte, niveau, maximum) {
                const pris = typeof niveau === 'number' && ecran === Main.layoutManager.primaryIndex &&
                    reglages.get_boolean('niveaux') && ile.disponible;
                if (pris) {
                    this._osdWindows[ecran]?.cancel();
                    ile.montrerNiveau(icone, niveau, Math.max(1, maximum ?? 1));
                } else {
                    original.call(this, ecran, icone, texte, niveau, maximum);
                }
            });
    }

    destroy() {
        this._injections.clear();
    }
}
