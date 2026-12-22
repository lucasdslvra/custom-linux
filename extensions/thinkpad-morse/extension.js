import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Led} from './led.js';
import {MorseIndicator} from './menu.js';

export default class ThinkpadMorseExtension extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._led = new Led(this._reglages);
        this._indicator = new MorseIndicator(this._led, this._reglages, () => this.openPreferences());
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        Main.wm.addKeybinding('raccourci', this._reglages, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW, () => this._led.basculer());
    }

    disable() {
        Main.wm.removeKeybinding('raccourci');
        this._indicator?.destroy();
        this._indicator = null;
        this._led?.destroy();
        this._led = null;
        this._reglages = null;
    }
}
