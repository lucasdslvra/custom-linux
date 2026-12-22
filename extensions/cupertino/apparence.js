// Fait suivre tout le thème au bouton « Style sombre » de GNOME.
// Ce bouton ne change que les applis récentes : ici on change aussi la barre, les menus,
// les icônes, les applis plus anciennes et la teinte du flou.
import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const USER_THEME = 'user-theme@gnome-shell-extensions.gcampax.github.com';
const BLUR = 'blur-my-shell@aunetx';

export class Apparence {
    constructor() {
        this._interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._interface.connectObject('changed::color-scheme', () => this._appliquer(), this);
        // Les autres extensions peuvent démarrer après celle-ci.
        Main.extensionManager.connectObject('extension-state-changed', (_m, extension) => {
            if (extension.uuid === USER_THEME || extension.uuid === BLUR)
                this._appliquer();
        }, this);
        this._appliquer();
    }

    destroy() {
        this._interface.disconnectObject(this);
        Main.extensionManager.disconnectObject(this);
        this._interface = null;
    }

    _appliquer() {
        const sombre = this._interface.get_string('color-scheme') === 'prefer-dark';
        const theme = sombre ? 'Cupertino-Dark' : 'Cupertino-Light';

        // On ne touche qu'aux réglages déjà sur Cupertino, pour respecter un autre choix.
        for (const cle of ['gtk-theme', 'icon-theme'])
            remplacer(this._interface, cle, 'Cupertino-', theme);
        remplacer(reglages(USER_THEME), 'name', 'Cupertino-', theme);

        const flou = reglages(BLUR);
        if (flou) {
            const n = sombre ? 'sombre' : 'clair';
            const menus = flou.get_child('popup');
            if (remplacer(menus, 'pipeline', 'pipeline_tahoe_', `pipeline_tahoe_${n}`))
                menus.set_int('style-popup', sombre ? 2 : 1);
            // Ici Blur my Shell compte autrement : 0 clair, 1 sombre.
            const dossiers = flou.get_child('appfolder');
            if (remplacer(dossiers, 'pipeline', 'pipeline_tahoe_', `pipeline_tahoe_${n}`))
                dossiers.set_int('style-dialogs', sombre ? 1 : 0);
            remplacer(flou.get_child('dash-to-dock'), 'pipeline', 'pipeline_tahoe_', `pipeline_tahoe_dock_${n}`);
            remplacer(flou.get_child('overview'), 'pipeline', 'pipeline_default',
                sombre ? 'pipeline_default' : 'pipeline_default_light');
        }
    }
}

function reglages(uuid) {
    try {
        return Main.extensionManager.lookup(uuid)?.stateObj?.getSettings() ?? null;
    } catch {
        return null;
    }
}

// Renvoie true si le réglage appartenait bien au thème.
function remplacer(settings, cle, prefixe, valeur) {
    const actuel = settings?.get_string(cle);
    if (!actuel?.startsWith(prefixe))
        return false;
    if (actuel !== valeur)
        settings.set_string(cle, valeur);
    return true;
}
