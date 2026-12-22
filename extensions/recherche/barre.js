// La barre de recherche et ses résultats.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

import {Applis} from './applis.js';
import {calculer} from './calcul.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;
const LARGEUR = 640;
const ICONE = 32;

export const Barre = GObject.registerClass(
class Barre extends St.Widget {
    _init(fichiers, reglages) {
        // Couvre tout l'écran : un clic à côté de la barre la ferme.
        super._init({reactive: true, x: 0, y: 0, width: global.stage.width, height: global.stage.height});
        this._fichiers = fichiers;
        this._applis = new Applis(reglages);
        this._editeur = this._applis.editeur();
        this._lignes = [];
        this._rang = 0;
        this._choisi = false; // vrai quand la ligne a été choisie avec les flèches ou la souris
        this._trouves = {fichiers: [], projets: [], pret: true};
        this._repondu = true;
        this._entree = null;

        const ecran = Main.layoutManager.currentMonitor ?? Main.layoutManager.primaryMonitor;
        const {scaleFactor} = St.ThemeContext.get_for_stage(global.stage);
        const largeur = Math.min(LARGEUR * scaleFactor, ecran.width - 32 * scaleFactor);
        const haut = Math.round(ecran.height * 0.2);
        // Les classes des menus donnent à la barre le verre et les couleurs du thème, en clair comme en sombre.
        const menu = new St.Bin({
            style_class: 'popup-menu', width: largeur,
            x: ecran.x + Math.round((ecran.width - largeur) / 2), y: ecran.y + haut,
        });
        const boite = new St.BoxLayout({
            style_class: 'popup-menu-content recherche-boite', orientation: VERTICAL, reactive: true, x_expand: true,
        });
        menu.set_child(boite);
        this.add_child(menu);

        this._champ = new St.Entry({
            style_class: 'recherche-champ', hint_text: 'Rechercher', can_focus: true, x_expand: true,
            primary_icon: new St.Icon({icon_name: 'edit-find-symbolic', style_class: 'recherche-loupe'}),
        });
        this._champ.clutter_text.connect('text-changed', () => this._chercher());
        this._ecouterClavier();
        boite.add_child(this._champ);

        this._liste = new St.BoxLayout({style_class: 'recherche-liste', orientation: VERTICAL, x_expand: true});
        const place = (ecran.height * 0.72 - 64 * scaleFactor) / scaleFactor;
        this._vue = new St.ScrollView({
            style: `max-height: ${Math.round(place)}px;`, child: this._liste, overlay_scrollbars: true, x_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC, visible: false,
        });
        boite.add_child(this._vue);

        this.connect('button-press-event', (_b, evenement) => {
            if (boite.contains(global.stage.get_event_actor(evenement)))
                return Clutter.EVENT_PROPAGATE;
            this.fermer();
            return Clutter.EVENT_STOP;
        });
        this.connect('destroy', () => {
            this._oublierEntree();
            this._fichiers.fermer();
        });
    }

    ouvrir() {
        Main.uiGroup.add_child(this);
        // Retiré tout seul quand la barre est détruite.
        Main.pushModal(this, {actionMode: Shell.ActionMode.POPUP});
        this._champ.grab_key_focus();
        this._fichiers.ouvrir(trouves => {
            this._trouves = trouves;
            this._repondu = true;
            this._montrer();
            if (this._entree)
                this._valider(this._entree.autrement);
        });
    }

    fermer() {
        this.destroy();
    }

    _chercher() {
        this._texte = this._champ.text.trim();
        this._choisi = false;
        this._oublierEntree();
        if (this._texte) {
            this._repondu = !this._fichiers.demander(this._texte);
        } else {
            this._repondu = true;
            this._trouves = {fichiers: [], projets: [], pret: true};
        }
        this._montrer();
    }

    _ecouterClavier() {
        if (Clutter.KeyController) {
            // Depuis GNOME 51, un champ de texte garde ses touches pour lui : il faut les lire avant lui.
            const clavier = new Clutter.KeyController();
            clavier.connect('key-press', () => this._touche(clavier.get_key()[1], clavier.get_state()[1]));
            this._champ.add_action_full('recherche-clavier', Clutter.EventPhase.CAPTURE, clavier);
        } else {
            this._champ.clutter_text.connect('key-press-event', (_c, evenement) =>
                this._touche(evenement.get_key_symbol(), evenement.get_state()));
        }
    }

    _touche(touche, etat) {
        switch (touche) {
        case Clutter.KEY_Escape:
            this.fermer();
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Down:
        case Clutter.KEY_Tab:
            this._deplacer(1);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Up:
        case Clutter.KEY_ISO_Left_Tab:
            this._deplacer(-1);
            return Clutter.EVENT_STOP;
        case Clutter.KEY_Return:
        case Clutter.KEY_KP_Enter:
        case Clutter.KEY_ISO_Enter:
            this._valider(Boolean(etat & Clutter.ModifierType.CONTROL_MASK));
            return Clutter.EVENT_STOP;
        default:
            return Clutter.EVENT_PROPAGATE;
        }
    }

    // autrement : Ctrl + Entrée, l'action secondaire du résultat.
    _valider(autrement) {
        const resultat = this._lignes[this._rang]?.resultat;
        // Entrée tapée avant la réponse sur les fichiers : on l'attend, sauf si le premier résultat est déjà sûr.
        if (!this._repondu && !this._choisi && !resultat?.sur) {
            this._oublierEntree();
            this._entree = {
                autrement,
                delai: GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => {
                    this._entree = null;
                    return GLib.SOURCE_REMOVE;
                }),
            };
            return;
        }
        this._oublierEntree();
        if (resultat)
            this._lancer(resultat, autrement);
    }

    _oublierEntree() {
        if (this._entree)
            GLib.source_remove(this._entree.delai);
        this._entree = null;
    }

    _lancer(resultat, autrement) {
        const action = autrement && resultat.autrement ? resultat.autrement : resultat.ouvrir;
        this.fermer();
        if (!resultat.reste)
            Main.overview.hide();
        try {
            action();
        } catch (e) {
            echec(resultat.nom, e);
        }
    }

    _deplacer(pas) {
        if (!this._lignes.length)
            return;
        this._choisi = true;
        this._choisir((this._rang + pas + this._lignes.length) % this._lignes.length);
        // En haut de la liste, le titre du groupe reste visible.
        if (this._rang === 0)
            this._vue.vadjustment.value = 0;
        else
            ensureActorVisibleInScrollView(this._vue, this._lignes[this._rang]);
    }

    _choisir(rang) {
        this._lignes[this._rang]?.remove_style_pseudo_class('selected');
        this._rang = rang;
        this._lignes[rang]?.add_style_pseudo_class('selected');
        this._lignes.forEach((l, i) => (l.action.opacity = i === rang ? 165 : 0));
    }

    _montrer() {
        const avant = this._choisi ? this._lignes[this._rang]?.resultat.cle : null;
        this._liste.destroy_all_children();
        this._lignes = [];
        this._rang = 0;

        if (this._texte) {
            const calcul = calculer(this._texte);
            const {surs, autres} = this._applis.chercher(this._texte);
            this._groupe('Calcul', calcul ? [this._calcul(calcul)] : []);
            this._groupe('Applications', surs.map(a => this._appli(a, true)));
            this._groupe('Projets', this._trouves.projets.map(p => this._projet(p)));
            this._groupe('Fichiers', this._trouves.fichiers.map(f => this._fichier(f)));
            this._groupe('Autres applications', autres.map(a => this._appli(a, false)));
            if (!this._trouves.pret)
                this._note('Première analyse de tes fichiers en cours…');
            else if (!this._lignes.length && this._repondu)
                this._note('Aucun résultat');
        }
        this._vue.visible = this._liste.get_n_children() > 0;
        this._vue.vadjustment.value = 0;
        this._choisir(Math.max(0, this._lignes.findIndex(l => avant && l.resultat.cle === avant)));
    }

    _note(texte) {
        this._liste.add_child(new St.Label({text: texte, style_class: 'recherche-note', x_align: CENTRE, x_expand: true}));
    }

    _groupe(titre, resultats) {
        if (!resultats.length)
            return;
        this._liste.add_child(new St.Label({text: titre, style_class: 'recherche-titre'}));
        for (const resultat of resultats) {
            const ligne = this._ligne(resultat);
            this._liste.add_child(ligne);
            this._lignes.push(ligne);
        }
    }

    _ligne(resultat) {
        const textes = new St.BoxLayout({orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        textes.add_child(etiquette(resultat.nom, resultat.grand ? 'recherche-calcul' : 'recherche-nom'));
        if (resultat.detail) {
            const detail = etiquette(resultat.detail, 'recherche-detail', Pango.EllipsizeMode.MIDDLE);
            detail.opacity = 165;
            textes.add_child(detail);
        }
        const action = new St.Label({text: resultat.action, style_class: 'recherche-detail', y_align: CENTRE});
        const contenu = new St.BoxLayout({style_class: 'recherche-ligne-contenu', x_expand: true});
        for (const enfant of [resultat.icone, textes, action])
            contenu.add_child(enfant);
        const ligne = new St.Button({
            style_class: 'recherche-ligne', child: contenu, x_expand: true, accessible_name: resultat.nom,
        });
        ligne.resultat = resultat;
        ligne.action = action;
        ligne.connect('clicked', () => {
            const [, , etat] = global.get_pointer();
            this._lancer(resultat, Boolean(etat & Clutter.ModifierType.CONTROL_MASK));
        });
        ligne.connect('motion-event', () => {
            const rang = this._lignes.indexOf(ligne);
            if (rang !== this._rang) {
                this._choisi = true;
                this._choisir(rang);
            }
            return Clutter.EVENT_PROPAGATE;
        });
        return ligne;
    }

    _calcul({affiche, copie}) {
        return {
            cle: 'calcul', nom: `= ${affiche}`, grand: true, sur: true, reste: true, action: 'Copier',
            icone: icone({icon_name: 'accessories-calculator-symbolic'}),
            ouvrir: () => St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, copie),
        };
    }

    _appli(appli, sur) {
        return {
            cle: appli.get_id(), nom: appli.get_name(), detail: appli.get_description(), sur, action: 'Ouvrir',
            icone: icone({gicon: appli.get_icon()}),
            ouvrir: () => appli.activate(),
            autrement: () => appli.can_open_new_window() ? appli.open_new_window(-1) : appli.activate(),
        };
    }

    _projet(chemin) {
        const fichier = Gio.File.new_for_path(chemin);
        const editeur = this._editeur;
        return {
            cle: chemin, nom: fichier.get_basename(), detail: abreger(chemin),
            action: editeur ? `Ouvrir dans ${editeur.get_name()}` : 'Ouvrir',
            icone: icone({gicon: editeur?.get_icon() ?? new Gio.ThemedIcon({name: 'folder'})}),
            ouvrir: () => {
                if (editeur)
                    editeur.get_app_info().launch([fichier], global.create_app_launch_context(0, -1));
                else
                    ouvrir(fichier);
            },
            autrement: () => ouvrir(fichier),
        };
    }

    _fichier({chemin, dossier}) {
        const fichier = Gio.File.new_for_path(chemin);
        const nom = fichier.get_basename();
        const gicon = dossier
            ? new Gio.ThemedIcon({name: 'folder'})
            : Gio.content_type_get_icon(Gio.content_type_guess(nom, null)[0]);
        return {
            cle: chemin, nom, detail: abreger(GLib.path_get_dirname(chemin)), action: 'Ouvrir', icone: icone({gicon}),
            ouvrir: () => ouvrir(fichier),
            autrement: () => montrerDansDossier(fichier),
        };
    }
});

function etiquette(texte, classe, abreviation = Pango.EllipsizeMode.END) {
    const label = new St.Label({text: texte.replace(/\s+/g, ' '), style_class: classe});
    label.clutter_text.ellipsize = abreviation;
    return label;
}

function icone(proprietes) {
    return new St.Icon({...proprietes, icon_size: ICONE, y_align: CENTRE, fallback_icon_name: 'application-x-executable'});
}

function abreger(chemin) {
    const maison = GLib.get_home_dir();
    return chemin === maison || chemin.startsWith(`${maison}/`) ? `~${chemin.slice(maison.length)}` : chemin;
}

function ouvrir(fichier) {
    Gio.AppInfo.launch_default_for_uri_async(fichier.get_uri(), global.create_app_launch_context(0, -1), null,
        (_s, resultat) => {
            try {
                Gio.AppInfo.launch_default_for_uri_finish(resultat);
            } catch (e) {
                echec(fichier.get_basename(), e);
            }
        });
}

// Ouvre le dossier avec le fichier déjà sélectionné.
function montrerDansDossier(fichier) {
    Gio.DBus.session.call('org.freedesktop.FileManager1', '/org/freedesktop/FileManager1',
        'org.freedesktop.FileManager1', 'ShowItems', new GLib.Variant('(ass)', [[fichier.get_uri()], '']),
        null, Gio.DBusCallFlags.NONE, -1, null, (bus, resultat) => {
            try {
                bus.call_finish(resultat);
            } catch {
                ouvrir(fichier.get_parent());
            }
        });
}

function echec(nom, erreur) {
    Main.notifyError(`Impossible d'ouvrir ${nom}`, erreur.message);
}
