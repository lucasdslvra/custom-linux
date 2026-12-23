// Le flou de la barre, du dock, des menus et de la vue d'ensemble, sans travail en continu :
//  - barre, dock, widgets de bureau et vue d'ensemble montrent le fond d'écran, flouté une fois et gardé en mémoire ;
//  - un menu ou le sélecteur Alt + Tab montre ce qu'il y avait derrière lui quand il s'est ouvert.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import {BackgroundManager} from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {PopupMenu} from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {SwitcherPopup} from 'resource:///org/gnome/shell/ui/switcherPopup.js';

import {oublierPipeline, photographier} from './images.js';
import {oublierModele, Verre} from './verre.js';

const CLASSE = 'cupertino-verre'; // le thème enlève alors le fond de l'élément
const OMBRE = 'cupertino-ombre';
const NOM = 'cupertino-verre';
const CHARGEMENT = 150; // ms, le temps que GNOME place le nouveau fond d'écran
const RODAGE = 1500;    // ms, le temps que la première fenêtre s'affiche
const FONDU = 1200;     // ms, un peu plus que le fondu de GNOME entre deux fonds d'écran

export class Flou {
    constructor() {
        this._fonds = [];           // image floutée du fond d'écran, une par écran
        this._elements = new Set(); // tout ce qui a un verre en ce moment
        this._menus = new Map();    // contenu des menus affichés → menu
        this._injections = new InjectionManager();

        Main.layoutManager.connectObject('monitors-changed', () => this._suivreFonds(), this);
        Main.layoutManager.uiGroup.connectObject('child-added', (_g, acteur) => {
            if (estUnDock(acteur))
                this._vitrerFonds();
        }, this);
        // Les widgets de bureau arrivent et partent quand on veut.
        Main.layoutManager._backgroundGroup.connectObject('child-added', (_g, acteur) => {
            if (estUnWidget(acteur))
                this._vitrerFonds();
        }, this);
        Main.overview.connectObject(
            'showing', () => this._activerBarre(), 'hidden', () => this._activerBarre(), this);

        const flou = this;
        this._injections.overrideMethod(PopupMenu.prototype, 'open', ouvrir => function (...parametres) {
            if (!this.isOpen && !this.isEmpty())
                flou._vitrerMenu(this);
            return ouvrir.call(this, ...parametres);
        });
        this._injections.overrideMethod(SwitcherPopup.prototype, '_showImmediately', montrer => function () {
            // Encore invisible : il n'est pas sur la photo. Un Alt + Tab rapide ne passe jamais ici.
            if (this._initialDelayTimeoutId)
                flou._vitrerSelecteur(this, this._switcherList);
            return montrer.call(this);
        });
        this._suivreFonds();
        this._roder();
    }

    destroy() {
        global.display.disconnectObject(this);
        if (this._rodage)
            GLib.source_remove(this._rodage);
        this._rodage = 0;
        this._injections.clear();
        Main.layoutManager.disconnectObject(this);
        Main.layoutManager.uiGroup.disconnectObject(this);
        Main.layoutManager._backgroundGroup.disconnectObject(this);
        Main.overview.disconnectObject(this);
        this._oublierFonds();
        [...this._menus.values()].forEach(m => this._rangerMenu(m));
        [...this._elements].forEach(e => this._devitrer(e));
        oublierPipeline();
        oublierModele();
    }

    // La première photo avec des fenêtres est bien plus lente que les suivantes : on la fait
    // d'avance et on la jette, pour que le premier menu s'ouvre tout de suite.
    _roder() {
        if (!global.get_window_actors().length) {
            global.display.connectObject('window-created', () => {
                global.display.disconnectObject(this);
                this._programmerRodage();
            }, this);
            return;
        }
        this._programmerRodage();
    }

    _programmerRodage() {
        this._rodage = GLib.timeout_add(GLib.PRIORITY_LOW, RODAGE, () => {
            this._rodage = 0;
            try {
                photographier(Main.layoutManager.primaryMonitor);
            } catch (e) {
                console.warn(`Cupertino, flou : ${e}`);
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    // ---------- Fond d'écran ----------

    _suivreFonds() {
        this._oublierFonds();
        // Notre propre copie du fond d'écran : GNOME cache la sienne dans la vue d'ensemble.
        // Elle partage la même image en mémoire et reste cachée, sauf pendant la photo.
        this._groupe = new Clutter.Actor({opacity: 0});
        Main.layoutManager.uiGroup.insert_child_at_index(this._groupe, 0);
        this._gestionnaires = Main.layoutManager.monitors.map((_m, monitorIndex) => {
            const gestionnaire = new BackgroundManager({container: this._groupe, monitorIndex});
            gestionnaire.connect('loaded', () => this._bientot(CHARGEMENT));
            gestionnaire.connect('changed', () => {
                this._suivreDiaporama(gestionnaire);
                this._bientot(FONDU);
            });
            this._suivreDiaporama(gestionnaire);
            return gestionnaire;
        });
    }

    // Certains fonds changent peu à peu au fil de la journée, sans prévenir autrement.
    _suivreDiaporama({backgroundActor}) {
        const {background} = backgroundActor.content;
        background.connectObject('changed', () => this._bientot(FONDU), backgroundActor);
    }

    _oublierFonds() {
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = 0;
        this._gestionnaires?.forEach(g => g.destroy());
        this._gestionnaires = null;
        this._groupe?.destroy();
        this._groupe = null;
    }

    _bientot(delai) {
        this._groupe.show();
        if (this._minuterie)
            return;
        this._minuterie = GLib.timeout_add(GLib.PRIORITY_DEFAULT_IDLE, delai, () => {
            this._minuterie = 0;
            this._photographierFonds();
            return GLib.SOURCE_REMOVE;
        });
    }

    _photographierFonds() {
        const parent = this._groupe.get_parent();
        // Au premier plan juste le temps de la photo : rien n'est affiché à l'écran entre-temps.
        parent.set_child_above_sibling(this._groupe, null);
        this._groupe.opacity = 255;
        try {
            this._fonds = Main.layoutManager.monitors.map(m => photographier(m));
        } catch (e) {
            console.warn(`Cupertino, flou : ${e}`);
        } finally {
            this._groupe.opacity = 0;
            parent.set_child_below_sibling(this._groupe, null);
            this._groupe.hide();
        }
        this._vitrerFonds();
    }

    // ---------- Éléments posés sur le fond d'écran ----------

    _vitrerFonds() {
        if (!this._fonds.length)
            return;
        const principal = Main.layoutManager.primaryIndex;
        this._vitrer(Main.panel, [this._fonds[principal]]);
        this._vitrer(Main.layoutManager.overviewGroup, this._fonds);
        for (const widget of Main.layoutManager._backgroundGroup.get_children().filter(estUnWidget))
            this._vitrer(widget, [this._fonds[principal]]);
        for (const dock of Main.layoutManager.uiGroup.get_children().filter(estUnDock)) {
            const fond = trouver(dock, a => a.has_style_class_name?.('dash-background'));
            if (fond)
                this._vitrer(fond, [this._fonds[dock.monitorIndex ?? dock._monitorIndex] ?? this._fonds[principal]]);
        }
        this._activerBarre();
    }

    // Dans la vue d'ensemble, la barre est transparente.
    _activerBarre() {
        Main.panel.get_effect(NOM)?.set_enabled(!Main.overview.visible);
    }

    _vitrer(element, images) {
        let verre = element.get_effect(NOM);
        if (!verre) {
            verre = new Verre();
            element.add_effect_with_name(NOM, verre);
            element.add_style_class_name(CLASSE);
            element.connectObject('destroy', () => this._elements.delete(element), this);
            this._elements.add(element);
        }
        verre.poser(images);
    }

    _devitrer(element) {
        element.disconnectObject(this);
        element.remove_effect_by_name(NOM);
        element.remove_style_class_name(CLASSE);
        this._elements.delete(element);
    }

    // ---------- Menus ----------

    _vitrerMenu(menu) {
        const {box: boite, actor: acteur} = menu;
        // Un menu qui se ferme ne doit pas rester sur la photo du suivant.
        const caches = [...this._menus.keys()].map(b => [b, b.opacity]);
        caches.forEach(([b]) => (b.opacity = 0));
        try {
            this._vitrer(boite, [photographier(ecranDe(menu.sourceActor))]);
        } catch (e) {
            // Sans verre, le menu garde le fond du thème.
            console.warn(`Cupertino, flou : ${e}`);
            return;
        } finally {
            caches.forEach(([b, opacite]) => (b.opacity = opacite));
        }
        // Le thème donne à chaque menu son arrondi : l'ombre prend le même.
        const rayon = boite.get_theme_node().get_border_radius(St.Corner.TOPLEFT) / echelle();
        const cadre = boite.get_parent();
        cadre.add_style_class_name(OMBRE);
        cadre.style = `border-radius: ${rayon}px;`;
        this._menus.set(boite, menu);
        acteur.disconnectObject(this);
        acteur.connectObject(
            'hide', () => this._rangerMenu(menu),
            'destroy', () => this._menus.delete(boite), this);
    }

    // Le sélecteur est détruit à la fermeture : son image part avec lui.
    _vitrerSelecteur(selecteur, liste) {
        // Certains sélecteurs de GNOME n'ont pas de panneau.
        if (!liste?.has_style_class_name('switcher-list'))
            return;
        try {
            this._vitrer(liste, [photographier(Main.layoutManager.primaryMonitor)]);
        } catch (e) {
            console.warn(`Cupertino, flou : ${e}`);
            return;
        }
        // Le sélecteur couvre tout l'écran : l'ombre du panneau est un élément à part, juste dessous.
        const rayon = liste.get_theme_node().get_border_radius(St.Corner.TOPLEFT) / echelle();
        const ombre = new St.Widget({style_class: OMBRE, style: `border-radius: ${rayon}px;`});
        ombre.add_constraint(new Clutter.BindConstraint({source: liste, coordinate: Clutter.BindCoordinate.ALL}));
        selecteur.get_parent().insert_child_below(ombre, selecteur);
        selecteur.bind_property('opacity', ombre, 'opacity', GObject.BindingFlags.SYNC_CREATE);
        selecteur.connect('destroy', () => ombre.destroy());
    }

    // Menu fermé : on libère son image.
    _rangerMenu({box: boite, actor: acteur}) {
        this._menus.delete(boite);
        acteur.disconnectObject(this);
        const cadre = boite.get_parent();
        cadre.remove_style_class_name(OMBRE);
        cadre.style = null;
        this._devitrer(boite);
    }
}

function echelle() {
    return St.ThemeContext.get_for_stage(global.stage).scale_factor;
}

function estUnDock(acteur) {
    return acteur.name === 'dashtodockContainer';
}

// Carte de l'extension widgets-bureau.
function estUnWidget(acteur) {
    return Boolean(acteur.has_style_class_name?.('wb-verre'));
}

function trouver(acteur, condition) {
    if (condition(acteur))
        return acteur;
    for (const enfant of acteur.get_children()) {
        const resultat = trouver(enfant, condition);
        if (resultat)
            return resultat;
    }
    return null;
}

function ecranDe(acteur) {
    const {monitors, primaryMonitor, currentMonitor, dummyCursor} = Main.layoutManager;
    if (!acteur?.mapped)
        return currentMonitor ?? primaryMonitor;
    // Un clic droit place dummyCursor juste avant d'ouvrir le menu : sa place à l'écran n'est pas encore à jour.
    const [x, y] = acteur === dummyCursor ? acteur.get_position() : acteur.get_transformed_position();
    return monitors.find(m => x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height) ?? primaryMonitor;
}
