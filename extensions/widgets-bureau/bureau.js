// Le bureau : pose les cartes sur le fond d'écran, sous les fenêtres, et les laisse se déplacer.
import Atk from 'gi://Atk';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

// Tout est multiple de PAS : deux cartes posées côte à côte sont toujours alignées.
const PAS = 20;
const PETIT = 160;
const TAILLES = {meteo: [2 * PETIT + PAS, PETIT], agenda: [PETIT, PETIT], batterie: [PETIT, PETIT]};
// Au départ, un bloc en haut à gauche : la météo, puis l'agenda et les batteries dessous.
const DEPART = {meteo: [PAS, PAS], agenda: [PAS, 2 * PAS + PETIT], batterie: [2 * PAS + PETIT, 2 * PAS + PETIT]};
const DUREE = 180; // ms, pour se ranger sur la grille

export class Bureau {
    constructor(reglages, ouvrirReglages) {
        this._reglages = reglages;
        this._ouvrirReglages = ouvrirReglages;
        this._cartes = new Map();
        this._menus = new PopupMenu.PopupMenuManager(Main.layoutManager.uiGroup);
        reglages.connectObject('changed::positions', () => this._ranger(true), this);
        global.display.connectObject('workareas-changed', () => this._ranger(false), this);
        St.ThemeContext.get_for_stage(global.stage)
            .connectObject('notify::scale-factor', () => this._ranger(false), this);

        this._apparence = St.Settings.get();
        this._apparence.connectObject('notify::color-scheme', () => this._cartes.forEach(c => this._colorer(c)), this);

        const verifier = () => this._bientot();
        global.window_manager.connectObject('map', verifier, 'destroy', verifier, 'minimize', verifier,
            'unminimize', verifier, 'size-changed', verifier, 'switch-workspace', verifier, this);
        global.display.connectObject('window-entered-monitor', verifier, this);
        this._cache = couvert();
    }

    destroy() {
        this._reglages.disconnectObject(this);
        this._apparence.disconnectObject(this);
        global.display.disconnectObject(this);
        global.window_manager.disconnectObject(this);
        if (this._attente)
            GLib.source_remove(this._attente);
        St.ThemeContext.get_for_stage(global.stage).disconnectObject(this);
        this._menu?.destroy();
        [...this._cartes.values()].forEach(c => c.destroy());
    }

    // Ajoute la carte d'un widget. ouvrir() : ce que fait un clic.
    ajouter(nom, titre, ouvrir) {
        const carte = new Carte(nom, titre);
        this._cartes.set(nom, carte);
        carte.connect('destroy', () => this._cartes.delete(nom));
        carte.connect('clique', ouvrir);
        carte.connect('menu', () => this._ouvrirMenu(nom));
        carte.connect('depose', () => this._deposer(nom, carte));
        // Le groupe du fond d'écran est sous toutes les fenêtres, et caché dans la vue d'ensemble.
        Main.layoutManager._backgroundGroup.add_child(carte);
        this._placer(nom, carte, false);
        this._colorer(carte);
        carte.visible = !this._cache;
        return carte;
    }

    // Suit le bouton « Style sombre » de GNOME.
    _colorer(carte) {
        if (this._apparence.color_scheme === St.SystemColorScheme.PREFER_DARK)
            carte.remove_style_class_name('wb-clair');
        else
            carte.add_style_class_name('wb-clair');
    }

    // GNOME redessinerait les cartes à chaque image d'une vidéo ou d'une page affichée par-dessus.
    // On les cache donc tant qu'une fenêtre maximisée ou en plein écran les couvre.
    _bientot() {
        // Au calme, quand GNOME a fini d'ouvrir, de fermer ou de déplacer la fenêtre.
        this._attente ||= GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._attente = 0;
            this._cache = couvert();
            this._cartes.forEach(c => (c.visible = !this._cache));
            return GLib.SOURCE_REMOVE;
        });
    }

    _ranger(anime) {
        this._cartes.forEach((carte, nom) => this._placer(nom, carte, anime));
    }

    _placer(nom, carte, anime) {
        const zone = zoneDeTravail();
        if (!zone)
            return;
        const e = echelle();
        const [largeur, hauteur] = TAILLES[nom].map(t => t * e);
        carte.set_size(largeur, hauteur);
        const [x, y] = this._reglages.get_value('positions').deepUnpack()[nom] ?? DEPART[nom];
        // Sur un écran plus petit, la carte est ramenée au bord sans oublier sa place.
        const place = {
            x: zone.x + borner(x * e, zone.width - largeur),
            y: zone.y + borner(y * e, zone.height - hauteur),
        };
        carte.remove_all_transitions();
        if (anime)
            carte.ease({...place, duration: DUREE, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        else
            carte.set_position(place.x, place.y);
    }

    _deposer(nom, carte) {
        const zone = zoneDeTravail();
        const e = echelle();
        const [largeur, hauteur] = TAILLES[nom].map(t => t * e);
        const aligner = (valeur, max) => Math.round(borner(valeur, max) / e / PAS) * PAS;
        const x = aligner(carte.x - zone.x, zone.width - largeur);
        const y = aligner(carte.y - zone.y, zone.height - hauteur);
        const positions = this._reglages.get_value('positions').deepUnpack();
        const place = [x, y];
        const occupee = [...this._cartes.keys()].some(autre => {
            if (autre === nom)
                return false;
            const [ax, ay] = positions[autre] ?? DEPART[autre];
            const [al, ah] = TAILLES[autre];
            return x < ax + al && ax < x + largeur / e && y < ay + ah && ay < y + hauteur / e;
        });
        const ancienne = positions[nom] ?? DEPART[nom];
        // Place déjà prise, ou inchangée : la carte revient d'où elle vient.
        if (occupee || place.every((v, i) => v === ancienne[i])) {
            this._placer(nom, carte, true);
            return;
        }
        this._reglages.set_value('positions', new GLib.Variant('a{s(ii)}', {...positions, [nom]: place}));
    }

    _ouvrirMenu(nom) {
        this._menu?.destroy();
        const menu = new PopupMenu.PopupMenu(Main.layoutManager.dummyCursor, 0, St.Side.TOP);
        const [x, y] = global.get_pointer();
        Main.layoutManager.setDummyCursorGeometry(x, y, 0, 0);
        menu.addAction('Retirer ce widget', () => this._reglages.set_boolean(nom, false));
        menu.addAction('Tout remettre à sa place', () => this._reglages.reset('positions'));
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction('Réglages des widgets', () => this._ouvrirReglages());
        menu.actor.hide();
        Main.layoutManager.uiGroup.add_child(menu.actor);
        this._menus.addMenu(menu);
        // Détruit une fois l'animation de fermeture finie.
        menu.connect('menu-closed', () => menu.destroy());
        menu.connect('destroy', () => (this._menu = null));
        this._menu = menu;
        menu.open();
    }
}

const Carte = GObject.registerClass({
    Signals: {'clique': {}, 'menu': {}, 'depose': {}},
}, class CarteDeBureau extends St.Bin {
    _init(nom, titre) {
        super._init({
            // L'extension Cupertino pose son verre sous les cartes « wb-verre ». La météo a son propre ciel.
            style_class: nom === 'meteo' ? 'wb-carte wb-meteo' : 'wb-carte wb-verre',
            accessible_name: titre,
            accessible_role: Atk.Role.PUSH_BUTTON,
            reactive: true,
        });
        for (const [bouton, signal] of [[Clutter.BUTTON_PRIMARY, 'clique'], [Clutter.BUTTON_SECONDARY, 'menu']]) {
            const clic = new Clutter.ClickGesture({required_button: bouton});
            clic.connect('recognize', () => this.emit(signal));
            this.add_action(clic);
        }

        const geste = new Clutter.PanGesture();
        geste.connect('recognize', () => {
            this.remove_all_transitions();
            this.get_parent().set_child_above_sibling(this, null);
            this._origine = [this.x, this.y];
            const debut = geste.get_begin_centroid_abs();
            this._debut = [debut.x, debut.y];
            this._suivre(geste);
        });
        geste.connect('pan-update', () => this._suivre(geste));
        geste.connect('end', () => this.emit('depose'));
        geste.connect('cancel', () => this.emit('depose'));
        this.add_action(geste);
    }

    // Remplace le contenu de la carte.
    montrer(contenu) {
        this.child?.destroy();
        contenu.set({x_expand: true, y_expand: true});
        this.set_child(contenu);
    }

    _suivre(geste) {
        const {x, y} = geste.get_centroid_abs();
        this.set_position(
            Math.round(this._origine[0] + x - this._debut[0]), Math.round(this._origine[1] + y - this._debut[1]));
    }
});

function zoneDeTravail() {
    const {primaryIndex, primaryMonitor} = Main.layoutManager;
    return primaryMonitor ? Main.layoutManager.getWorkAreaForMonitor(primaryIndex) : null;
}

function couvert() {
    const {primaryIndex} = Main.layoutManager;
    return global.workspace_manager.get_active_workspace().list_windows().some(f =>
        !f.minimized && f.get_monitor() === primaryIndex && (f.is_maximized() || f.is_fullscreen()));
}

function echelle() {
    return St.ThemeContext.get_for_stage(global.stage).scale_factor;
}

function borner(valeur, max) {
    return Math.max(0, Math.min(valeur, max));
}
