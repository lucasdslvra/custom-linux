// Choisit entre le verre et des fonds opaques.
//  - En temps normal, flou.js floute la barre, le dock et les menus.
//  - En économie d'énergie, tout devient presque opaque : classe « cupertino-opaque » du thème.
//  - Si Blur my Shell est active, elle s'occupe du flou et on la laisse faire.
import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ExtensionState} from 'resource:///org/gnome/shell/misc/extensionUtils.js';

import {Flou} from './flou.js';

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
        this._flou?.destroy();
        this._flou = null;
        Main.layoutManager.uiGroup.remove_style_class_name(CLASSE);
    }

    _appliquer() {
        const economie = this._energie.power_saver_enabled;
        const blurMyShell = Main.extensionManager.lookup(BLUR)?.state === ExtensionState.ACTIVE;
        if (economie)
            Main.layoutManager.uiGroup.add_style_class_name(CLASSE);
        else
            Main.layoutManager.uiGroup.remove_style_class_name(CLASSE);

        const verre = !economie && !blurMyShell;
        if (verre && !this._flou) {
            this._flou = new Flou();
        } else if (!verre && this._flou) {
            this._flou.destroy();
            this._flou = null;
        }
    }
}
