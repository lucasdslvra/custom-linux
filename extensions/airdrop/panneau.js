// Le panneau : les fichiers à envoyer, puis les appareils proches.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {Switch} from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {decrire, fichiersCopies, taille} from './fichiers.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;
const COLONNES = 3;
// Deux lignes sous le rond.
const NOM_MAX = 26;
const BLEU = [0x0a / 255, 0x84 / 255, 1];
const VERT = [0x30 / 255, 0xd1 / 255, 0x58 / 255];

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

function boutonTexte(label, action) {
    const b = new St.Button({style_class: 'ad-bouton', label, can_focus: true, y_align: CENTRE});
    b.connect('clicked', action);
    return b;
}

// Un appareil : un rond avec son dessin, entouré d'un anneau pendant l'envoi.
const Bulle = GObject.registerClass(
class Bulle extends St.Button {
    _init(icone, surClic) {
        super._init({style_class: 'ad-bulle', can_focus: true});
        this._icone = icone;
        const contenu = new St.BoxLayout({
            orientation: VERTICAL, style_class: 'ad-bulle-contenu',
            y_expand: true, y_align: Clutter.ActorAlign.START,
        });
        const cadre = new St.Widget({
            layout_manager: new Clutter.BinLayout(), style_class: 'ad-cadre', x_align: CENTRE,
        });
        this._dessin = new St.Icon({style_class: 'ad-rond', x_align: CENTRE, y_align: CENTRE});
        this._anneau = new St.DrawingArea({x_expand: true, y_expand: true});
        this._anneau.connect('repaint', () => this._peindre());
        cadre.add_child(this._dessin);
        cadre.add_child(this._anneau);
        this._nom = paragraphe('ad-bulle-nom');
        this._nom.clutter_text.line_alignment = Pango.Alignment.CENTER;
        this._etat = texte('ad-detail', {x_align: CENTRE});
        for (const element of [cadre, this._nom, this._etat])
            contenu.add_child(element);
        this.child = contenu;
        this._part = 0;
        this._couleur = BLEU;
        this.connect('clicked', () => surClic(this._appareil));
    }

    // Sans largeur donnée, un nom sur deux lignes serait compté pour une seule.
    vfunc_get_preferred_height(largeur) {
        return super.vfunc_get_preferred_height(largeur < 0 ? this.get_preferred_width(-1)[1] : largeur);
    }

    montrer(appareil, envoi) {
        this._appareil = appareil;
        this._nom.text = appareil.nom.length > NOM_MAX ? `${appareil.nom.slice(0, NOM_MAX - 1)}…` : appareil.nom;
        const {etat, part, message, chiffres} = envoi ?? {};
        this._etat.text = {
            attente: chiffres ? `Code ${chiffres}` : 'En attente…', envoi: `Envoi ${Math.floor(part * 100)} %`,
            code: 'Code demandé', fini: 'Envoyé', echec: message,
        }[etat] ?? (appareil.chiffre ? appareil.modele : 'Non chiffré');
        this._etat.visible = !!this._etat.text;
        this.accessible_name = [appareil.nom, this._etat.text].filter(m => m).join(', ');
        this._dessin.gicon = this._icone(
            etat === 'fini' ? 'coche' : etat === 'echec' ? 'supprimer' : appareil.mobile ? 'telephone' : 'ordinateur');
        this._part = etat === 'envoi' ? part : etat === 'fini' ? 1 : 0;
        this._couleur = etat === 'fini' ? VERT : BLEU;
        this._anneau.queue_repaint();
    }

    _peindre() {
        const cr = this._anneau.get_context();
        const [largeur, hauteur] = this._anneau.get_surface_size();
        if (this._part > 0) {
            const trait = largeur / 22;
            cr.setSourceRGB(...this._couleur);
            cr.setLineWidth(trait);
            cr.arc(largeur / 2, hauteur / 2, (Math.min(largeur, hauteur) - trait) / 2,
                -Math.PI / 2, -Math.PI / 2 + this._part * 2 * Math.PI);
            cr.stroke();
        }
        cr.$dispose();
    }
});

export const Panneau = GObject.registerClass(
class Panneau extends St.BoxLayout {
    // choisir(appareil ou null) : ouvre la fenêtre de choix
    _init(icone, suivi, choisir) {
        super._init({orientation: VERTICAL, style_class: 'ad-panneau'});
        this._icone = icone;
        this._suivi = suivi;
        this._choisir = choisir;
        this._bulles = new Map();
        this._copies = [];
        this.connect('destroy', () => (this._suivi = null));

        const entete = new St.BoxLayout({style_class: 'ad-tete', x_expand: true});
        entete.add_child(new St.Icon({gicon: icone('airdrop'), style_class: 'ad-logo', y_align: CENTRE}));
        const textes = new St.BoxLayout({orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        textes.add_child(texte('ad-nom', {text: 'AirDrop'}));
        this._visible = texte('ad-detail');
        textes.add_child(this._visible);
        entete.add_child(textes);
        this.add_child(entete);

        this._creerReception();
        this._creerFichiers();
        this._creerCode();

        this._radar = new St.BoxLayout({orientation: VERTICAL, style_class: 'ad-radar', x_expand: true});
        this._ondes = new St.Icon({gicon: icone('airdrop'), style_class: 'ad-ondes', x_align: CENTRE});
        this._aide = paragraphe('ad-aide');
        this._aide.clutter_text.line_alignment = Pango.Alignment.CENTER;
        this._chercher = boutonTexte('Chercher adresse par adresse', () => suivi.balayer());
        this._chercher.x_align = CENTRE;
        for (const element of [this._ondes, this._aide, this._chercher])
            this._radar.add_child(element);
        this.add_child(this._radar);

        this._grille = new St.Widget({
            layout_manager: new Clutter.GridLayout({column_homogeneous: true}),
            style_class: 'ad-grille', x_expand: true,
        });
        // Chaque appareil prend deux demi-colonnes, pour centrer une rangée incomplète. Cette ligne vide les fixe toutes.
        this._grille.layout_manager.attach(new St.Widget(), 0, 0, 2 * COLONNES, 1);
        // Boîte sans marge autour du contenu : une marge le couperait avant le bord.
        const cadre = new St.BoxLayout({orientation: VERTICAL});
        cadre.add_child(this._grille);
        this._defilement = new St.ScrollView({
            style_class: 'ad-defilement', child: cadre, overlay_scrollbars: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
        this.add_child(this._defilement);
        this._note = paragraphe('ad-note');
        this.add_child(this._note);
        this._creerInterrupteur();
    }

    // Ce qu'un appareil envoie à ce PC.
    _creerReception() {
        this._recue = new St.BoxLayout({orientation: VERTICAL, style_class: 'ad-carte ad-recue', x_expand: true});
        this._recueTitre = paragraphe('ad-nom');
        this._recueDetail = texte('ad-detail');
        this._piste = new St.Widget({style_class: 'ad-piste', x_expand: true});
        this._jauge = new St.Widget({style_class: 'ad-jauge'});
        this._piste.add_child(this._jauge);
        this._piste.connect('notify::width', () => this._remplirJauge());
        const ligne = new St.BoxLayout({style_class: 'ad-choix', x_expand: true});
        ligne.layout_manager.homogeneous = true;
        this._refuser = boutonTexte('Refuser', () => this._suivi.decider(false));
        this._accepter = boutonTexte('Accepter', () => this._suivi.decider(true));
        this._accepter.add_style_class_name('ad-bouton-bleu');
        this._arreter = boutonTexte('Annuler', () => this._suivi.annulerReception());
        for (const b of [this._refuser, this._accepter, this._arreter]) {
            b.x_expand = true;
            ligne.add_child(b);
        }
        for (const element of [this._recueTitre, this._recueDetail, this._piste, ligne])
            this._recue.add_child(element);
        this.add_child(this._recue);
    }

    _remplirJauge() {
        this._jauge.width = Math.round(this._piste.width * (this._suivi?.reception?.part ?? 0));
    }

    _montrerReception(reception) {
        this._recue.visible = !!reception;
        if (!reception)
            return;
        const {etat, nom, noms, nombre, total, part, chiffres} = reception;
        const demande = etat === 'demande';
        const quoi = nombre > 1 ? `${nombre} fichiers` : 'un fichier';
        this._recueTitre.text = demande ? `${nom} veut t’envoyer ${quoi}` : `Réception de ${nom} : ${Math.floor(part * 100)} %`;
        this._recueDetail.text = `${demande && chiffres ? `Code ${chiffres} · ` : ''}${taille(total)} · ${noms.join(', ')}`;
        this._refuser.visible = this._accepter.visible = demande;
        this._arreter.visible = this._piste.visible = !demande;
        this._remplirJauge();
    }

    _creerInterrupteur() {
        this._interrupteur = new Switch(false);
        this._interrupteur.reactive = false; // le clic est pris par toute la ligne
        this._interrupteur.y_align = CENTRE;
        const contenu = new St.BoxLayout({x_expand: true, style_class: 'ad-recevoir-contenu'});
        const textes = new St.BoxLayout({orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        textes.add_child(texte('ad-nom', {text: 'Recevoir'}));
        this._recevoirDetail = texte('ad-detail');
        textes.add_child(this._recevoirDetail);
        contenu.add_child(textes);
        contenu.add_child(this._interrupteur);
        this._recevoir = new St.Button({
            style_class: 'ad-recevoir', child: contenu, can_focus: true, x_expand: true, accessible_name: 'Recevoir',
        });
        this._recevoir.connect('clicked', () => (this._suivi.recevoir = !this._suivi.recevoir));
        this.add_child(this._recevoir);
    }

    _creerFichiers() {
        this._carte = new St.BoxLayout({style_class: 'ad-carte', x_expand: true});
        this._carte.add_child(new St.Icon({
            gicon: this._icone('fichier'), style_class: 'ad-icone-fichier', y_align: CENTRE,
        }));
        const textes = new St.BoxLayout({orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        this._titre = texte('ad-nom');
        this._detail = texte('ad-detail');
        textes.add_child(this._titre);
        textes.add_child(this._detail);
        this._carte.add_child(textes);
        this._retirer = new St.Button({
            style_class: 'ad-bouton ad-bouton-rond', can_focus: true, y_align: CENTRE,
            accessible_name: 'Ne pas envoyer ces fichiers',
            child: new St.Icon({gicon: this._icone('supprimer'), style_class: 'ad-icone'}),
        });
        this._retirer.connect('clicked', () => this._suivi.choisir([]));
        this._annuler = boutonTexte('Annuler', () => this._suivi.annuler());
        this._carte.add_child(this._retirer);
        this._carte.add_child(this._annuler);
        this.add_child(this._carte);

        this._sources = new St.BoxLayout({style_class: 'ad-sources', x_expand: true});
        this._sources.layout_manager.homogeneous = true;
        this._parcourir = boutonTexte('Choisir…', () => this._choisir(null));
        this._coller = boutonTexte('', () => this._suivi.choisir(this._copies));
        for (const b of [this._parcourir, this._coller]) {
            b.x_expand = true;
            this._sources.add_child(b);
        }
        this.add_child(this._sources);
        this._dossiers = paragraphe('ad-note');
        this.add_child(this._dossiers);
    }

    _creerCode() {
        this._code = new St.BoxLayout({orientation: VERTICAL, style_class: 'ad-code', x_expand: true});
        this._codeTexte = paragraphe('ad-detail');
        const ligne = new St.BoxLayout({style_class: 'ad-sources', x_expand: true});
        this._champ = new St.Entry({style_class: 'ad-champ', hint_text: 'Code', can_focus: true, x_expand: true});
        const valider = () => {
            const code = this._champ.text.trim();
            if (code)
                this._suivi.donnerCode(code);
        };
        this._champ.clutter_text.connect('activate', valider);
        ligne.add_child(this._champ);
        ligne.add_child(boutonTexte('Envoyer', valider));
        this._code.add_child(this._codeTexte);
        this._code.add_child(ligne);
        this.add_child(this._code);
    }

    async ouvrir() {
        this._attendu = null;
        this._copies = [];
        this._nombreDossiers = 0;
        this._defilement.vadjustment.value = 0;
        this._ondes.opacity = 255;
        this._ondes.ease({
            opacity: 90, duration: 900, mode: Clutter.AnimationMode.EASE_IN_OUT_SINE, repeatCount: -1, autoReverse: true,
        });
        const {fichiers, dossiers} = await decrire(await fichiersCopies());
        if (!this._suivi)
            return;
        this._copies = fichiers;
        this._nombreDossiers = dossiers;
        this.montrer();
    }

    fermer() {
        this._ondes.remove_all_transitions();
    }

    // L'appareil a été choisi avant les fichiers : la recherche vient de repartir, il va réapparaître.
    envoyerDesQuePossible(appareil) {
        this._attendu = appareil.id;
        this.montrer();
    }

    _surBulle(appareil) {
        if (this._suivi.occupe)
            return;
        if (this._suivi.fichiers.length)
            this._suivi.envoyer(appareil);
        else
            this._choisir(appareil);
    }

    montrer() {
        const {fichiers, envoi, occupe, appareils, panne, nom, balayage, balaye, aide} = this._suivi;
        const attendu = this._attendu && appareils.find(a => a.id === this._attendu);
        if (attendu) {
            this._attendu = null;
            this._suivi.envoyer(attendu);
            return;
        }

        this._montrerReception(this._suivi.reception);
        const {recevoir} = this._suivi;
        this._interrupteur.state = recevoir;
        this._recevoirDetail.text = recevoir ? 'Visible dans Quick Share et LocalSend' : 'Ce PC n’accepte aucun fichier';
        this._visible.text = nom ? `Ce PC s’appelle « ${nom} »` : 'Recherche…';
        this._carte.visible = fichiers.length > 0;
        this._sources.visible = !fichiers.length;
        if (fichiers.length) {
            const total = taille(fichiers.reduce((somme, f) => somme + f.taille, 0));
            this._titre.text = fichiers.length > 1 ? `${fichiers.length} fichiers` : fichiers[0].nom;
            this._detail.text = fichiers.length > 1 ? `${total} · ${fichiers.map(f => f.nom).join(', ')}` : total;
        }
        this._retirer.visible = !occupe;
        this._annuler.visible = occupe;
        this._coller.visible = this._copies.length > 0;
        this._coller.label = this._copies.length > 1 ? `${this._copies.length} fichiers copiés` : 'Fichier copié';
        this._dossiers.visible = !fichiers.length && this._nombreDossiers > 0;
        this._dossiers.text = 'Un dossier copié ne peut pas partir tel quel : compresse-le d’abord dans Fichiers.';

        const demande = envoi?.etat === 'code';
        if (demande && !this._code.visible) {
            this._champ.text = '';
            this._champ.grab_key_focus();
        }
        this._code.visible = demande;
        if (demande)
            this._codeTexte.text = envoi.faux ? 'Ce code est faux.' : `${envoi.appareil.nom} demande son code LocalSend.`;

        this._montrerAppareils(appareils, envoi);
        this._radar.visible = !appareils.length && !demande;
        this._ondes.visible = !panne;
        this._aide.text = panne ?? (balayage ? 'Recherche adresse par adresse…'
            : balaye ? 'Aucun appareil trouvé. Vérifie que le téléphone est sur le même Wi-Fi, visible dans Quick Share ou avec LocalSend ouvert.'
                : 'Sur le même Wi-Fi que ce PC, rends ton téléphone visible par tous dans Quick Share, ou ouvre LocalSend.');
        this._note.text = aide;
        this._note.visible = !panne && !!aide;
        this._chercher.visible = !panne && !balayage && !!nom;
    }

    _montrerAppareils(appareils, envoi) {
        // L'appareil de l'envoi reste affiché, même s'il vient de disparaître du réseau.
        const liste = envoi && !appareils.some(a => a.id === envoi.id) ? [...appareils, envoi.appareil] : appareils;
        const ids = liste.map(a => a.id).join();
        if (ids !== this._ids) {
            this._ids = ids;
            for (const [id, bulle] of this._bulles) {
                if (!liste.some(a => a.id === id)) {
                    bulle.destroy();
                    this._bulles.delete(id);
                }
            }
            liste.forEach(({id}, i) => {
                let bulle = this._bulles.get(id);
                if (bulle) {
                    this._grille.remove_child(bulle);
                } else {
                    bulle = new Bulle(this._icone, a => this._surBulle(a));
                    this._bulles.set(id, bulle);
                }
                const rang = Math.floor(i / COLONNES);
                const vides = COLONNES - Math.min(COLONNES, liste.length - rang * COLONNES);
                this._grille.layout_manager.attach(bulle, vides + 2 * (i % COLONNES), rang + 1, 2, 1);
            });
        }
        for (const appareil of liste)
            this._bulles.get(appareil.id).montrer(appareil, envoi?.id === appareil.id ? envoi : null);
        this._defilement.visible = liste.length > 0;
    }
});
