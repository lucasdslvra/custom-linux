// Liste en arbre partagée par l'aperçu des dossiers et celui des archives.
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';

export const Element = GObject.registerClass(class CoupDoeilElement extends GObject.Object {
    // enfants : une fonction qui renvoie la liste des éléments du dossier, ou null pour un fichier.
    constructor({nom, icone, detail = '', enfants = null}) {
        super();
        this.nom = nom;
        this.icone = icone;
        this.detail = detail;
        this.enfants = enfants;
    }
});

export const nouvelleListe = () => new Gio.ListStore({item_type: Element.$gtype});

/** Dossiers d'abord, puis ordre naturel : « page 2 » avant « page 10 ». */
const ordre = new Intl.Collator('fr', {numeric: true});
export const comparer = (a, b) => Boolean(b.enfants) - Boolean(a.enfants) || ordre.compare(a.nom, b.nom);

const ligne = new Gtk.SignalListItemFactory();
ligne.connect('setup', (_, item) => {
    const boite = new Gtk.Box({spacing: 10, margin_top: 5, margin_bottom: 5});
    boite.icone = new Gtk.Image({pixel_size: 20});
    boite.nom = new Gtk.Label({xalign: 0, hexpand: true, ellipsize: Pango.EllipsizeMode.MIDDLE});
    boite.detail = new Gtk.Label({css_classes: ['dim-label', 'numeric']});
    // Le nom entier au survol, seulement s'il est coupé.
    boite.nom.has_tooltip = true;
    boite.nom.connect('query-tooltip', (nom, _x, _y, _clavier, bulle) => {
        bulle.set_text(nom.label);
        return nom.get_layout().is_ellipsized();
    });
    boite.append(boite.icone);
    boite.append(boite.nom);
    boite.append(boite.detail);
    item.child = new Gtk.TreeExpander({child: boite});
});
ligne.connect('bind', (_, item) => {
    const element = item.item.item;
    const {child: boite} = item.child;
    item.child.list_row = item.item;
    boite.icone.gicon = element.icone;
    boite.nom.label = element.nom;
    boite.detail.label = element.detail;
});
ligne.connect('unbind', (_, item) => {
    item.child.list_row = null;
});

/** Le résumé en haut, la liste en dessous. Un clic sur un dossier l'ouvre ou le ferme. */
export function creerVue(racine, resume) {
    const modele = Gtk.TreeListModel.new(racine, false, false, element => element.enfants?.() ?? null);
    const liste = new Gtk.ListView({
        model: new Gtk.NoSelection({model: modele}),
        factory: ligne,
        single_click_activate: true,
        css_classes: ['navigation-sidebar'],
    });
    liste.connect('activate', (_, position) => {
        const rang = modele.get_row(position);
        if (rang?.expandable)
            rang.expanded = !rang.expanded;
    });
    // Un dossier seul s'ouvre d'office : c'est le cas de la plupart des archives.
    const premier = racine.get_n_items() === 1 ? modele.get_row(0) : null;
    if (premier?.expandable)
        premier.expanded = true;
    const boite = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL});
    boite.append(resume);
    boite.append(new Gtk.ScrolledWindow({
        child: liste,
        vexpand: true,
        hscrollbar_policy: Gtk.PolicyType.NEVER,
    }));
    return boite;
}

export const creerResume = () => new Gtk.Label({
    css_classes: ['dim-label', 'numeric'],
    margin_top: 4,
    margin_bottom: 8,
    ellipsize: Pango.EllipsizeMode.END,
});

export const compter = (n, mot) => `${n.toLocaleString('fr')} ${mot}${n > 1 ? 's' : ''}`;
