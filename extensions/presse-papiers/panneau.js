// Le panneau : la recherche, les éléments épinglés, puis les récents.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;
const IMAGE = [290, 120]; // taille maximale d'une image dans la liste

// Un texte abrégé accepte normalement d'être réduit à une ligne dès que la liste est longue.
const Apercu = GObject.registerClass(
class Apercu extends St.Label {
    vfunc_get_preferred_height(largeur) {
        const [, hauteur] = super.vfunc_get_preferred_height(largeur);
        return [hauteur, hauteur];
    }
});

export const Panneau = GObject.registerClass(
class Panneau extends St.BoxLayout {
    // choisir(element) : appelée quand on choisit un élément.
    _init(historique, reglages, choisir) {
        super._init({style_class: 'presse-panneau', orientation: VERTICAL});
        this._historique = historique;
        this._reglages = reglages;
        this._choisir = choisir;
        this._ouvert = false;
        this._lignes = [];

        this._recherche = new St.Entry({
            style_class: 'presse-recherche', hint_text: 'Rechercher', can_focus: true, x_expand: true,
            primary_icon: new St.Icon({icon_name: 'edit-find-symbolic', style_class: 'presse-icone'}),
        });
        this._recherche.clutter_text.connect('text-changed', () => this._montrer());
        this._recherche.clutter_text.connect('activate', () => {
            if (this._lignes.length)
                this._choisir(this._lignes[0].element);
        });
        this.add_child(this._recherche);

        this._liste = new St.BoxLayout({style_class: 'presse-liste', orientation: VERTICAL, x_expand: true});
        // Boîte sans marge autour de la liste : une marge couperait le contenu avant le bord.
        const cadre = new St.BoxLayout({orientation: VERTICAL});
        cadre.add_child(this._liste);
        this._vue = new St.ScrollView({
            style_class: 'presse-vue', child: cadre, overlay_scrollbars: true, x_expand: true, y_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
        this.add_child(this._vue);

        this._pause = boutonTexte(() => reglages.set_boolean('pause', !reglages.get_boolean('pause')));
        this._effacer = boutonTexte(() => {
            this._recherche.grab_key_focus();
            historique.toutEffacer();
        });
        this._effacer.label = 'Effacer les récents';
        const pied = new St.BoxLayout({style_class: 'presse-pied'});
        pied.add_child(this._pause);
        pied.add_child(new St.Widget({x_expand: true}));
        pied.add_child(this._effacer);
        this.add_child(pied);

        historique.connectObject('change', () => this._montrer(), this);
        reglages.connectObject('changed::pause', () => this._montrerPause(), this);
        this._montrerPause();
    }

    ouvrir() {
        this._ouvert = true;
        this._recherche.text = '';
        this._montrer();
        this._vue.vadjustment.value = 0;
        this._recherche.grab_key_focus();
    }

    // Fermé, le panneau ne garde ni texte ni image à l'écran.
    fermer() {
        this._ouvert = false;
        this._vider();
    }

    _vider() {
        this._lignes = [];
        this._liste.destroy_all_children();
    }

    _montrerPause() {
        this._pause.label = this._reglages.get_boolean('pause') ? 'Reprendre' : 'Mettre en pause';
    }

    _montrer() {
        if (!this._ouvert)
            return;
        // La ligne choisie au clavier garde sa place quand la liste change.
        const actif = global.stage.key_focus;
        const rang = this._lignes.findIndex(l => actif && l.contains(actif));
        this._vider();

        const mots = simplifier(this._recherche.text).split(/\s+/).filter(Boolean);
        const trouves = this._historique.elements.filter(e => {
            const contenu = contenuCherche(e);
            return mots.every(m => contenu.includes(m));
        });
        this._groupe('Épinglés', trouves.filter(e => e.epingle));
        this._groupe('Récents', trouves.filter(e => !e.epingle));
        if (!trouves.length) {
            this._liste.add_child(new St.Label({
                text: mots.length ? 'Aucun résultat' : 'Ce que tu copies apparaîtra ici.',
                style_class: 'presse-vide', x_align: CENTRE, x_expand: true,
            }));
        }
        this._effacer.visible = this._historique.elements.some(e => !e.epingle);
        if (rang >= 0)
            (this._lignes[Math.min(rang, this._lignes.length - 1)] ?? this._recherche).grab_key_focus();
    }

    _groupe(titre, elements) {
        if (!elements.length)
            return;
        this._liste.add_child(new St.Label({text: titre, style_class: 'presse-titre'}));
        for (const element of elements) {
            const ligne = this._ligne(element);
            this._liste.add_child(ligne);
            this._lignes.push(ligne);
        }
    }

    _ligne(element) {
        const apercu = apercuDe(element);
        const textes = new St.BoxLayout({style_class: 'presse-textes', orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        if (element.image)
            textes.add_child(this._image(element.image));
        else
            textes.add_child(etiquette(apercu, 'presse-apercu', true));
        const detail = etiquette(detailDe(element), 'presse-detail');
        detail.opacity = 165;
        textes.add_child(detail);

        const epingle = boutonIcone('view-pin-symbolic', element.epingle ? 'Détacher' : 'Épingler', () =>
            this._historique.epingler(element, !element.epingle).catch(e => logError(e, 'Presse-papiers')));
        if (element.epingle)
            epingle.add_style_class_name('presse-epingle');
        const poubelle = boutonIcone('user-trash-symbolic', 'Supprimer', () => this._historique.supprimer(element));

        const boite = new St.BoxLayout({style_class: 'presse-ligne-contenu', x_expand: true});
        for (const enfant of [textes, epingle, poubelle])
            boite.add_child(enfant);
        const ligne = new St.Button({
            style_class: 'presse-ligne', child: boite, can_focus: true, x_expand: true,
            accessible_name: element.image ? 'Image' : apercu,
        });
        ligne.element = element;
        ligne.connect('clicked', () => this._choisir(element));
        ligne.connect('key-press-event', (_l, evenement) => {
            const touche = evenement.get_key_symbol();
            if (touche === Clutter.KEY_Delete) {
                this._historique.supprimer(element);
                return Clutter.EVENT_STOP;
            }
            if (touche !== Clutter.KEY_Left && touche !== Clutter.KEY_Right)
                return Clutter.EVENT_PROPAGATE;
            // Gauche et droite passent de la ligne à ses boutons.
            const cibles = [ligne, epingle, poubelle];
            const rang = cibles.indexOf(global.stage.key_focus) + (touche === Clutter.KEY_Right ? 1 : -1);
            cibles[rang]?.grab_key_focus();
            return Clutter.EVENT_STOP;
        });

        // Les boutons n'apparaissent que sur la ligne survolée ou choisie au clavier.
        let clavier = false;
        const montrerBoutons = () => {
            const actif = ligne.hover || clavier;
            epingle.opacity = actif || element.epingle ? 255 : 0;
            poubelle.opacity = actif ? 255 : 0;
        };
        ligne.connect('notify::hover', montrerBoutons);
        for (const acteur of [ligne, epingle, poubelle]) {
            acteur.connect('key-focus-out', () => {
                clavier = false;
                montrerBoutons();
            });
            acteur.connect('key-focus-in', () => {
                clavier = true;
                montrerBoutons();
                ensureActorVisibleInScrollView(this._vue, ligne);
            });
        }
        montrerBoutons();
        return ligne;
    }

    _image(fichier) {
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        const image = St.TextureCache.get_default().load_file_async(
            fichier, ...IMAGE, scaleFactor, this.get_resource_scale());
        return new St.Bin({style_class: 'presse-image', child: image, x_align: Clutter.ActorAlign.START});
    }
});

function etiquette(texte, classe, plusieursLignes = false) {
    const label = new (plusieursLignes ? Apercu : St.Label)({text: texte, style_class: classe});
    label.clutter_text.set({
        ellipsize: Pango.EllipsizeMode.END,
        line_wrap: plusieursLignes,
        line_wrap_mode: Pango.WrapMode.WORD_CHAR,
    });
    return label;
}

function boutonTexte(action) {
    const b = new St.Button({style_class: 'presse-bouton', can_focus: true});
    b.connect('clicked', action);
    return b;
}

function boutonIcone(icone, nom, action) {
    const b = new St.Button({
        style_class: 'presse-bouton-icone', can_focus: true, accessible_name: nom, y_align: CENTRE,
        child: new St.Icon({icon_name: icone, style_class: 'presse-icone'}),
    });
    b.connect('clicked', action);
    return b;
}

// Sans majuscules ni accents : « resume » trouve « Résumé ».
function simplifier(texte) {
    return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function contenuCherche(element) {
    if (element.secret)
        return 'mot de passe';
    const contenu = {
        texte: () => element.texte,
        fichiers: () => `fichier ${nomsDe(element).join(' ')}`,
        image: () => 'image',
    }[element.genre]();
    return simplifier(`${contenu} ${element.appli}`);
}

function nomsDe(element) {
    return element.texte.trim().split('\r\n').map(a => Gio.File.new_for_uri(a).get_basename());
}

function apercuDe(element) {
    if (element.secret)
        return '••••••••••';
    if (element.genre === 'fichiers')
        return nomsDe(element).slice(0, 20).join(', ');
    return (element.texte ?? '').slice(0, 1000).split('\n').map(l => l.trim()).filter(Boolean)
        .slice(0, 3).join('\n').slice(0, 300);
}

function detailDe(element) {
    const morceaux = [];
    if (element.secret)
        return 'Mot de passe probable, oublié après 1 min';
    if (element.genre === 'fichiers') {
        const n = nomsDe(element).length;
        morceaux.push(n > 1 ? `${n} fichiers` : 'Fichier');
    }
    if (element.largeur)
        morceaux.push(`${element.largeur} × ${element.hauteur}`);
    if (element.appli)
        morceaux.push(element.appli);
    morceaux.push(ilYA(element.date));
    return morceaux.join(' · ');
}

function ilYA(date) {
    const minutes = Math.floor((Date.now() - date) / 60000);
    if (minutes < 1)
        return 'à l’instant';
    if (minutes < 60)
        return `il y a ${minutes} min`;
    if (minutes < 24 * 60)
        return `il y a ${Math.floor(minutes / 60)} h`;
    return GLib.DateTime.new_from_unix_local(Math.floor(date / 1000)).format('%d/%m/%Y');
}
