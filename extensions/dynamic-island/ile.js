// La pastille. Elle se pose par-dessus l'heure du panneau et la reprend en son centre, avec
// ce qui se passe de chaque côté. Au repos elle disparaît et rend l'heure à GNOME.
import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {BarLevel} from 'resource:///org/gnome/shell/ui/barLevel.js';
import {GrabHelper} from 'resource:///org/gnome/shell/ui/grabHelper.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {Carte} from './carte.js';
import {Anneau, Ondes} from './dessins.js';
import {chrono, nomDuree, restant} from './minuteurs.js';

const MORPHOSE_MS = 320;
const FONDU_MS = 180;
const NIVEAU_MS = 1600;
const EVENEMENT_MS = 3500;
const ANNONCE_MS = 5000;
const PAUSE_VISIBLE_MS = 5 * 60_000;
const SURVOL_MS = 180;
const DEPART_MS = 350;
// Vide gardé entre la pastille et les icônes voisines, et largeur sous laquelle un titre est illisible.
const ECART = 10;
const TEXTE_MIN = 80;
// La pastille ne regrandit que si la place augmente d'autant : un chiffre qui change à côté ne la fait pas bouger.
const PALIER = 24;
// GNOME 51 a renommé les boutons de la souris.
const CLICS = St.ButtonMask.PRIMARY
    ? St.ButtonMask.PRIMARY | St.ButtonMask.SECONDARY
    : St.ButtonMask.ONE | St.ButtonMask.THREE;

export class Ile {
    constructor({reglages, musique, pochette, minuteurs, charge}) {
        this._reglages = reglages;
        this._musique = musique;
        this._pochette = pochette;
        this._minuteurs = minuteurs;
        this._charge = charge;
        this._horloge = Main.panel.statusArea.dateMenu;
        this._minuteries = {};
        this._ouverte = false;
        this._cle = '';
        this._morceau = '';

        this._construire();
        this._carte = new Carte({
            reglages, musique, pochette, minuteurs, charge,
            horloge: this._horloge,
            fermer: () => this.fermer(),
            redimensionner: () => {
                if (this._ouverte)
                    this._poser(true);
            },
        });
        this._forme.add_child(this._carte.acteur);
        this._prise = new GrabHelper(this._calque, {actionMode: Shell.ActionMode.POPUP});

        // Rattachés au calque : s'il est détruit à la fermeture de session, tout s'arrête.
        musique.connectObject('change', () => this._suivreMusique(), this._calque);
        pochette.connectObject('change', () => this._afficher(), this._calque);
        minuteurs.connectObject(
            'change', () => this._suivreMinuteurs(),
            'seconde', () => this._afficher(), this._calque);
        charge.connectObject('evenement', (_c, evenement) => this._montrerCharge(evenement), this._calque);
        reglages.connectObject('changed::titre-permanent', () => this._afficher(), this._calque);
        this._horloge.connectObject('notify::hover', () => this._suivreSurvol(), this._calque);
        this._horloge._clockDisplay.connectObject('notify::text', () => this._afficher(), this._calque);
        this._horloge._indicator.connectObject('notify::visible', () => this._afficher(), this._calque);
        this._horloge.container.connectObject(
            'parent-set', () => this._plusTard('place', 50, () => this._afficher()),
            'notify::visible', () => this._afficher(), this._calque);
        Main.layoutManager.connectObject('monitors-changed', () => this._placer(), this._calque);
        Main.layoutManager.panelBox.connectObject('notify::height', () => this._placer(), this._calque);
        // Des icônes arrivent, partent ou s'élargissent : la place libre change.
        for (const boite of [Main.panel._leftBox, Main.panel._rightBox]) {
            boite.connectObject('notify::allocation',
                () => this._plusTard('voisins', 50, () => this._afficher()), this._calque);
        }
        Main.sessionMode.connectObject('updated', () => this._suivreSession(), this._calque);
        St.ThemeContext.get_for_stage(global.stage).connectObject(
            'changed', () => this._plusTard('place', 50, () => this._placer()), this._calque);

        this._placer();
        this._suivreMusique();
        this._suivreMinuteurs();
    }

    destroy() {
        this.fermer();
        Object.keys(this._minuteries).forEach(nom => this._oublier(nom));
        this._avis?.destroy();
        this._horloge.opacity = 255;
        this._carte.destroy();
        this._calque.destroy();
    }

    // Faux en plein écran, sur l'écran verrouillé ou quand la carte est ouverte.
    get disponible() {
        return !this._ouverte && !Main.sessionMode.isLocked && this._calque.visible && !!Main.layoutManager.primaryMonitor;
    }

    basculer() {
        if (this._ouverte)
            this.fermer();
        else
            this.ouvrir();
    }

    ouvrir() {
        if (!this.disponible)
            return;
        // Le menu de l'heure ou un autre menu peut encore tenir le clavier.
        Main.panel.menuManager.activeMenu?.close();
        this._minuteurs.arreterSonnerie();
        this._apparaitre();
        this._ouverte = true;
        this._etendre(true);
        this._forme.style_class = 'ile';
        this._compact.hide();
        this._ondes.actives = false;
        this._carte.ouvrir();
        this._poser(true);
        this._prise.grab({
            actor: this._forme,
            focus: this._carte.saisie,
            onUngrab: () => this._refermer(),
        });
    }

    fermer() {
        if (this._ouverte)
            this._prise.ungrab({actor: this._forme});
    }

    montrerNiveau(icone, niveau, maximum) {
        this._niveau = {icone, niveau, maximum};
        this._evenement = null;
        this._plusTard('passager', NIVEAU_MS, () => {
            this._niveau = null;
            this._afficher();
        });
        this._afficher();
    }

    _montrerCharge(evenement) {
        if (!this._reglages.get_boolean('charge') || !this.disponible)
            return;
        this._evenement = evenement;
        this._niveau = null;
        this._plusTard('passager', EVENEMENT_MS, () => {
            this._evenement = null;
            this._afficher();
        });
        this._afficher();
    }

    _construire() {
        this._calque = new St.Widget({name: 'ileCalque'});
        Main.layoutManager.addTopChrome(this._calque, {trackFullscreen: true});

        this._forme = new St.Widget({
            style_class: 'ile',
            layout_manager: new Clutter.BinLayout(),
            reactive: true,
            track_hover: true,
            clip_to_allocation: true,
            visible: false,
        });
        this._forme.connect('notify::hover', () => this._suivreSurvol());
        this._calque.add_child(this._forme);

        this._compact = new St.BoxLayout({
            style_class: 'ile-compact',
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._forme.add_child(this._compact);

        // À gauche : pochette ou icône, puis un texte.
        this._icone = new St.Icon({style_class: 'ile-icone', y_align: Clutter.ActorAlign.CENTER});
        this._texteGauche = etiquette('ile-texte');
        const gauche = new St.BoxLayout({style_class: 'ile-cote'});
        gauche.add_child(this._icone);
        gauche.add_child(this._texteGauche);
        this._gauche = this._bouton(gauche, Clutter.ActorAlign.START, 'Ouvrir la pastille', () => this._cliquer());

        // Au centre : l'heure, ou la barre du volume.
        this._heure = etiquette('ile-heure');
        this._barre = new BarLevel({
            style_class: 'ile-niveau',
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });
        const centre = new St.BoxLayout({x_align: Clutter.ActorAlign.CENTER});
        centre.add_child(this._heure);
        centre.add_child(this._barre);
        this._centre = this._bouton(centre, Clutter.ActorAlign.CENTER, 'Notifications et calendrier',
            bouton => this._cliquerCentre(bouton));

        // À droite : un texte, puis les ondes, l'anneau du minuteur ou une icône.
        this._texteDroite = etiquette('ile-texte');
        this._ondes = new Ondes();
        this._anneau = new Anneau();
        this._minuteur = new St.Icon({
            style_class: 'ile-icone ile-discret',
            gicon: icone('minuteur'),
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._point = new St.Widget({style_class: 'ile-point', y_align: Clutter.ActorAlign.CENTER});
        const droite = new St.BoxLayout({style_class: 'ile-cote'});
        for (const acteur of [this._point, this._texteDroite, this._ondes, this._anneau, this._minuteur])
            droite.add_child(acteur);
        this._droite = this._bouton(droite, Clutter.ActorAlign.END, 'Ouvrir la pastille', () => this._cliquer());

        for (const bouton of [this._gauche, this._centre, this._droite])
            this._compact.add_child(bouton);
    }

    _bouton(contenu, alignement, nom, action) {
        contenu.x_align = alignement;
        contenu.x_expand = true;
        const bouton = new St.Button({
            child: contenu,
            accessible_name: nom,
            button_mask: CLICS,
            y_expand: true,
        });
        bouton.connect('clicked', (_b, touche) => action(touche));
        return bouton;
    }

    _cliquer() {
        if (this._minuteurs.sonnerie)
            this._minuteurs.arreterSonnerie();
        else
            this.ouvrir();
    }

    _cliquerCentre(touche) {
        if (this._minuteurs.sonnerie || this._niveau || !this._avecHeure || touche === Clutter.BUTTON_SECONDARY)
            this._cliquer();
        else
            this._horloge.menu.toggle();
    }

    // L'heure n'est reprise que si elle est au milieu du panneau : une autre extension peut la déplacer.
    get _avecHeure() {
        const boite = this._horloge.container;
        return boite.visible && boite.get_parent() === Main.panel._centerBox;
    }

    _suivreSurvol() {
        const dessus = this._forme.hover || this._horloge.hover;
        if (dessus === this._dessus)
            return;
        this._dessus = dessus;
        this._plusTard('survol', dessus ? SURVOL_MS : DEPART_MS, () => {
            this._survol = dessus;
            this._afficher();
        });
    }

    _suivreMusique() {
        const {lecteur} = this._musique;
        const morceau = lecteur ? `${lecteur.titre}\n${lecteur.artiste}` : '';
        if (morceau !== this._morceau) {
            this._morceau = morceau;
            this._annonce = morceau !== '';
            this._plusTard('annonce', ANNONCE_MS, () => {
                this._annonce = false;
                this._afficher();
            });
        }

        // En pause depuis longtemps : la pastille se retire, la carte garde le morceau.
        if (lecteur?.enLecture) {
            this._oublier('pause');
            this._pauseLongue = false;
        } else if (lecteur && !this._pauseLongue && !this._minuteries.pause) {
            this._plusTard('pause', PAUSE_VISIBLE_MS, () => {
                this._pauseLongue = true;
                this._afficher();
            });
        }
        this._afficher();
    }

    _suivreMinuteurs() {
        const sonne = !!this._minuteurs.sonnerie;
        // En plein écran la pastille est cachée : une notification prend le relais.
        if (sonne && !this._avis && Main.layoutManager.primaryMonitor?.inFullscreen)
            this._prevenir();
        else if (!sonne)
            this._avis?.destroy();
        this._afficher();
    }

    _prevenir() {
        const source = new MessageTray.Source({title: 'Minuteur', iconName: 'alarm-symbolic'});
        Main.messageTray.add(source);
        this._avis = new MessageTray.Notification({
            source,
            title: 'Minuteur terminé',
            body: nomDuree(this._minuteurs.sonnerie.duree),
            urgency: MessageTray.Urgency.CRITICAL,
        });
        this._avis.connect('destroy', () => {
            this._avis = null;
            if (this._minuteurs.sonnerie)
                this._minuteurs.arreterSonnerie();
        });
        source.addNotification(this._avis);
    }

    _suivreSession() {
        if (Main.sessionMode.isLocked)
            this.fermer();
        this._afficher();
    }

    // Décide quoi montrer dans la pastille. Null : rien, l'heure de GNOME suffit.
    _contenu() {
        const {sonnerie, prochain} = this._minuteurs;
        const {lecteur} = this._musique;
        if (sonnerie) {
            return {
                cle: 'sonnerie', classe: 'ile-sonnerie', gicon: icone('minuteur'),
                gauche: 'Terminé', droite: nomDuree(sonnerie.duree),
            };
        }
        if (this._niveau) {
            const {niveau, maximum} = this._niveau;
            return {cle: 'niveau', gicon: this._niveau.icone, niveau, maximum, droite: `${Math.round(niveau * 100)} %`};
        }
        if (this._evenement) {
            return {
                cle: 'charge', classe: this._evenement.classe, iconName: this._evenement.icone,
                gauche: this._evenement.texte, droite: `${this._charge.pourcent} %`,
            };
        }

        const musique = lecteur && (lecteur.enLecture || !this._pauseLongue);
        const contenu = {cle: ''};
        if (musique) {
            const textes = this._annonce || this._survol || this._reglages.get_boolean('titre-permanent');
            contenu.cle = `musique${lecteur.enLecture ? '' : ' pause'}`;
            contenu.pochette = true;
            contenu.estompe = !lecteur.enLecture;
            contenu.gauche = textes ? lecteur.titre : '';
            contenu.droite = textes ? lecteur.artiste : '';
            contenu.ondes = true;
        }
        if (prochain) {
            contenu.cle += ' minuteur';
            contenu.minuteur = prochain;
            contenu.droite = chrono(restant(prochain));
            contenu.ondes = false;
            if (!musique)
                contenu.gicon = icone('minuteur');
        }
        if (!contenu.cle) {
            // Sans l'heure au milieu, rien ne permettrait de survoler : la pastille reste visible.
            if (!this._survol && this._avecHeure)
                return null;
            contenu.cle = 'repos';
            contenu.repos = true;
        }
        return contenu;
    }

    _afficher() {
        if (this._ouverte)
            return;
        const contenu = Main.sessionMode.isLocked ? null : this._contenu();
        if (!contenu) {
            this._ranger();
            return;
        }

        const {lecteur} = this._musique;
        const image = contenu.pochette ? this._pochette.images : null;
        this._forme.style_class = `ile ${contenu.classe ?? ''}`;

        this._icone.visible = !contenu.repos;
        this._icone.style = image ? `background-image: url("${image.petite}");` : null;
        if (contenu.gicon)
            this._icone.gicon = contenu.gicon;
        else
            this._icone.icon_name = contenu.iconName ?? (image ? null : 'audio-x-generic-symbolic');
        ecrire(this._texteGauche, contenu.gauche);

        const niveau = contenu.niveau !== undefined;
        this._heure.visible = this._avecHeure && !niveau;
        this._heure.text = this._horloge._clockDisplay.text;
        this._barre.visible = niveau;
        if (niveau) {
            this._barre.maximum_value = contenu.maximum;
            this._barre.value = contenu.niveau;
        }

        ecrire(this._texteDroite, contenu.droite);
        this._texteDroite.set_style_class_name(contenu.minuteur ? 'ile-texte ile-orange' : 'ile-texte');
        this._ondes.visible = !!contenu.ondes;
        this._ondes.couleur = image?.couleur ?? null;
        this._ondes.actives = !!contenu.ondes && lecteur.enLecture;
        this._anneau.visible = !!contenu.minuteur;
        if (contenu.minuteur)
            this._anneau.part = restant(contenu.minuteur) / contenu.minuteur.duree;
        this._minuteur.visible = !!contenu.repos;
        this._point.visible = this._avecHeure && this._horloge._indicator.visible;

        const opacite = contenu.estompe ? 150 : 255;
        this._gauche.remove_transition('opacity');
        this._droite.remove_transition('opacity');
        this._gauche.opacity = opacite;
        this._droite.opacity = contenu.minuteur ? 255 : opacite;

        const change = contenu.cle !== this._cle;
        this._cle = contenu.cle;
        this._montrer(change);
    }

    _montrer(change) {
        this._apparaitre();
        this._equilibrer();
        if (change) {
            this._compact.remove_transition('opacity');
            this._compact.opacity = 90;
            this._compact.ease({opacity: 255, duration: FONDU_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        }
        this._poser(true);
    }

    // Prend la place de l'heure de GNOME, en partant exactement de sa taille.
    _apparaitre() {
        this._oublier('repos');
        this._horloge.opacity = this._avecHeure ? 0 : 255;
        if (this._forme.visible)
            return;
        this._forme.show();
        this._etirer(this._largeurRepos(), this._hauteur, false);
    }

    // Se referme sur l'heure, puis la rend à GNOME.
    _ranger() {
        if (!this._forme.visible || this._minuteries.repos)
            return;
        this._cle = '';
        this._ondes.actives = false;
        this._barre.hide();
        this._heure.visible = this._avecHeure;
        this._equilibrer();
        // L'heure, elle, reste affichée pendant tout le repli.
        for (const cote of [this._gauche, this._droite])
            cote.ease({opacity: 0, duration: FONDU_MS, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._etirer(this._largeurRepos(), this._hauteur);
        this._plusTard('repos', St.Settings.get().enable_animations ? MORPHOSE_MS : 1, () => {
            this._forme.hide();
            this._horloge.opacity = 255;
        });
    }

    // Donne la même largeur aux deux côtés, pour que l'heure reste au milieu de l'écran.
    // Si la place manque, le titre et l'artiste se raccourcissent, puis disparaissent.
    _equilibrer() {
        this._barre.set_width(-1);
        const limite = this._placeParCote();
        let cote = this._mesurerCotes();
        if (cote > limite) {
            const facultatifs = [this._texteGauche];
            if (this._ondes.visible)
                facultatifs.push(this._texteDroite);
            const visibles = facultatifs.filter(texte => texte.visible);
            visibles.forEach(texte => texte.hide());
            const minimum = this._mesurerCotes();
            if (visibles.length && limite - minimum >= TEXTE_MIN * this._echelle) {
                visibles.forEach(texte => texte.show());
                cote = limite;
            } else {
                cote = minimum;
            }
            if (cote > limite && this._barre.visible)
                this._barre.width = Math.max(50 * this._echelle, this._barre.width - 2 * (cote - limite));
        }
        this._gauche.width = cote;
        this._droite.width = cote;
    }

    _mesurerCotes() {
        this._gauche.set_width(-1);
        this._droite.set_width(-1);
        return Math.max(
            this._gauche.get_preferred_width(-1)[1],
            this._droite.get_preferred_width(-1)[1]);
    }

    // Largeur que chaque côté peut prendre sans toucher les icônes du panneau.
    _placeParCote() {
        const {x, width} = Main.layoutManager.primaryMonitor;
        const {_leftBox: gauche, _rightBox: droite} = Main.panel;
        const milieu = x + width / 2;
        const libre = Math.min(
            milieu - gauche.get_transformed_position()[0] - gauche.width,
            droite.get_transformed_position()[0] - milieu) - ECART * this._echelle;

        if (!(libre >= this._libre && libre < this._libre + PALIER * this._echelle))
            this._libre = libre;

        this._gauche.width = 0;
        this._droite.width = 0;
        return Math.floor(this._libre - this._compact.get_preferred_width(-1)[1] / 2);
    }

    _placer() {
        const ecran = Main.layoutManager.primaryMonitor;
        if (!ecran)
            return;
        this._echelle = St.ThemeContext.get_for_stage(global.stage).scale_factor;
        const panneau = Main.layoutManager.panelBox.height;
        this._marge = 2 * this._echelle;
        this._hauteur = Math.max(20 * this._echelle, panneau - 2 * this._marge);
        this._calque.set_position(ecran.x, ecran.y);
        this._forme.y = Math.max(0, Math.round((panneau - this._hauteur) / 2));
        this._etendre(this._ouverte);
        this._afficher();
        if (this._ouverte)
            this._poser(false);
    }

    // Ouverte, elle couvre l'écran pour qu'un clic à côté la referme.
    _etendre(plein) {
        const ecran = Main.layoutManager.primaryMonitor;
        this._calque.set_size(ecran.width, plein ? ecran.height : 1);
        this._calque.reactive = plein;
    }

    _largeurRepos() {
        const heure = this._avecHeure ? this._heure.get_preferred_width(-1)[1] : 0;
        return pair(Math.max(this._hauteur, heure + 16 * this._echelle));
    }

    _abscisse(largeur) {
        return Math.round((Main.layoutManager.primaryMonitor.width - largeur) / 2);
    }

    _poser(animer) {
        if (this._ouverte) {
            const [largeur, hauteur] = this._carte.taille();
            this._etirer(pair(largeur), hauteur, animer);
        } else {
            this._etirer(pair(this._compact.get_preferred_width(-1)[1]), this._hauteur, animer);
        }
    }

    _etirer(width, height, animer = true) {
        const cible = `${width} ${height}`;
        // Les secondes d'un minuteur ne relancent pas une animation déjà en route.
        if (animer && cible === this._cible && this._forme.get_transition('width'))
            return;
        this._cible = cible;
        const x = this._abscisse(width);
        if (animer && this._forme.width === width && this._forme.height === height && this._forme.x === x)
            return;
        this._forme.remove_all_transitions();
        if (animer)
            this._forme.ease({x, width, height, duration: MORPHOSE_MS, mode: Clutter.AnimationMode.EASE_OUT_QUINT});
        else
            this._forme.set({x, width, height});
    }

    _refermer() {
        this._ouverte = false;
        this._etendre(false);
        this._carte.fermer();
        this._cle = '';
        this._compact.show();
        this._survol = this._dessus = false;
        this._afficher();
        this._forme.sync_hover();
        this._suivreSurvol();
    }

    _plusTard(nom, delai, action) {
        this._oublier(nom);
        this._minuteries[nom] = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delai, () => {
            delete this._minuteries[nom];
            action();
            return GLib.SOURCE_REMOVE;
        });
    }

    _oublier(nom) {
        if (this._minuteries[nom])
            GLib.source_remove(this._minuteries[nom]);
        delete this._minuteries[nom];
    }
}

const ICONES = Gio.File.new_for_uri(import.meta.url).get_parent().get_child('icons');

function icone(nom) {
    return Gio.FileIcon.new(ICONES.get_child(`${nom}-symbolic.svg`));
}

function etiquette(style) {
    const texte = new St.Label({style_class: style, y_align: Clutter.ActorAlign.CENTER});
    texte.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return texte;
}

function ecrire(etiquetteCible, texte) {
    etiquetteCible.visible = !!texte;
    etiquetteCible.text = texte ?? '';
}

function pair(n) {
    return Math.ceil(n / 2) * 2;
}
