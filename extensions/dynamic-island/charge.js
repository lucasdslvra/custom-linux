// La batterie, lue auprès d'UPower. Émet « change » à chaque mesure, et « evenement » quand on
// branche ou débranche le PC, quand la batterie est pleine et quand elle devient faible.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {EventEmitter} from 'resource:///org/gnome/shell/misc/signals.js';

const EN_CHARGE = 1;
const PLEINE = 4;
const SEUILS = [20, 10, 5];
// UPower met un instant à dire si la batterie se charge vraiment.
const ATTENTE_MS = 1200;

export class Charge extends EventEmitter {
    constructor() {
        super();
        this._annuler = new Gio.Cancellable();
        this.presente = false;
        this._connecter().catch(e => {
            if (!this._annuler.is_cancelled())
                console.warn(`Dynamic Island : batterie illisible (${e.message})`);
        });
    }

    destroy() {
        this._annuler.cancel();
        if (this._attente)
            GLib.source_remove(this._attente);
        this._attente = 0;
        this._batterie?.disconnectObject(this);
        this._secteur?.disconnectObject(this);
        this._batterie = null;
        this._secteur = null;
    }

    get icone() {
        const palier = Math.round(this.pourcent / 10) * 10;
        if (this.branchee && palier === 100)
            return 'battery-level-100-charged-symbolic';
        return `battery-level-${palier}${this.branchee ? '-charging' : ''}-symbolic`;
    }

    // Par exemple « Pleine dans 42 min ». Vide si le temps n'est pas connu.
    get detail() {
        if (this.etat === EN_CHARGE)
            return this._pleine > 0 ? `Pleine dans ${temps(this._pleine)}` : 'En charge';
        if (this.branchee)
            return 'Branché';
        return this._vide > 0 ? `Encore ${temps(this._vide)}` : '';
    }

    async _connecter() {
        const ouvrir = (chemin, nom) => new Promise((resolve, reject) => {
            Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null,
                'org.freedesktop.UPower', chemin, nom, this._annuler, (_source, resultat) => {
                    try {
                        resolve(Gio.DBusProxy.new_for_bus_finish(resultat));
                    } catch (e) {
                        reject(e);
                    }
                });
        });
        const [batterie, secteur] = await Promise.all([
            ouvrir('/org/freedesktop/UPower/devices/DisplayDevice', 'org.freedesktop.UPower.Device'),
            ouvrir('/org/freedesktop/UPower', 'org.freedesktop.UPower'),
        ]);
        if (this._annuler.is_cancelled())
            return;
        this._batterie = batterie;
        this._secteur = secteur;
        this._lire();
        batterie.connectObject('g-properties-changed', () => this._comparer(), this);
        secteur.connectObject('g-properties-changed', () => this._comparer(), this);
        this.emit('change');
    }

    _lire() {
        const lire = (proxy, nom, defaut) => proxy.get_cached_property(nom)?.unpack() ?? defaut;
        this.presente = lire(this._batterie, 'IsPresent', false);
        this.pourcent = Math.round(lire(this._batterie, 'Percentage', 0));
        this.etat = lire(this._batterie, 'State', 0);
        this._pleine = Number(lire(this._batterie, 'TimeToFull', 0));
        this._vide = Number(lire(this._batterie, 'TimeToEmpty', 0));
        this.branchee = !lire(this._secteur, 'OnBattery', false);
    }

    _comparer() {
        const {presente, pourcent, branchee, etat} = this;
        this._lire();
        this.emit('change');
        if (!presente || !this.presente)
            return;

        if (branchee !== this.branchee) {
            if (this._attente)
                GLib.source_remove(this._attente);
            this._attente = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ATTENTE_MS, () => {
                this._attente = 0;
                this._signaler();
                return GLib.SOURCE_REMOVE;
            });
        } else if (this._attente) {
            // L'annonce du branchement arrive et dira tout.
        } else if (this.branchee && etat === EN_CHARGE && this.etat === PLEINE) {
            this._signaler();
        } else if (!this.branchee && SEUILS.some(s => pourcent > s && this.pourcent <= s)) {
            this.emit('evenement', {texte: 'Batterie faible', icone: this.icone, classe: 'ile-rouge'});
        }
    }

    _signaler() {
        let texte = 'Sur batterie';
        if (this.branchee)
            texte = {[EN_CHARGE]: 'En charge', [PLEINE]: 'Chargée'}[this.etat] ?? 'Branché';
        let classe = this.branchee ? 'ile-vert' : '';
        if (!this.branchee && this.pourcent <= SEUILS[0])
            classe = 'ile-rouge';
        this.emit('evenement', {texte, icone: this.icone, classe});
    }
}

function temps(secondes) {
    const minutes = Math.max(1, Math.round(secondes / 60));
    const h = Math.floor(minutes / 60);
    return h ? `${h} h ${String(minutes % 60).padStart(2, '0')}` : `${minutes} min`;
}
