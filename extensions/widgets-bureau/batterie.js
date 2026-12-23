// Les batteries du PC et des appareils sans fil. UPower prévient quand un niveau change : rien n'est relu en boucle.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {boite, texte} from './elements.js';

const UPOWER = 'org.freedesktop.UPower';
const CHEMIN = '/org/freedesktop/UPower';
const NOMBRE = 4;
const EN_CHARGE = 1;
const FAIBLE = 20;
const VERT = [.19, .82, .35];
const ROUGE = [1, .27, .23];

// Types d'appareils d'UPower.
const ICONES = {
    5: 'input-mouse-symbolic', 6: 'input-keyboard-symbolic', 8: 'phone-symbolic', 10: 'input-tablet-symbolic',
    12: 'input-gaming-symbolic', 14: 'input-touchpad-symbolic', 17: 'audio-headset-symbolic',
    18: 'audio-speakers-symbolic', 19: 'audio-headphones-symbolic',
};

export class Batterie {
    constructor(_extension, bureau) {
        this._annuler = new Gio.Cancellable();
        this._appareils = new Map(); // chemin → proxy ; le PC arrive en premier
        this._carte = bureau.ajouter('batterie', 'Batteries', () =>
            Shell.AppSystem.get_default().lookup_app('gnome-power-panel.desktop')?.activate());
        this._afficher();
        this._connecter().catch(e => {
            if (!this._annuler.is_cancelled())
                console.warn(`Widgets de bureau, batterie : ${e.message}`);
        });
    }

    destroy() {
        this._annuler.cancel();
        this._upower?.disconnectObject(this);
        this._appareils.forEach(p => p.disconnectObject(this));
        this._appareils.clear();
        this._carte.destroy();
    }

    async _connecter() {
        this._upower = await ouvrir(CHEMIN, UPOWER, this._annuler);
        this._upower.connectObject('g-signal', (_p, _emetteur, signal, parametres) => {
            const [chemin] = parametres.deepUnpack();
            if (signal === 'DeviceAdded') {
                this._ajouter(chemin);
            } else if (signal === 'DeviceRemoved') {
                this._appareils.get(chemin)?.disconnectObject(this);
                this._appareils.delete(chemin);
                this._afficher();
            }
        }, this);
        // DisplayDevice résume la ou les batteries du PC.
        await this._ajouter(`${CHEMIN}/devices/DisplayDevice`);
        const reponse = await new Promise((resolve, reject) => {
            this._upower.call('EnumerateDevices', null, Gio.DBusCallFlags.NONE, -1, this._annuler, (p, resultat) => {
                try {
                    resolve(p.call_finish(resultat));
                } catch (e) {
                    reject(e);
                }
            });
        });
        const [chemins] = reponse.deepUnpack();
        await Promise.all(chemins.map(c => this._ajouter(c)));
    }

    async _ajouter(chemin) {
        try {
            const proxy = await ouvrir(chemin, `${UPOWER}.Device`, this._annuler);
            const pc = chemin.endsWith('/DisplayDevice');
            // Les batteries du PC sont déjà dans DisplayDevice.
            if (this._annuler.is_cancelled() || this._appareils.has(chemin) || !(pc || lire(proxy, 'Type') > 4))
                return;
            this._appareils.set(chemin, proxy);
            proxy.connectObject('g-properties-changed', () => this._afficher(), this);
            this._afficher();
        } catch (e) {
            // L'appareil a pu partir entre-temps.
            if (!this._annuler.is_cancelled())
                console.debug(`Widgets de bureau, batterie : ${e.message}`);
        }
    }

    _afficher() {
        const vue = [...this._appareils.values()].filter(p => lire(p, 'IsPresent')).slice(0, NOMBRE).map(p => {
            const type = lire(p, 'Type');
            return {
                icone: type > 4 ? ICONES[type] ?? 'battery-symbolic' : 'computer-symbolic',
                nom: type > 4 ? lire(p, 'Model') || 'Appareil' : 'Ce PC',
                niveau: Math.round(lire(p, 'Percentage') ?? 0),
                charge: lire(p, 'State') === EN_CHARGE,
            };
        });
        const cle = JSON.stringify(vue);
        if (cle === this._cle)
            return;
        this._cle = cle;
        this._carte.montrer(dessiner(vue));
        this._carte.accessible_name = `Batteries : ${vue.map(v => `${v.nom} ${v.niveau} %`).join(', ') || 'aucune'}`;
    }
}

function dessiner(vue) {
    if (!vue.length) {
        const message = texte('Aucune batterie', 'wb-petit', 170);
        message.set({x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
        return message;
    }
    // Un seul appareil : un grand anneau. Sinon, deux par ligne.
    if (vue.length === 1)
        return centrer(appareil(vue[0], true));
    const lignes = [];
    for (let i = 0; i < vue.length; i += 2)
        lignes.push(centrer(boite('wb-anneaux', false, vue.slice(i, i + 2).map(v => appareil(v, false)))));
    return centrer(boite('wb-anneaux', true, lignes));
}

function appareil({icone, niveau, charge}, grand) {
    const anneau = new St.DrawingArea({style_class: grand ? 'wb-anneau wb-grand' : 'wb-anneau'});
    anneau.connect('repaint', () => tracer(anneau, niveau));
    const symbole = centrer(new St.Icon({icon_name: icone, icon_size: grand ? 32 : 18}));
    symbole.set({x_expand: true, y_expand: true});
    const cadre = centrer(new St.Widget({layout_manager: new Clutter.BinLayout()}));
    cadre.add_child(anneau);
    cadre.add_child(symbole);
    const valeur = [texte(`${niveau} %`, grand ? 'wb-niveau wb-grand' : 'wb-niveau')];
    if (charge) {
        valeur.unshift(centrer(new St.Icon({
            icon_name: 'thunderbolt-symbolic', style_class: 'wb-eclair', icon_size: grand ? 16 : 11,
        })));
    }
    return boite('', true, [cadre, centrer(boite(grand ? 'wb-valeur wb-grand' : 'wb-valeur', false, valeur))]);
}

function centrer(acteur) {
    acteur.set({x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER});
    return acteur;
}

function tracer(anneau, niveau) {
    const cr = anneau.get_context();
    const [largeur, hauteur] = anneau.get_surface_size();
    const epaisseur = largeur * .1;
    const rayon = (Math.min(largeur, hauteur) - epaisseur) / 2;
    const haut = -Math.PI / 2;
    cr.setLineWidth(epaisseur);
    cr.setLineCap(1); // bouts arrondis
    cr.setSourceRGBA(.5, .5, .5, .3);
    cr.arc(largeur / 2, hauteur / 2, rayon, 0, 2 * Math.PI);
    cr.stroke();
    if (niveau > 0) {
        cr.setSourceRGBA(...niveau <= FAIBLE ? ROUGE : VERT, 1);
        cr.arc(largeur / 2, hauteur / 2, rayon, haut, haut + 2 * Math.PI * niveau / 100);
        cr.stroke();
    }
    cr.$dispose();
}

function lire(proxy, nom) {
    return proxy.get_cached_property(nom)?.unpack() ?? null;
}

function ouvrir(chemin, nom, annuler) {
    return new Promise((resolve, reject) => {
        Gio.DBusProxy.new_for_bus(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, null, UPOWER, chemin, nom, annuler,
            (_source, resultat) => {
                try {
                    resolve(Gio.DBusProxy.new_for_bus_finish(resultat));
                } catch (e) {
                    reject(e);
                }
            });
    });
}
