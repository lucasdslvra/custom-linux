// Le panneau : le rendez-vous à venir en grand, puis la liste des sept prochains jours.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';

import {heure, nomDuJour, reste} from './horaires.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;
const MAXIMUM = 25; // rendez-vous dans la liste

export const Panneau = GObject.registerClass(
class Panneau extends St.BoxLayout {
    // actions : rejoindre(evenement), reglages(), fermer()
    _init(source, reglages, actions) {
        super._init({style_class: 'rdv-panneau', orientation: VERTICAL});
        this._source = source;
        this._actions = actions;
        this.ouvert = false;

        this._contenu = new St.BoxLayout({style_class: 'rdv-contenu', orientation: VERTICAL, x_expand: true});
        const cadre = new St.BoxLayout({orientation: VERTICAL});
        cadre.add_child(this._contenu);
        this._vue = new St.ScrollView({
            style_class: 'rdv-vue', child: cadre, overlay_scrollbars: true, x_expand: true, y_expand: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
        this.add_child(this._vue);

        const pied = new St.BoxLayout({style_class: 'rdv-pied'});
        this._agenda = bouton('Ouvrir Agenda', () => {
            actions.fermer();
            agendaParDefaut()?.launch([], global.create_app_launch_context(0, -1));
        });
        pied.add_child(this._agenda);
        pied.add_child(new St.Widget({x_expand: true}));
        pied.add_child(bouton('Réglages', () => actions.reglages()));
        this.add_child(pied);
    }

    afficher(evenement, maintenant) {
        if (!this.ouvert) {
            this._vider();
            return;
        }
        const aVenir = this._source.evenements.filter(e => e.fin > maintenant);
        const principal = evenement ?? aVenir.find(e => !e.jour) ?? null;
        const autres = aVenir.filter(e => e !== principal).slice(0, MAXIMUM);

        // Chaque minute, seul le temps restant change : le reste garde sa place et le clavier.
        const cle = JSON.stringify([principal, autres, this._source.comptes, this._source.erreur,
            this._source.pret, nomDuJour(maintenant, 0)]);
        if (cle !== this._cle) {
            this._vider();
            this._cle = cle;
            this._agenda.visible = agendaParDefaut() !== null;
            this._construire(principal, autres, maintenant);
        }
        if (this._reste)
            this._reste.text = `${plage(principal, maintenant)} · ${reste(principal, maintenant, true)}`;
    }

    _vider() {
        this._cle = null;
        this._reste = null;
        this._contenu.destroy_all_children();
    }

    _construire(principal, autres, maintenant) {
        const {erreur, pret, comptes} = this._source;
        if (erreur) {
            this._message('Les calendriers de GNOME sont introuvables.',
                'Installe-les avec : sudo dnf install evolution-data-server');
            return;
        }
        if (principal)
            this._contenu.add_child(this._carte(principal));

        let jour = null;
        for (const evenement of autres) {
            const nom = nomDuJour(evenement.debut, maintenant);
            if (nom !== jour)
                this._contenu.add_child(new St.Label({text: nom, style_class: 'rdv-jour'}));
            jour = nom;
            this._contenu.add_child(this._ligne(evenement));
        }

        if (!pret)
            this._message('Lecture des calendriers…');
        else if (!principal && !autres.length && comptes)
            this._message('Rien de prévu cette semaine');
        if (pret && !comptes) {
            if (!principal && !autres.length) {
                this._message('Aucun calendrier en ligne',
                    'Relie ton compte Google, Microsoft ou Nextcloud pour voir tes réunions ici.');
            }
            this._contenu.add_child(bouton('Relier un compte', () => {
                this._actions.fermer();
                ouvrirComptes();
            }, 'rdv-relier'));
        }
    }

    _message(titre, detail = '') {
        const boite = new St.BoxLayout({style_class: 'rdv-message', orientation: VERTICAL, x_expand: true});
        boite.add_child(texte(titre, 'rdv-message-titre', true));
        if (detail)
            boite.add_child(texte(detail, 'rdv-detail', true));
        this._contenu.add_child(boite);
    }

    _carte(evenement) {
        const carte = new St.BoxLayout({style_class: 'rdv-carte', orientation: VERTICAL, x_expand: true});
        const titre = new St.BoxLayout({style_class: 'rdv-ligne-titre', x_expand: true});
        titre.add_child(pastille(evenement));
        titre.add_child(texte(evenement.titre, 'rdv-carte-titre', true));
        carte.add_child(titre);
        this._reste = texte('', 'rdv-carte-heure');
        carte.add_child(this._reste);
        const lieu = lieuDe(evenement);
        if (lieu)
            carte.add_child(texte(lieu, 'rdv-detail', true));
        if (evenement.lien) {
            const boutons = new St.BoxLayout({style_class: 'rdv-boutons', x_expand: true});
            const rejoindre = bouton(`Rejoindre · ${evenement.service}`,
                () => this._actions.rejoindre(evenement), 'rdv-rejoindre');
            rejoindre.x_expand = true;
            boutons.add_child(rejoindre);
            const copier = boutonIcone('edit-copy-symbolic', 'Copier le lien', () => {
                St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, evenement.lien);
                copier.child.icon_name = 'object-select-symbolic';
            });
            boutons.add_child(copier);
            carte.add_child(boutons);
        }
        return carte;
    }

    _ligne(evenement) {
        const ligne = new St.BoxLayout({style_class: 'rdv-ligne', x_expand: true});
        ligne.add_child(pastille(evenement));
        ligne.add_child(new St.Label({
            text: evenement.jour ? 'Jour' : heure(evenement.debut), style_class: 'rdv-heure', y_align: CENTRE,
        }));
        const textes = new St.BoxLayout({orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        textes.add_child(texte(evenement.titre, 'rdv-titre'));
        const detail = lieuDe(evenement) || (evenement.lien ? evenement.service : '');
        if (detail)
            textes.add_child(texte(detail, 'rdv-detail'));
        ligne.add_child(textes);
        if (evenement.lien) {
            const rejoindre = boutonIcone('camera-web-symbolic', `Rejoindre ${evenement.titre}`,
                () => this._actions.rejoindre(evenement));
            rejoindre.connect('key-focus-in', () => ensureActorVisibleInScrollView(this._vue, ligne));
            ligne.add_child(rejoindre);
        }
        return ligne;
    }
});

function texte(contenu, classe, plusieursLignes = false) {
    const label = new St.Label({
        text: plusieursLignes ? contenu : contenu.replace(/\s+/g, ' '), style_class: classe, x_expand: true,
    });
    label.clutter_text.set({
        ellipsize: plusieursLignes ? Pango.EllipsizeMode.NONE : Pango.EllipsizeMode.END,
        line_wrap: plusieursLignes,
        line_wrap_mode: Pango.WrapMode.WORD_CHAR,
    });
    return label;
}

function pastille({couleur, calendrier}) {
    const point = new St.Widget({style_class: 'rdv-point', y_align: CENTRE, accessible_name: calendrier});
    if (/^#[0-9a-f]{6,12}$/i.test(couleur ?? ''))
        point.style = `background-color: ${couleur};`;
    return point;
}

function bouton(nom, action, classe = 'rdv-bouton') {
    const b = new St.Button({label: nom, style_class: classe, can_focus: true});
    b.connect('clicked', action);
    return b;
}

function boutonIcone(icone, nom, action) {
    const b = new St.Button({
        style_class: 'rdv-bouton-icone', can_focus: true, accessible_name: nom, y_align: CENTRE,
        child: new St.Icon({icon_name: icone}),
    });
    b.connect('clicked', action);
    return b;
}

function plage(evenement, maintenant) {
    const jour = nomDuJour(evenement.debut, maintenant);
    const heures = `${heure(evenement.debut)} – ${heure(evenement.fin)}`;
    return jour === 'Aujourd’hui' ? heures : `${jour}, ${heures}`;
}

// Le lieu, sauf s'il ne contient que le lien de la réunion.
function lieuDe({lieu}) {
    return /^https?:\/\/\S+$/.test(lieu) ? '' : lieu;
}

function agendaParDefaut() {
    return Gio.AppInfo.get_default_for_type('text/calendar', false);
}

function ouvrirComptes() {
    const appli = Shell.AppSystem.get_default().lookup_app('gnome-online-accounts-panel.desktop');
    if (appli) {
        appli.activate();
        return;
    }
    try {
        Gio.Subprocess.new(['gnome-control-center', 'online-accounts'], Gio.SubprocessFlags.NONE);
    } catch (e) {
        logError(e, 'Prochain rendez-vous');
    }
}
