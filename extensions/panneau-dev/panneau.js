// Le panneau : serveurs, conteneurs, puis les autres ports.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {duree} from './commandes.js';
import {adresseWeb, aUnePage} from './ports.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;
const CONFIRMATION = 3000; // ms pendant lesquelles « Arrêter ? » attend un deuxième clic

const ETATS = {
    created: 'jamais démarré', exited: 'arrêté', stopped: 'arrêté', paused: 'en pause', restarting: 'redémarre',
    dead: 'en panne', configured: 'jamais démarré', initialized: 'jamais démarré',
};

function texte(style, options = {}) {
    const label = new St.Label({style_class: style, y_align: CENTRE, ...options});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return label;
}

// Une ligne garde ses éléments : sinon un bouton disparaîtrait sous la souris à chaque lecture.
const Ligne = GObject.registerClass(
class Ligne extends St.BoxLayout {
    _init(icone, surOuvrir) {
        super._init({style_class: 'dev-ligne', x_expand: true});
        this._icone = icone;
        this._attente = 0;

        this._pastille = new St.Widget({style_class: 'dev-pastille', y_align: CENTRE});
        const textes = new St.BoxLayout({orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        this._titre = texte('dev-nom');
        this._detail = texte('dev-detail');
        textes.add_child(this._titre);
        textes.add_child(this._detail);
        this._ports = texte('dev-ports');
        this._ouvrir = new St.Button({
            style_class: 'dev-bouton', can_focus: true, y_align: CENTRE,
            child: new St.Icon({gicon: icone('ouvrir'), style_class: 'dev-icone'}),
        });
        this._ouvrir.connect('clicked', () => surOuvrir(this._adresse));
        this._action = new St.Button({style_class: 'dev-bouton', can_focus: true, y_align: CENTRE});
        this._action.connect('clicked', () => this._cliquer());

        for (const element of [this._pastille, textes, this._ports, this._ouvrir, this._action])
            this.add_child(element);
        this.connect('destroy', () => this._oublierConfirmation());
    }

    // donnees : {titre, detail, alerte, actif, ports, adresse, action}
    // action : null ou {icone, nom, texte, style, occupe, confirmer, faire}
    montrer(donnees) {
        const {titre, detail, alerte, actif, ports, adresse} = donnees;
        this._donnees = donnees;
        this._adresse = adresse;
        this._titre.text = titre;
        this._detail.text = detail;
        this._detail.visible = !!detail;
        this._classe(this._detail, 'dev-alerte', alerte);
        this._classe(this._pastille, 'dev-actif', actif);
        this._ports.text = ports.length > 2 ? `${ports.slice(0, 2).join('  ')}  +${ports.length - 2}` : ports.join('  ');
        this._ports.visible = ports.length > 0;
        this._ouvrir.visible = !!adresse;
        this._ouvrir.accessible_name = `Ouvrir ${titre} dans le navigateur`;
        this._montrerAction();
    }

    _montrerAction() {
        const {action, titre} = this._donnees;
        this._action.visible = !!action;
        if (!action)
            return;
        const mot = this._attente ? 'Arrêter ?' : action.texte;
        const forme = `${mot ?? ''}|${action.icone}`;
        if (forme !== this._forme) {
            this._forme = forme;
            this._action.child = mot
                ? new St.Label({text: mot, y_align: CENTRE})
                : new St.Icon({gicon: this._icone(action.icone), style_class: 'dev-icone'});
        }
        this._classe(this._action, 'dev-bouton-texte', !!mot);
        this._classe(this._action, 'dev-rouge', action.icone === 'arreter' && !action.occupe);
        this._action.reactive = !action.occupe;
        this._action.accessible_name = `${mot ?? action.nom} ${titre}`;
    }

    _cliquer() {
        const {action} = this._donnees;
        if (action.confirmer && !this._attente) {
            this._attente = GLib.timeout_add(GLib.PRIORITY_DEFAULT, CONFIRMATION, () => {
                this._attente = 0;
                this._montrerAction();
                return GLib.SOURCE_REMOVE;
            });
            this._montrerAction();
            return;
        }
        this._oublierConfirmation();
        action.faire();
    }

    _oublierConfirmation() {
        if (this._attente)
            GLib.source_remove(this._attente);
        this._attente = 0;
    }

    _classe(element, nom, presente) {
        if (presente)
            element.add_style_class_name(nom);
        else
            element.remove_style_class_name(nom);
    }
});

// Un titre, puis une carte avec ses lignes ou une phrase quand elle est vide.
const Section = GObject.registerClass(
class Section extends St.BoxLayout {
    _init(titre, icone, surOuvrir, repliable = false) {
        super._init({orientation: VERTICAL, style_class: 'dev-section', x_expand: true});
        this._creer = () => new Ligne(icone, surOuvrir);
        this._lignes = new Map();
        this._repliee = repliable;

        const entete = new St.BoxLayout({style_class: 'dev-entete', x_expand: true});
        entete.add_child(texte('dev-titre', {text: titre, x_expand: true}));
        this._nombre = texte('dev-detail');
        entete.add_child(this._nombre);
        if (repliable) {
            this._fleche = new St.Icon({
                gicon: icone('fleche'), style_class: 'dev-icone dev-fleche',
            });
            this._fleche.set_pivot_point(0.5, 0.5);
            entete.add_child(this._fleche);
            const bouton = new St.Button({
                style_class: 'dev-repli', child: entete, can_focus: true, x_expand: true, accessible_name: titre,
            });
            bouton.connect('clicked', () => {
                this._repliee = !this._repliee;
                this._replier();
            });
            this.add_child(bouton);
        } else {
            this.add_child(entete);
        }

        this._carte = new St.BoxLayout({orientation: VERTICAL, style_class: 'dev-carte', x_expand: true});
        this._messages = new St.Label({style_class: 'dev-message'});
        this._messages.clutter_text.line_wrap = true;
        this._messages.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this._carte.add_child(this._messages);
        this.add_child(this._carte);
        this._replier();
    }

    _replier() {
        this._carte.visible = !this._repliee;
        if (this._fleche)
            this._fleche.rotation_angle_z = this._repliee ? 0 : 90;
    }

    // elements : [{cle, ...}] au format de Ligne.montrer
    montrer(elements, messages) {
        const cles = new Set(elements.map(e => e.cle));
        for (const [cle, ligne] of this._lignes) {
            if (!cles.has(cle)) {
                ligne.destroy();
                this._lignes.delete(cle);
            }
        }
        elements.forEach((e, i) => {
            let ligne = this._lignes.get(e.cle);
            if (!ligne) {
                ligne = this._creer();
                this._lignes.set(e.cle, ligne);
                this._carte.add_child(ligne);
            }
            // La phrase occupe la première place.
            if (this._carte.get_child_at_index(i + 1) !== ligne)
                this._carte.set_child_at_index(ligne, i + 1);
            ligne.montrer(e);
        });
        this._nombre.text = elements.length ? `${elements.length}` : '';
        this._messages.text = messages.join('\n');
        this._messages.visible = messages.length > 0;
    }
});

export const Panneau = GObject.registerClass(
class Panneau extends St.ScrollView {
    _init(icone, surveillance, fermer) {
        const contenu = new St.BoxLayout({orientation: VERTICAL, style_class: 'dev-contenu', x_expand: true});
        // Boîte sans marge autour du contenu : une marge le couperait avant le bord.
        const cadre = new St.BoxLayout({orientation: VERTICAL});
        cadre.add_child(contenu);
        super._init({
            style_class: 'dev-panneau', child: cadre, overlay_scrollbars: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
        this._surveillance = surveillance;

        const ouvrir = adresse => {
            fermer();
            try {
                Gio.AppInfo.launch_default_for_uri(adresse, global.create_app_launch_context(0, -1));
            } catch (e) {
                surveillance.signaler(`Impossible d’ouvrir ${adresse}`, e.message);
            }
        };
        this._serveurs = new Section('Serveurs', icone, ouvrir);
        this._conteneurs = new Section('Conteneurs', icone, ouvrir);
        this._autres = new Section('Autres ports ouverts', icone, ouvrir, true);
        for (const section of [this._serveurs, this._conteneurs, this._autres])
            contenu.add_child(section);
    }

    ouvrir() {
        this.vadjustment.value = 0;
        this.montrer();
    }

    montrer() {
        const s = this._surveillance;
        const messagesServeurs = s.erreur ? [`Ports illisibles : ${s.erreur}`]
            : s.serveurs.length ? [] : ['Aucun serveur lancé.'];
        this._serveurs.montrer(s.serveurs.map(p => this._programme(p)), messagesServeurs);

        const messages = [...s.messages];
        if (!s.moteurs)
            messages.push('Lecture des conteneurs…');
        else if (!s.conteneurs.length && !messages.length)
            messages.push('Aucun conteneur.');
        this._conteneurs.visible = s.moteurs?.length !== 0;
        // Pendant une relecture, on garde ce qui est déjà affiché.
        this._conteneurs.montrer(s.conteneurs.map(c => this._conteneur(c)), s.conteneurs.length ? s.messages : messages);

        this._autres.visible = s.autres.length > 0;
        this._autres.montrer(s.autres.map(p => this._programme(p)), []);
    }

    _programme(p) {
        const arret = this._surveillance.arretDe(p);
        const page = p.web ? p.ports.find(x => aUnePage(x.port)) : null;
        const details = [p.outil, p.age === null ? 'Système' : duree(p.age), p.reseau ? 'ouvert au réseau' : null];
        return {
            cle: p.id,
            titre: p.titre,
            detail: arret === 'bloque' ? 'Ne se ferme pas' : phrase(details),
            alerte: arret === 'bloque',
            actif: p.dev,
            ports: p.ports.map(x => x.port),
            adresse: page ? adresseWeb(page.adresse, page.port) : null,
            action: p.arretable ? {
                icone: 'arreter', nom: 'Arrêter',
                texte: {encours: 'Arrêt…', bloque: 'Forcer'}[arret] ?? null,
                occupe: arret === 'encours',
                // Une appli ouverte peut contenir du travail non enregistré.
                confirmer: !p.dev && !arret,
                faire: () => this._surveillance.arreter(p),
            } : null,
        };
    }

    _conteneur(c) {
        const s = this._surveillance;
        const actif = ['running', 'restarting', 'paused'].includes(c.etat);
        const enCours = s.actionDe(c);
        const page = c.etat === 'running' ? c.ports.find(x => aUnePage(x.dedans)) : null;
        const action = actif ? 'stop' : 'start';
        return {
            cle: c.cle,
            titre: c.nom,
            detail: phrase([
                c.image, c.malade ? 'ne répond pas' : c.duree ?? ETATS[c.etat], c.projet,
                s.moteurs?.length > 1 ? c.moteur.nom : null,
            ]),
            alerte: c.malade || c.etat === 'dead',
            actif: c.etat === 'running',
            ports: actif ? c.ports.map(x => x.port) : [],
            adresse: page ? adresseWeb(page.adresse, page.port) : null,
            action: ['stopping', 'removing'].includes(c.etat) && !enCours ? null : {
                icone: actif ? 'arreter' : 'demarrer', nom: actif ? 'Arrêter' : 'Démarrer',
                texte: {stop: 'Arrêt…', start: 'Démarrage…'}[enCours] ?? null,
                occupe: !!enCours,
                confirmer: false,
                faire: () => s.agir(c, action),
            },
        };
    }
});

const phrase = morceaux => morceaux.filter(m => m).join(' · ');
