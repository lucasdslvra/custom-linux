// Le panneau : la recherche, les projets épinglés, puis les récents.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;
const VISIBLES = 30; // au-delà, la recherche prend le relais

export const Panneau = GObject.registerClass(
class Panneau extends St.BoxLayout {
    // actions : ouvrir(projet), terminal(projet), fichiers(projet), reglages().
    _init(liste, actions) {
        super._init({style_class: 'projets-panneau', orientation: VERTICAL});
        this._liste = liste;
        this._actions = actions;
        this._ouvert = false;
        this._lignes = [];

        this._recherche = new St.Entry({
            style_class: 'projets-recherche', hint_text: 'Rechercher un projet', can_focus: true, x_expand: true,
            primary_icon: new St.Icon({icon_name: 'edit-find-symbolic', style_class: 'projets-icone'}),
        });
        this._recherche.clutter_text.connect('text-changed', () => {
            this.montrer();
            this._vue.vadjustment.value = 0;
        });
        this._recherche.clutter_text.connect('activate', () => {
            if (this._lignes.length)
                actions.ouvrir(this._lignes[0].projet);
        });
        const reglages = boutonIcone('emblem-system-symbolic', 'Réglages', () => actions.reglages());
        const haut = new St.BoxLayout({style_class: 'projets-haut'});
        haut.add_child(this._recherche);
        haut.add_child(reglages);
        this.add_child(haut);

        this._contenu = new St.BoxLayout({style_class: 'projets-liste', orientation: VERTICAL, x_expand: true});
        // Boîte sans marge autour de la liste : une marge couperait le contenu avant le bord.
        const cadre = new St.BoxLayout({orientation: VERTICAL});
        cadre.add_child(this._contenu);
        this._vue = new St.ScrollView({
            style_class: 'projets-vue', child: cadre, overlay_scrollbars: true, x_expand: true, y_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
        this.add_child(this._vue);
    }

    ouvrir() {
        this._ouvert = true;
        this._recherche.text = '';
        this.montrer();
        this._vue.vadjustment.value = 0;
        this._recherche.grab_key_focus();
    }

    fermer() {
        this._ouvert = false;
    }

    montrer() {
        if (!this._ouvert)
            return;
        // La ligne choisie au clavier le reste quand la liste change.
        const actif = global.stage.key_focus;
        const choisie = this._lignes.find(l => actif && l.contains(actif))?.projet.chemin;
        this._lignes = [];
        this._contenu.destroy_all_children();

        const mots = simplifier(this._recherche.text).split(/\s+/).filter(Boolean);
        const trouves = this._liste.projets.filter(p => {
            const texte = simplifier(`${p.nom} ${chemin(p)} ${p.branche}`);
            return mots.every(m => texte.includes(m));
        });
        // Un projet dont le nom correspond passe avant ceux dont seul le chemin correspond.
        const parNom = p => mots.every(m => simplifier(p.nom).includes(m)) ? 0 : 1;
        trouves.sort((a, b) => parNom(a) - parNom(b));
        this._groupe('Épinglés', trouves.filter(p => p.epingle));
        this._groupe('Récents', trouves.filter(p => !p.epingle).slice(0, VISIBLES));
        if (!trouves.length) {
            let texte = 'Tes projets apparaîtront ici.';
            if (!this._liste.prete)
                texte = 'Recherche des projets…';
            else if (mots.length)
                texte = 'Aucun résultat';
            this._contenu.add_child(new St.Label({
                text: texte, style_class: 'projets-vide', x_align: CENTRE, x_expand: true,
            }));
        }
        if (choisie)
            (this._lignes.find(l => l.projet.chemin === choisie) ?? this._recherche).grab_key_focus();
    }

    _groupe(titre, projets) {
        if (!projets.length)
            return;
        this._contenu.add_child(new St.Label({text: titre, style_class: 'projets-titre'}));
        for (const projet of projets) {
            const ligne = this._ligne(projet);
            this._contenu.add_child(ligne);
            this._lignes.push(ligne);
        }
    }

    _ligne(projet) {
        const editeur = this._liste.editeurDe(projet);
        const icone = new St.Icon({style_class: 'projets-editeur', y_align: CENTRE, fallback_icon_name: 'folder'});
        icone.gicon = editeur?.get_icon() ?? null;
        const textes = new St.BoxLayout({style_class: 'projets-textes', orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        textes.add_child(etiquette(projet.nom, 'projets-nom'));
        const detail = etiquette([projet.branche, chemin(projet), ilYA(projet.date)].filter(Boolean).join(' · '), 'projets-detail');
        detail.opacity = 165;
        textes.add_child(detail);

        const terminal = boutonIcone('utilities-terminal-symbolic', 'Terminal seul', () => this._actions.terminal(projet));
        const fichiers = boutonIcone('folder-symbolic', 'Ouvrir le dossier', () => this._actions.fichiers(projet));
        const epingle = boutonIcone('view-pin-symbolic', projet.epingle ? 'Détacher' : 'Épingler',
            () => this._liste.epingler(projet));
        if (projet.epingle)
            epingle.add_style_class_name('projets-epingle');
        const boutons = [terminal, fichiers, epingle];

        const boite = new St.BoxLayout({style_class: 'projets-ligne-contenu', x_expand: true});
        for (const enfant of [icone, textes, ...boutons])
            boite.add_child(enfant);
        const ligne = new St.Button({
            style_class: 'projets-ligne', child: boite, can_focus: true, x_expand: true,
            accessible_name: editeur ? `${projet.nom}, ${editeur.get_name()}` : projet.nom,
        });
        ligne.projet = projet;
        ligne.connect('clicked', () => this._actions.ouvrir(projet));
        ligne.connect('key-press-event', (_l, evenement) => {
            const touche = evenement.get_key_symbol();
            if (touche !== Clutter.KEY_Left && touche !== Clutter.KEY_Right)
                return Clutter.EVENT_PROPAGATE;
            // Gauche et droite passent de la ligne à ses boutons.
            const cibles = [ligne, ...boutons];
            const rang = cibles.indexOf(global.stage.key_focus) + (touche === Clutter.KEY_Right ? 1 : -1);
            cibles[rang]?.grab_key_focus();
            return Clutter.EVENT_STOP;
        });

        // Les boutons n'apparaissent que sur la ligne survolée ou choisie au clavier.
        let clavier = false;
        const montrerBoutons = () => {
            const actif = ligne.hover || clavier;
            terminal.opacity = fichiers.opacity = actif ? 255 : 0;
            epingle.opacity = actif || projet.epingle ? 255 : 0;
        };
        ligne.connect('notify::hover', montrerBoutons);
        for (const acteur of [ligne, ...boutons]) {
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
});

function etiquette(texte, classe) {
    const label = new St.Label({text: texte, style_class: classe});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return label;
}

function boutonIcone(icone, nom, action) {
    const b = new St.Button({
        style_class: 'projets-bouton', can_focus: true, accessible_name: nom, y_align: CENTRE,
        child: new St.Icon({icon_name: icone, style_class: 'projets-icone'}),
    });
    b.connect('clicked', action);
    return b;
}

// Sans majuscules ni accents : « resume » trouve « Résumé ».
function simplifier(texte) {
    return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

// Le dossier qui contient le projet, avec ~ pour le dossier personnel.
function chemin(projet) {
    const maison = GLib.get_home_dir();
    const parent = GLib.path_get_dirname(projet.chemin);
    return parent === maison || parent.startsWith(`${maison}/`) ? `~${parent.slice(maison.length)}` : parent;
}

function ilYA(date) {
    if (!date)
        return '';
    const minutes = Math.floor((Date.now() / 1000 - date) / 60);
    if (minutes < 1)
        return 'à l’instant';
    if (minutes < 60)
        return `il y a ${minutes} min`;
    if (minutes < 24 * 60)
        return `il y a ${Math.floor(minutes / 60)} h`;
    const jours = Math.floor(minutes / 1440);
    if (jours < 30)
        return `il y a ${jours} j`;
    return GLib.DateTime.new_from_unix_local(date).format('%d/%m/%Y');
}
