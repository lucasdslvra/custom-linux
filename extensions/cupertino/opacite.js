// Sans flou, le verre laisse trop voir ce qu'il y a derrière. Blur my Shell se coupe en
// économie d'énergie : on ajoute alors la classe « cupertino-opaque », que le thème
// utilise pour rendre les menus, le dock et les notifications opaques.
import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

const BLUR = 'blur-my-shell@aunetx';
const CLASSE = 'cupertino-opaque';

export class Opacite {
    constructor() {
        this._energie = Gio.PowerProfileMonitor.dup_default();
        this._energie.connectObject('notify::power-saver-enabled', () => this._appliquer(), this);
        Main.extensionManager.connectObject('extension-state-changed', (_m, extension) => {
            if (extension.uuid === BLUR)
                this._appliquer();
        }, this);
        this._appliquer();
    }

    destroy() {
        this._energie.disconnectObject(this);
        Main.extensionManager.disconnectObject(this);
        this._energie = null;
        Main.layoutManager.uiGroup.remove_style_class_name(CLASSE);
    }

    _appliquer() {
        const flou = Main.extensionManager.lookup(BLUR)?.state === ExtensionState.ACTIVE;
        if (this._energie.power_saver_enabled || !flou)
            Main.layoutManager.uiGroup.add_style_class_name(CLASSE);
        else
            Main.layoutManager.uiGroup.remove_style_class_name(CLASSE);
    }
}
