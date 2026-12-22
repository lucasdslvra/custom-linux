// Le panneau : la liste des espaces, puis la fiche pour en créer ou en modifier un.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';
import {Switch} from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {relever} from './releve.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;
const ICONES = 7;          // icônes montrées par espace
const CONFIRMATION = 3000; // ms pendant lesquelles « Supprimer ? » attend un deuxième clic

export const Panneau = GObject.registerClass(
class Panneau extends St.BoxLayout {
    // ouvrirEspace(espace) : appelée quand on choisit un espace.
    _init(stockage, reglages, ouvrirEspace) {
        super._init({style_class: 'espaces-panneau', orientation: VERTICAL});
        this._stockage = stockage;
        this._reglages = reglages;
        this._ouvrirEspace = ouvrirEspace;
        this._attente = 0;
        this.connect('destroy', () => this._oublierConfirmation());
    }

    ouvrir() {
        this._montrerListe();
    }

    _vider() {
        this._oublierConfirmation();
        vider(this);
    }

    // --- Liste ---

    _montrerListe() {
        this._vider();
        this.add_child(new St.Label({text: 'Espaces de travail', style_class: 'espaces-titre'}));

        const {espaces} = this._stockage;
        if (espaces.length) {
            const [vue, liste] = defilant();
            for (const espace of espaces)
                liste.add_child(this._ligneEspace(vue, espace));
            this.add_child(vue);
        } else {
            this.add_child(phrase('Place tes fenêtres comme tu les aimes, puis enregistre-les ici. ' +
                'Un clic les rouvrira toutes au même endroit.', 'espaces-vide'));
        }

        const nouveau = boutonTexte('Enregistrer les fenêtres ouvertes', () => this._montrerFiche(null), 'espaces-principal');
        this.add_child(nouveau);
        if (espaces.length)
            this.add_child(this._optionReduire());
        else
            nouveau.grab_key_focus();
    }

    _ligneEspace(vue, espace) {
        const textes = new St.BoxLayout({style_class: 'espaces-textes', orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        textes.add_child(etiquette(espace.nom, 'espaces-nom'));

        const icones = new St.BoxLayout({style_class: 'espaces-icones'});
        const applis = [...new Set(espace.fenetres.map(f => f.appli))];
        for (const id of applis.slice(0, ICONES))
            icones.add_child(iconeAppli(id, 22));
        if (applis.length > ICONES)
            icones.add_child(etiquette(`+${applis.length - ICONES}`, 'espaces-detail'));
        textes.add_child(icones);

        const boite = new St.BoxLayout({style_class: 'espaces-ligne-contenu', x_expand: true});
        boite.add_child(textes);
        boite.add_child(etiquette(resume(espace.fenetres), 'espaces-detail'));
        const modifier = boutonIcone('document-edit-symbolic', `Modifier ${espace.nom}`, () => this._montrerFiche(espace));
        boite.add_child(modifier);

        const ligne = new St.Button({
            style_class: 'espaces-ligne', child: boite, can_focus: true, x_expand: true,
            accessible_name: `Ouvrir ${espace.nom}`,
        });
        ligne.connect('clicked', () => this._ouvrirEspace(espace));
        ligne.connect('key-press-event', (_l, evenement) => {
            const cible = {[Clutter.KEY_Right]: modifier, [Clutter.KEY_Left]: ligne}[evenement.get_key_symbol()];
            cible?.grab_key_focus();
            return cible ? Clutter.EVENT_STOP : Clutter.EVENT_PROPAGATE;
        });
        suivreFocus(vue, ligne);
        return ligne;
    }

    _optionReduire() {
        const inter = new Switch(this._reglages.get_boolean('reduire-autres'));
        inter.reactive = false; // le clic est pris par toute la ligne
        const boite = new St.BoxLayout({x_expand: true});
        const texte = etiquette('Réduire les autres fenêtres', null);
        texte.x_expand = true;
        boite.add_child(texte);
        boite.add_child(inter);
        const option = new St.Button({
            style_class: 'espaces-option', child: boite, can_focus: true, x_expand: true,
            accessible_name: 'Réduire les autres fenêtres',
        });
        option.connect('clicked', () => {
            inter.state = !inter.state;
            this._reglages.set_boolean('reduire-autres', inter.state);
        });
        return option;
    }

    // --- Fiche ---

    // espace : celui à modifier, ou null pour en créer un avec les fenêtres ouvertes.
    _montrerFiche(espace) {
        this._vider();
        const entete = new St.BoxLayout({style_class: 'espaces-entete'});
        entete.add_child(boutonIcone('go-previous-symbolic', 'Retour', () => this._montrerListe()));
        entete.add_child(etiquette(espace ? 'Modifier' : 'Nouvel espace', 'espaces-titre-fiche'));
        this.add_child(entete);

        this._nom = new St.Entry({
            style_class: 'espaces-champ', hint_text: 'Nom', can_focus: true, x_expand: true,
            text: espace?.nom ?? this._nomLibre(),
        });
        this._nom.clutter_text.connect('text-changed', () => this._montrerValidite());
        this._nom.clutter_text.connect('activate', () => this._enregistrer(espace));
        this.add_child(this._nom);

        this._cadreFenetres = new St.BoxLayout({orientation: VERTICAL, x_expand: true});
        this.add_child(this._cadreFenetres);
        this._erreur = phrase('', 'espaces-erreur');
        this._erreur.hide();
        this.add_child(this._erreur);

        this._valider = boutonTexte('Enregistrer', () => this._enregistrer(espace), 'espaces-principal');
        this.add_child(this._valider);
        if (espace) {
            const pied = new St.BoxLayout({style_class: 'espaces-pied'});
            pied.add_child(boutonTexte('Reprendre les fenêtres ouvertes', () => this._montrerFenetres(relever())));
            pied.add_child(new St.Widget({x_expand: true}));
            pied.add_child(this._boutonSupprimer(espace));
            this.add_child(pied);
        }

        this._montrerFenetres(espace ? {fenetres: espace.fenetres, inconnues: []} : relever());
        this._nom.grab_key_focus();
        this._nom.clutter_text.set_selection(0, -1);
    }

    _montrerFenetres({fenetres, inconnues}) {
        this._choix = fenetres.map(fenetre => ({fenetre, garde: true}));
        vider(this._cadreFenetres);
        if (fenetres.length) {
            const [vue, liste] = defilant();
            // La fenêtre de devant en premier.
            for (const choix of [...this._choix].reverse())
                liste.add_child(this._ligneFenetre(vue, choix));
            this._cadreFenetres.add_child(vue);
        } else {
            this._cadreFenetres.add_child(phrase('Aucune fenêtre ouverte.', 'espaces-vide'));
        }
        if (inconnues.length) {
            this._cadreFenetres.add_child(phrase(
                `Impossible à rouvrir, car GNOME ne connaît pas l’appli : ${inconnues.join(', ')}`, 'espaces-note'));
        }
        this._montrerValidite();
    }

    _ligneFenetre(vue, choix) {
        const {fenetre} = choix;
        const textes = new St.BoxLayout({style_class: 'espaces-textes', orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        textes.add_child(etiquette(fenetre.titre || fenetre.nom, 'espaces-fenetre'));
        textes.add_child(etiquette(detail(fenetre), 'espaces-detail'));
        const coche = new St.Icon({icon_name: 'object-select-symbolic', style_class: 'espaces-coche', y_align: CENTRE});
        const boite = new St.BoxLayout({style_class: 'espaces-ligne-contenu', x_expand: true});
        for (const enfant of [iconeAppli(fenetre.appli, 28), textes, coche])
            boite.add_child(enfant);

        const ligne = new St.Button({
            style_class: 'espaces-ligne', child: boite, can_focus: true, x_expand: true, toggle_mode: true,
            checked: true, accessible_name: fenetre.titre || fenetre.nom,
        });
        ligne.connect('notify::checked', () => {
            choix.garde = ligne.checked;
            coche.opacity = ligne.checked ? 255 : 0;
            boite.opacity = ligne.checked ? 255 : 120;
            this._montrerValidite();
        });
        suivreFocus(vue, ligne);
        return ligne;
    }

    _boutonSupprimer(espace) {
        const bouton = boutonTexte('Supprimer', () => {
            if (this._attente) {
                if (this._essayer(() => this._stockage.supprimer(espace)))
                    this._montrerListe();
                return;
            }
            bouton.label = 'Supprimer ?';
            this._attente = GLib.timeout_add(GLib.PRIORITY_DEFAULT, CONFIRMATION, () => {
                this._attente = 0;
                bouton.label = 'Supprimer';
                return GLib.SOURCE_REMOVE;
            });
        }, 'espaces-rouge');
        return bouton;
    }

    _oublierConfirmation() {
        if (this._attente)
            GLib.source_remove(this._attente);
        this._attente = 0;
    }

    _valide() {
        return this._nom.text.trim() !== '' && this._choix.some(c => c.garde);
    }

    _montrerValidite() {
        const valide = this._valide();
        this._valider.reactive = this._valider.can_focus = valide;
        this._valider.opacity = valide ? 255 : 110;
    }

    _enregistrer(espace) {
        if (!this._valide())
            return;
        const nouveau = {
            id: espace?.id ?? GLib.uuid_string_random(),
            nom: this._nom.text.trim(),
            fenetres: this._choix.filter(c => c.garde).map(c => c.fenetre),
        };
        if (this._essayer(() => this._stockage.enregistrer(nouveau)))
            this._montrerListe();
    }

    _essayer(action) {
        try {
            action();
            return true;
        } catch (e) {
            logError(e, 'Espaces de travail');
            this._erreur.text = `Enregistrement impossible : ${e.message}`;
            this._erreur.show();
            return false;
        }
    }

    _nomLibre() {
        const pris = new Set(this._stockage.espaces.map(e => e.nom));
        let numero = 1;
        while (pris.has(`Espace ${numero}`))
            numero++;
        return `Espace ${numero}`;
    }
});

// Retirer avant de détruire : sinon GNOME 51 recalcule une liste à moitié détruite sous la souris.
function vider(boite) {
    for (const enfant of boite.get_children()) {
        boite.remove_child(enfant);
        enfant.destroy();
    }
}

function etiquette(texte, classe) {
    const label = new St.Label({text: texte, style_class: classe, y_align: CENTRE});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return label;
}

function phrase(texte, classe) {
    const label = new St.Label({text: texte, style_class: classe, x_expand: true});
    label.clutter_text.set({line_wrap: true, ellipsize: Pango.EllipsizeMode.NONE});
    return label;
}

function boutonTexte(texte, action, classe = '') {
    const b = new St.Button({label: texte, style_class: `espaces-bouton ${classe}`, can_focus: true});
    b.connect('clicked', action);
    return b;
}

function boutonIcone(icone, nom, action) {
    const b = new St.Button({
        style_class: 'espaces-bouton-icone', can_focus: true, accessible_name: nom, y_align: CENTRE,
        child: new St.Icon({icon_name: icone, style_class: 'espaces-icone'}),
    });
    b.connect('clicked', action);
    return b;
}

function iconeAppli(id, taille) {
    return Shell.AppSystem.get_default().lookup_app(id)?.create_icon_texture(taille) ??
        new St.Icon({icon_name: 'application-x-executable-symbolic', icon_size: taille});
}

// Rend [la vue, la boîte à remplir].
function defilant() {
    const liste = new St.BoxLayout({style_class: 'espaces-liste', orientation: VERTICAL, x_expand: true});
    // Boîte sans marge autour de la liste : une marge couperait le contenu avant le bord.
    const cadre = new St.BoxLayout({orientation: VERTICAL});
    cadre.add_child(liste);
    const vue = new St.ScrollView({
        style_class: 'espaces-vue', child: cadre, overlay_scrollbars: true, x_expand: true,
        hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
    });
    return [vue, liste];
}

function suivreFocus(vue, ligne) {
    ligne.connect('key-focus-in', () => ensureActorVisibleInScrollView(vue, ligne));
}

const pluriel = (nombre, mot) => `${nombre} ${mot}${nombre > 1 ? 's' : ''}`;

function resume(fenetres) {
    const ecrans = new Set(fenetres.map(f => `${f.ecran.cle}|${f.ecran.prise}`)).size;
    return pluriel(fenetres.length, 'fenêtre') + (ecrans > 1 ? `\n${pluriel(ecrans, 'écran')}` : '');
}

function detail(fenetre) {
    return [
        fenetre.nom,
        fenetre.partout ? 'tous les bureaux' : fenetre.bureau === null ? null : `bureau ${fenetre.bureau + 1}`,
        fenetre.ecran.nom,
        fenetre.reduite ? 'réduite' : {agrandie: 'agrandie', plein: 'plein écran'}[fenetre.etat],
    ].filter(Boolean).join(' · ');
}
