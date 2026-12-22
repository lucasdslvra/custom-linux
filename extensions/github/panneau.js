// Le panneau : tests en échec, tes PR, celles à relire, puis les notifications.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;

const ICONES = {
    PullRequest: 'pr', Issue: 'ticket', Release: 'version', Discussion: 'discussion', Commit: 'commit',
    CheckSuite: 'echec', WorkflowRun: 'echec', RepositoryVulnerabilityAlert: 'alerte',
    RepositoryDependabotAlertsThread: 'alerte',
};
const RAISONS = {
    approval_requested: 'déploiement à approuver', assign: 'on te l’a confié', author: 'réponse sur ton sujet',
    ci_activity: 'tests terminés', comment: 'réponse', invitation: 'invitation', manual: 'suivi',
    mention: 'on te mentionne', review_requested: 'relecture demandée', security_alert: 'faille de sécurité',
    state_change: 'fermé ou fusionné', subscribed: 'dépôt suivi', team_mention: 'ton équipe est mentionnée',
};
const AVIS = {APPROVED: 'approuvée', CHANGES_REQUESTED: 'à corriger', REVIEW_REQUIRED: 'attend un avis'};
const TESTS = {ok: 'tests réussis', cours: 'tests en cours', echec: 'tests en échec', aucun: null};

const phrase = morceaux => morceaux.filter(m => m).join(' · ');

export const nomsDesEchecs = ({tests}) => {
    const noms = tests.echecs.map(e => e.nom);
    return noms.length > 3 ? `${noms.slice(0, 3).join(', ')} et ${noms.length - 3} de plus` : noms.join(', ');
};
// Un seul test raté : sa page. Plusieurs : la liste des tests.
export const pageDesEchecs = ({tests, pageTests}) =>
    tests.echecs.length === 1 && tests.echecs[0].url ? tests.echecs[0].url : pageTests;

function ilYA(date) {
    const minutes = Math.floor((Date.now() - new Date(date)) / 60000);
    if (minutes < 1)
        return 'à l’instant';
    if (minutes < 60)
        return `il y a ${minutes} min`;
    if (minutes < 24 * 60)
        return `il y a ${Math.floor(minutes / 60)} h`;
    const jours = Math.floor(minutes / 1440);
    return jours === 1 ? 'hier' : `il y a ${jours} jours`;
}

function texte(style, options = {}) {
    const label = new St.Label({style_class: style, y_align: CENTRE, ...options});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return label;
}

function paragraphe(style) {
    const label = new St.Label({style_class: style, x_expand: true});
    label.clutter_text.line_wrap = true;
    label.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    return label;
}

function bouton(gicon, nom, action) {
    const b = new St.Button({
        style_class: 'gh-bouton', can_focus: true, y_align: CENTRE, accessible_name: nom,
        child: new St.Icon({gicon, style_class: 'gh-icone'}),
    });
    b.connect('clicked', action);
    return b;
}

// Une ligne garde ses éléments : sinon elle disparaîtrait sous la souris à chaque lecture.
const Ligne = GObject.registerClass(
class Ligne extends St.BoxLayout {
    _init(icone, surOuvrir) {
        super._init({style_class: 'gh-ligne', x_expand: true});
        this._icone = icone;
        const contenu = new St.BoxLayout({style_class: 'gh-ligne-contenu', x_expand: true});
        this._marque = new St.Icon({style_class: 'gh-marque', y_align: CENTRE});
        const textes = new St.BoxLayout({orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        this._titre = texte('gh-nom');
        this._detail = texte('gh-detail');
        textes.add_child(this._titre);
        textes.add_child(this._detail);
        contenu.add_child(this._marque);
        contenu.add_child(textes);
        this._ouvrir = new St.Button({style_class: 'gh-ouvrir', can_focus: true, x_expand: true, child: contenu});
        this._ouvrir.connect('clicked', () => surOuvrir(this._donnees));
        this._lu = bouton(icone('lu'), 'Marquer comme lue', () => this._donnees.lire());
        this.add_child(this._ouvrir);
        this.add_child(this._lu);
    }

    // donnees : {titre, detail, marque, couleur, url, lire}
    montrer(donnees) {
        const {titre, detail, marque, couleur, lire} = donnees;
        this._donnees = donnees;
        this._titre.text = titre;
        this._detail.text = detail;
        this._ouvrir.accessible_name = `${titre}, ${detail}`;
        this._lu.visible = !!lire;
        if (marque !== this._nomMarque) {
            this._nomMarque = marque;
            this._marque.gicon = this._icone(marque);
        }
        this._marque.style_class = `gh-marque ${couleur ? `gh-${couleur}` : ''}`;
    }
});

// Un titre, puis une carte avec ses lignes ou une phrase quand elle est vide.
const Section = GObject.registerClass(
class Section extends St.BoxLayout {
    _init(titre, icone, surOuvrir, action = null) {
        super._init({orientation: VERTICAL, style_class: 'gh-section', x_expand: true});
        this._creer = () => new Ligne(icone, surOuvrir);
        this._lignes = new Map();

        const entete = new St.BoxLayout({style_class: 'gh-entete', x_expand: true});
        entete.add_child(texte('gh-titre', {text: titre}));
        this._nombre = texte('gh-detail', {x_expand: true});
        entete.add_child(this._nombre);
        if (action) {
            this._action = new St.Button({
                style_class: 'gh-bouton gh-bouton-texte', label: action.texte, can_focus: true, y_align: CENTRE,
            });
            this._action.connect('clicked', action.faire);
            entete.add_child(this._action);
        }
        this.add_child(entete);

        this._carte = new St.BoxLayout({orientation: VERTICAL, style_class: 'gh-carte', x_expand: true});
        this._message = paragraphe('gh-message');
        this._carte.add_child(this._message);
        this.add_child(this._carte);
    }

    // elements : [{cle, ...}] au format de Ligne.montrer
    montrer(elements, message, nombre = `${elements.length}`) {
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
        this._nombre.text = elements.length ? nombre : '';
        if (this._action)
            this._action.visible = elements.length > 0;
        this._message.text = message ?? '';
        this._message.visible = !!message;
    }
});

export const Panneau = GObject.registerClass(
class Panneau extends St.BoxLayout {
    // ouvrir(url) : ouvre une page et ferme le panneau
    _init(icone, suivi, ouvrir) {
        super._init({orientation: VERTICAL, style_class: 'gh-panneau'});
        this._suivi = suivi;

        const entete = new St.BoxLayout({style_class: 'gh-tete', x_expand: true});
        entete.add_child(new St.Icon({gicon: icone('github'), style_class: 'gh-logo', y_align: CENTRE}));
        const textes = new St.BoxLayout({orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        this._login = texte('gh-nom');
        this._etat = texte('gh-detail');
        textes.add_child(this._login);
        textes.add_child(this._etat);
        entete.add_child(textes);
        this._actualiser = bouton(icone('actualiser'), 'Actualiser', () => suivi.actualiser());
        entete.add_child(this._actualiser);
        this.add_child(entete);

        // Ce qu'il faut faire quand GitHub ne répond pas.
        this._aide = new St.BoxLayout({orientation: VERTICAL, style_class: 'gh-carte gh-aide', x_expand: true});
        this._aideTexte = paragraphe('gh-message');
        this._commande = paragraphe('gh-commande');
        this._copier = new St.Button({
            style_class: 'gh-bouton gh-bouton-texte', label: 'Copier la commande', can_focus: true,
            x_align: Clutter.ActorAlign.START,
        });
        this._copier.connect('clicked', () => {
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, this._commande.text);
            this._copier.label = 'Copiée';
        });
        for (const element of [this._aideTexte, this._commande, this._copier])
            this._aide.add_child(element);
        this.add_child(this._aide);

        const surOuvrir = ({url, lire}) => {
            ouvrir(url);
            lire?.();
        };
        this._echecs = new Section('Tests en échec', icone, surOuvrir);
        this._prs = new Section('Tes PR', icone, surOuvrir);
        this._relire = new Section('À relire', icone, surOuvrir);
        this._notifications = new Section('Notifications', icone, surOuvrir,
            {texte: 'Tout marquer comme lu', faire: () => suivi.toutLire()});
        const contenu = new St.BoxLayout({orientation: VERTICAL, style_class: 'gh-contenu', x_expand: true});
        for (const section of [this._echecs, this._prs, this._relire, this._notifications])
            contenu.add_child(section);
        // Boîte sans marge autour du contenu : une marge le couperait avant le bord.
        const cadre = new St.BoxLayout({orientation: VERTICAL});
        cadre.add_child(contenu);
        this._defilement = new St.ScrollView({
            style_class: 'gh-defilement', child: cadre, overlay_scrollbars: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
        this.add_child(this._defilement);
    }

    ouvrir() {
        this._defilement.vadjustment.value = 0;
        this._copier.label = 'Copier la commande';
        this.montrer();
    }

    montrer() {
        const s = this._suivi;
        this._login.text = s.login ?? 'GitHub';
        this._etat.text = s.charge ? 'Actualisation…' : s.date ? `Actualisé ${ilYA(s.date)}` : '';
        this._etat.visible = !!this._etat.text;
        this._actualiser.reactive = !s.charge;
        this._actualiser.opacity = s.charge ? 110 : 255;

        this._aide.visible = !!s.erreur;
        this._aideTexte.text = s.erreur?.message ?? '';
        this._commande.text = s.erreur?.commande ?? '';
        this._commande.visible = this._copier.visible = !!s.erreur?.commande;
        // Hors ligne, les dernières infos restent visibles.
        this._defilement.visible = s.date > 0 && !s.erreur?.commande;
        if (!this._defilement.visible)
            return;

        const echecs = s.echecs;
        this._echecs.visible = echecs.length > 0;
        this._echecs.montrer(echecs.map(e => ({
            cle: e.cle, titre: nomsDesEchecs(e), detail: phrase([e.depot, e.lieu]),
            marque: 'echec', couleur: 'echec', url: pageDesEchecs(e),
        })));
        this._prs.montrer(s.prs.map(p => this._pr(p, false)), s.prs.length ? null : 'Aucune PR ouverte.');
        this._relire.visible = s.relire.length > 0;
        this._relire.montrer(s.relire.map(p => this._pr(p, true)));
        const probleme = s.erreur ? null : s.erreurNotifications?.message;
        this._notifications.montrer(s.notifications.map(n => ({
            cle: n.id, titre: n.titre, detail: phrase([n.depot, RAISONS[n.raison], ilYA(n.date)]),
            marque: ICONES[n.type] ?? 'cloche', couleur: null, url: n.url, lire: () => s.lire(n),
        })), probleme ?? (s.notifications.length ? null : 'Tout est lu.'), nombreDe(s));
    }

    _pr(p, relecture) {
        return {
            cle: p.cle,
            titre: p.titre,
            detail: phrase([
                `${p.depot} #${p.numero}`,
                relecture ? `de ${p.auteur ?? 'compte supprimé'}` : null,
                p.brouillon ? 'brouillon' : null,
                p.conflit ? 'en conflit' : null,
                relecture ? null : AVIS[p.avis],
                TESTS[p.tests.etat],
            ]),
            marque: 'pr', couleur: p.tests.etat, url: p.url,
        };
    }
});

// GitHub n'en envoie que 50 à la fois.
export const nombreDe = ({notifications, complet}) => `${notifications.length}${complet ? '' : '+'}`;
