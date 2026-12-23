// Le sélecteur de GNOME, avec l'allure et les touches de celui de Mac. GNOME garde le reste :
// ordre des applis, souris, molette, Q pour quitter et vignettes des fenêtres.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {AppSwitcherPopup} from 'resource:///org/gnome/shell/ui/altTab.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const TAILLE_MIN = 32;
const PAS = 8;             // les icônes rétrécissent de 8 en 8 pixels
const LARGEUR_MAX = .94;   // part de l'écran que la rangée peut occuper
const OPACITE_MASQUEE = 110;
const DELAI = 40;          // ms avant l'affichage, contre 150 dans GNOME

export const Selecteur = GObject.registerClass(
class SelecteurMac extends AppSwitcherPopup {
    _init(taille) {
        super._init();
        this.add_style_class_name('selecteur-mac');
        this._masquees = new Map(); // appli masquée avec H → ses fenêtres réduites

        // Un seul nom, sous l'icône choisie : il peut dépasser de sa case.
        this._nom = new St.Label({style_class: 'selecteur-nom'});
        this._nom.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        this._switcherList.add_style_class_name('selecteur-panneau');
        this._switcherList.add_child(this._nom);
        this._items.forEach(icone => icone.label.hide());
        this._switcherList._setIconSize = () => this._dimensionner(taille);
    }

    show(...parametres) {
        const ouvert = super.show(...parametres);
        // GNOME attend 150 ms, pour ne rien montrer lors d'un Alt + Tab rapide. C'est trop long.
        if (ouvert && this._initialDelayTimeoutId) {
            GLib.source_remove(this._initialDelayTimeoutId);
            this._initialDelayTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DELAI, () => {
                this._showImmediately();
                return GLib.SOURCE_REMOVE;
            });
        }
        return ouvert;
    }

    // La plus grande taille qui fait tenir toutes les icônes sur l'écran.
    _dimensionner(taille) {
        const liste = this._switcherList;
        const {scale_factor: echelle} = St.ThemeContext.get_for_stage(global.stage);
        const nombre = this._items.length;
        liste._list.ensure_style();
        const theme = liste._items[0].get_theme_node();
        const bords = theme.get_horizontal_padding() +
            theme.get_border_width(St.Side.LEFT) + theme.get_border_width(St.Side.RIGHT);
        const place = Main.layoutManager.primaryMonitor.width * LARGEUR_MAX -
            liste.get_theme_node().get_horizontal_padding() - liste._list.spacing * (nombre - 1);
        const possible = Math.floor((place / nombre - bords) / echelle / PAS) * PAS;
        liste._iconSize = Math.max(TAILLE_MIN, Math.min(taille, possible));
        this._items.forEach(icone => icone.set_size(liste._iconSize));
    }

    vfunc_allocate(boite) {
        super.vfunc_allocate(boite);
        const liste = this._switcherList;
        const case_ = liste._items[this._selectedIndex];
        if (!case_)
            return;
        // Centré sous l'icône, sans sortir du panneau.
        const theme = liste.get_theme_node();
        const [gauche, bas] = [theme.get_padding(St.Side.LEFT), theme.get_padding(St.Side.BOTTOM)];
        const {x1: debut, x2: fin} = case_.allocation;
        const centre = gauche + (debut + fin) / 2 - liste._scrollView.hadjustment.value;
        const [, naturelle] = this._nom.get_preferred_width(-1);
        const [, hauteur] = this._nom.get_preferred_height(-1);
        const [largeurListe, hauteurListe] = liste.allocation.get_size();
        const largeur = Math.min(naturelle, largeurListe - 2 * gauche);
        const x = Math.round(Math.max(gauche, Math.min(centre - largeur / 2, largeurListe - gauche - largeur)));
        const y = Math.round(hauteurListe - bas + (bas - hauteur) / 2);
        this._nom.allocate(new Clutter.ActorBox({x1: x, y1: y, x2: x + largeur, y2: y + hauteur}));
    }

    _select(appli, fenetre, ...reste) {
        super._select(appli, fenetre, ...reste);
        // GNOME ouvre les vignettes tout seul après un moment. Sur Mac, c'est avec la flèche du bas.
        if (this._thumbnailTimeoutId) {
            GLib.source_remove(this._thumbnailTimeoutId);
            this._thumbnailTimeoutId = 0;
        }
        this._nom.text = this._items[appli].app.get_name();
        this.queue_relayout();
    }

    _keyPressHandler(touche, action) {
        if (touche === Clutter.KEY_h || touche === Clutter.KEY_H) {
            this._masquer(this._items[this._selectedIndex]);
            return Clutter.EVENT_STOP;
        }
        // Alt + Tab peut être réglé sur « Changer de fenêtre » : ici, il change quand même d'appli.
        if (action === Meta.KeyBindingAction.SWITCH_WINDOWS)
            action = Meta.KeyBindingAction.SWITCH_APPLICATIONS;
        else if (action === Meta.KeyBindingAction.SWITCH_WINDOWS_BACKWARD)
            action = Meta.KeyBindingAction.SWITCH_APPLICATIONS_BACKWARD;
        return super._keyPressHandler(touche, action);
    }

    // H masque l'appli, H encore la fait revenir.
    _masquer(icone) {
        const {app: appli} = icone;
        const ouvertes = appli.get_windows();
        const reduites = this._masquees.get(appli);
        if (reduites) {
            this._masquees.delete(appli);
            reduites.filter(f => ouvertes.includes(f)).forEach(f => f.unminimize());
        } else {
            const visibles = ouvertes.filter(f => !f.minimized && f.can_minimize());
            this._masquees.set(appli, visibles);
            visibles.forEach(f => f.minimize());
        }
        icone.opacity = reduites ? 255 : OPACITE_MASQUEE;
    }

    _finish(date) {
        const icone = this._items[this._selectedIndex];
        // Une appli qu'on vient de masquer ne doit pas revenir quand on relâche Alt.
        if (!icone || (this._masquees.has(icone.app) && this._currentWindow < 0)) {
            this.fadeAndDestroy();
            return;
        }
        // Des fenêtres ont pu se fermer depuis l'ouverture du sélecteur.
        const ouvertes = icone.app.get_windows();
        if (this._currentWindow < 0)
            icone.cachedWindows = icone.cachedWindows.filter(f => ouvertes.includes(f));
        super._finish(date);
        Main.overview.hide();
    }
});
