// Le bouton des réglages rapides et son menu.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {QuickMenuToggle} from 'resource:///org/gnome/shell/ui/quickSettings.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;

const CHOIX = [
    {nom: 'Au bureau', limite: {debut: 55, fin: 60}},
    {nom: 'Au quotidien', limite: {debut: 75, fin: 80}},
    {nom: 'Sans limite', limite: null},
];
const PAS = 5;
const DEBUT = {min: 40, max: 90};
const FIN = {min: 45, max: 95};
const PAUSE = 800; // ms sans bouger le curseur au clavier ou à la molette avant d'appliquer

const nombre = (valeur, decimales = 0) => valeur.toFixed(decimales).replace('.', ',');
const borner = (valeur, {min, max}) => Math.min(max, Math.max(min, valeur));

function duree(heures) {
    const minutes = Math.max(1, Math.round(heures * 60));
    const h = Math.floor(minutes / 60);
    return h ? `${h} h ${String(minutes % 60).padStart(2, '0')}` : `${minutes} min`;
}

const Mesure = GObject.registerClass(
class Mesure extends St.BoxLayout {
    _init() {
        super._init({orientation: VERTICAL, style_class: 'batterie-carte batterie-mesure', x_expand: true});
        this._valeur = new St.Label({style_class: 'batterie-valeur', x_align: CENTRE});
        this._nom = new St.Label({style_class: 'batterie-petit', x_align: CENTRE});
        this.add_child(this._valeur);
        this.add_child(this._nom);
    }

    montrer(nom, valeur) {
        this._nom.text = nom;
        this._valeur.text = valeur ?? '';
        this.visible = valeur !== null;
    }
});

// Un curseur de seuil. surValeur(pourcent, fini) : fini quand il faut l'appliquer.
const Curseur = GObject.registerClass(
class Curseur extends St.BoxLayout {
    _init(nom, bornes, surValeur) {
        super._init({orientation: VERTICAL, style_class: 'batterie-curseur', x_expand: true});
        this._bornes = bornes;
        this._minuteur = 0;
        this._glisse = false;
        this._interne = false;

        const entete = new St.BoxLayout({x_expand: true});
        entete.add_child(new St.Label({text: nom, x_expand: true}));
        this._texte = new St.Label({style_class: 'batterie-pourcent'});
        entete.add_child(this._texte);
        this.add_child(entete);

        this._curseur = new Slider(0);
        this._curseur.accessible_name = nom;
        this.add_child(this._curseur);

        const valeur = () => {
            const {min, max} = bornes;
            return Math.round((min + this._curseur.value * (max - min)) / PAS) * PAS;
        };
        this._curseur.connect('drag-begin', () => {
            this._glisse = true;
            return Clutter.EVENT_PROPAGATE;
        });
        this._curseur.connect('drag-end', () => {
            this._glisse = false;
            this._oublier();
            surValeur(valeur(), true);
        });
        this._curseur.connect('notify::value', () => {
            if (this._interne)
                return;
            surValeur(valeur(), false);
            this._oublier();
            if (this._glisse)
                return;
            this._minuteur = GLib.timeout_add(GLib.PRIORITY_DEFAULT, PAUSE, () => {
                this._minuteur = 0;
                surValeur(valeur(), true);
                return GLib.SOURCE_REMOVE;
            });
        });
        this.connect('destroy', () => this._oublier());
    }

    // Vrai tant que le réglage n'est pas terminé.
    get occupe() {
        return this._glisse || this._minuteur !== 0;
    }

    ecrire(pourcent) {
        this._texte.text = `${pourcent} %`;
    }

    placer(pourcent) {
        const {min, max} = this._bornes;
        this._interne = true;
        this._curseur.value = (borner(pourcent, this._bornes) - min) / (max - min);
        this._interne = false;
    }

    _oublier() {
        if (this._minuteur)
            GLib.source_remove(this._minuteur);
        this._minuteur = 0;
    }
});

export const Tuile = GObject.registerClass(
class Tuile extends QuickMenuToggle {
    _init(limite) {
        super._init({title: 'Batterie', iconName: 'battery-symbolic', menuButtonAccessibleName: 'Ouvrir le menu Batterie'});
        this._limite = limite;
        this._brouillon = null;
        this._moyenne = null;

        this.connect('clicked', () => this._basculer());
        this._composer();
        this.montrer();
    }

    // Bleu : limite active. Un clic lance la charge complète, un autre remet la limite.
    _basculer() {
        if (this._limite.active)
            this._limite.chargerAFond();
        else
            this._limite.remettre();
    }

    _composer() {
        const contenu = new St.BoxLayout({
            orientation: VERTICAL, style_class: 'batterie-colonne batterie-contenu', x_expand: true,
        });
        this.menu.box.add_child(contenu);

        const mesures = new St.BoxLayout({style_class: 'batterie-rangee', x_expand: true});
        mesures.layout_manager.homogeneous = true;
        [this._watts, this._usure, this._cycles] = [new Mesure(), new Mesure(), new Mesure()];
        for (const m of [this._watts, this._usure, this._cycles])
            mesures.add_child(m);
        contenu.add_child(mesures);
        this._capacite = new St.Label({style_class: 'batterie-discret', x_align: CENTRE});
        contenu.add_child(this._capacite);

        this._message = new St.Label({style_class: 'batterie-carte'});
        this._message.clutter_text.line_wrap = true;
        this._message.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        contenu.add_child(this._message);

        this._reglages = new St.BoxLayout({orientation: VERTICAL, style_class: 'batterie-colonne', x_expand: true});
        contenu.add_child(this._reglages);
        this._reglages.add_child(new St.Label({text: 'Limite de charge', style_class: 'batterie-titre'}));

        const rangee = new St.BoxLayout({style_class: 'batterie-rangee', x_expand: true});
        rangee.layout_manager.homogeneous = true;
        this._choix = CHOIX.map(({nom, limite}) => {
            const textes = new St.BoxLayout({orientation: VERTICAL, x_align: CENTRE});
            const niveau = `${limite?.fin ?? 100} %`;
            textes.add_child(new St.Label({text: niveau, style_class: 'batterie-niveau', x_align: CENTRE}));
            textes.add_child(new St.Label({text: nom, style_class: 'batterie-petit', x_align: CENTRE}));
            const bouton = new St.Button({
                style_class: 'batterie-choix', child: textes, can_focus: true, x_expand: true,
                accessible_name: `${niveau}, ${nom}`,
            });
            bouton.connect('clicked', () => this._limite.choisir(limite));
            rangee.add_child(bouton);
            return bouton;
        });
        this._reglages.add_child(rangee);

        const curseurs = new St.BoxLayout({orientation: VERTICAL, style_class: 'batterie-carte', x_expand: true});
        this._debut = new Curseur('Reprend sous', DEBUT, (v, fini) => this._regler('debut', v, fini));
        this._fin = new Curseur('S’arrête à', FIN, (v, fini) => this._regler('fin', v, fini));
        curseurs.add_child(this._debut);
        curseurs.add_child(this._fin);
        this._reglages.add_child(curseurs);

        this._complete = new St.Button({style_class: 'batterie-bouton', can_focus: true, x_expand: true});
        this._complete.connect('clicked', () => this._basculer());
        this._reglages.add_child(this._complete);
        this._note = new St.Label({style_class: 'batterie-discret', x_align: CENTRE});
        this._reglages.add_child(this._note);
    }

    // Les deux seuils restent séparés : l'un pousse l'autre.
    _regler(cle, valeur, fini) {
        const {debut, fin} = this._brouillon ?? this._limite.active ?? this._limite.choisie;
        this._brouillon = cle === 'debut'
            ? {debut: valeur, fin: Math.max(fin, valeur + PAS)}
            : {debut: Math.min(debut, valeur - PAS), fin: valeur};
        this._debut.ecrire(this._brouillon.debut);
        this._fin.ecrire(this._brouillon.fin);
        if (cle === 'debut')
            this._fin.placer(this._brouillon.fin);
        else
            this._debut.placer(this._brouillon.debut);
        if (!fini)
            return;
        const voulue = this._brouillon;
        this._limite.choisir(voulue).then(() => {
            // Un autre réglage a pu commencer entre-temps.
            if (this._brouillon === voulue)
                this._brouillon = null;
            if (!this._limite.detruit)
                this.montrer();
        });
    }

    montrer() {
        const {batterie: b, active, choisie, complete, empechement} = this._limite;
        this.visible = b !== null;
        if (!b)
            return;

        this.checked = active !== null;
        this.subtitle = complete ? 'Vers 100 %' : active ? `Limite à ${active.fin} %` : 'Sans limite';
        this.iconName = icone(b, active);
        this.menu.setHeader(this.iconName, `Batterie à ${b.niveau} %`, this._etat(b, complete));

        this._watts.montrer(b.etat === 'Charging' ? 'Charge' : 'Consommation', b.watts > 0.05 ? `${nombre(b.watts, 1)} W` : '–');
        this._usure.montrer('Usure', b.usure === null ? null : `${nombre(b.usure)} %`);
        this._cycles.montrer('Cycles', b.cycles === null ? null : `${b.cycles}`);
        this._capacite.visible = b.usure !== null;
        this._capacite.text = b.usure === null ? ''
            : `${nombre(b.pleine, 1)} Wh aujourd’hui, ${nombre(b.neuve, 1)} Wh à neuf`;

        this._message.visible = empechement !== null;
        this._message.text = empechement ?? '';
        this._reglages.visible = empechement === null;

        CHOIX.forEach(({limite}, i) => {
            this._choix[i].checked = !complete && (limite === null
                ? active === null : active?.debut === limite.debut && active?.fin === limite.fin);
        });
        if (!this._brouillon && !this._debut.occupe && !this._fin.occupe) {
            const {debut, fin} = active ?? choisie;
            this._debut.ecrire(debut);
            this._debut.placer(debut);
            this._fin.ecrire(fin);
            this._fin.placer(fin);
        }
        this._complete.visible = this._note.visible = complete || active !== null;
        this._complete.label = complete ? 'Annuler la charge complète' : 'Charge complète';
        this._note.text = `Une seule fois, puis retour à ${choisie.fin} %`;
    }

    _etat(b, complete) {
        // Les watts sautent d'une lecture à l'autre : la moyenne stabilise la durée.
        if (b.etat !== this._dernierEtat)
            this._moyenne = null;
        this._dernierEtat = b.etat;
        this._moyenne = this._moyenne === null ? b.watts : 0.8 * this._moyenne + 0.2 * b.watts;
        const calculable = this._moyenne > 0.5 && b.reste !== null;

        if (b.etat === 'Discharging') {
            if (complete)
                return 'Charge complète dès que tu branches';
            return calculable ? `Reste environ ${duree(b.reste / this._moyenne)}` : 'Sur batterie';
        }
        if (b.etat === 'Charging') {
            const but = b.fin ?? 100;
            const manque = (b.pleine ?? 0) * but / 100 - (b.reste ?? 0);
            return calculable && manque > 0 ? `${but} % dans environ ${duree(manque / this._moyenne)}` : 'En charge';
        }
        return b.etat === 'Full' ? 'Pleine' : 'Branchée, charge en pause';
    }
});

function icone(b, active) {
    if (b.etat === 'Full' && b.niveau >= 95)
        return 'battery-level-100-charged-symbolic';
    const niveau = 10 * Math.floor(b.niveau / 10);
    if (b.etat === 'Charging')
        return niveau === 100 ? 'battery-level-100-charged-symbolic' : `battery-level-${niveau}-charging-symbolic`;
    return `battery-level-${niveau}${b.etat !== 'Discharging' && active ? '-plugged-in' : ''}-symbolic`;
}
