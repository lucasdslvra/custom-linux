// La pastille ouverte : l'heure et la batterie, la musique, puis les minuteurs.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {Anneau} from './dessins.js';
import {chrono, lireDuree, nomDuree, restant} from './minuteurs.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;

export class Carte {
    constructor({reglages, musique, pochette, minuteurs, charge, horloge, fermer, redimensionner}) {
        this._reglages = reglages;
        this._musique = musique;
        this._pochette = pochette;
        this._minuteurs = minuteurs;
        this._charge = charge;
        this._horloge = horloge;
        this._fermer = fermer;
        this._redimensionner = redimensionner;
        this._minuteries = {};
        this._lignes = new Map();

        this.acteur = new St.BoxLayout({
            style_class: 'ile-carte',
            orientation: VERTICAL,
            x_align: CENTRE,
            y_align: Clutter.ActorAlign.START,
            visible: false,
        });
        this.acteur.add_child(this._entete());
        this.acteur.add_child(this._partieMusique());
        this.acteur.add_child(this._partieMinuteurs());
        global.focus_manager.add_group(this.acteur);

        musique.connectObject(
            'change', () => this._afficherMusique(),
            'position', () => this._afficherPosition(), this.acteur);
        pochette.connectObject('change', () => this._afficherMusique(), this.acteur);
        minuteurs.connectObject(
            'change', () => this._afficherMinuteurs(),
            'seconde', () => this._afficherTempsRestant(), this.acteur);
        charge.connectObject('change', () => this._afficherEntete(), this.acteur);
        reglages.connectObject('changed::durees', () => this._afficherDurees(), this.acteur);
        horloge._clockDisplay.connectObject('notify::text', () => this._afficherEntete(), this.acteur);
        this._afficherDurees();
    }

    destroy() {
        this._arreter('position');
        this._arreter('saut');
        global.focus_manager.remove_group(this.acteur);
        this.acteur.destroy();
    }

    get saisie() {
        return this._saisie;
    }

    ouvrir() {
        this._visible = true;
        this._afficherEntete();
        this._afficherMusique();
        this._afficherMinuteurs();
        this._musique.lecteur?.actualiserPosition().catch(e => console.warn(`Dynamic Island : ${e.message}`));
        this.acteur.show();
        this.acteur.opacity = 0;
        this.acteur.ease({opacity: 255, delay: 90, duration: 200, mode: Clutter.AnimationMode.EASE_OUT_QUAD});
        this._arreter('position');
        this._minuteries.position = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
            this._afficherPosition();
            return GLib.SOURCE_CONTINUE;
        });
    }

    fermer() {
        this._visible = false;
        this._arreter('position');
        this.acteur.remove_all_transitions();
        this.acteur.hide();
        this._saisie.text = '';
        this._saisie.remove_style_pseudo_class('error');
    }

    // Largeur et hauteur voulues, en pixels réels.
    taille() {
        const largeur = this.acteur.get_preferred_width(-1)[1];
        return [largeur, this.acteur.get_preferred_height(largeur)[1]];
    }

    // ---------- Heure et batterie ----------

    _entete() {
        this._heure = new St.Label({style_class: 'ile-entete-heure', x_expand: true, y_align: CENTRE});
        this._batterieTexte = new St.Label({y_align: CENTRE});
        this._batterieIcone = new St.Icon({y_align: CENTRE});
        this._batterie = new St.BoxLayout({style_class: 'ile-batterie'});
        this._batterie.add_child(this._batterieTexte);
        this._batterie.add_child(this._batterieIcone);
        const ligne = new St.BoxLayout({style_class: 'ile-entete', x_expand: true});
        ligne.add_child(this._heure);
        ligne.add_child(this._batterie);
        return ligne;
    }

    _afficherEntete() {
        if (!this._visible)
            return;
        this._heure.text = this._horloge._clockDisplay.text;
        const {presente, pourcent, detail, branchee, icone} = this._charge;
        this._batterie.visible = presente;
        if (!presente)
            return;
        this._batterieTexte.text = [detail, `${pourcent} %`].filter(t => t).join(' · ');
        this._batterieIcone.icon_name = icone;
        this._batterieIcone.style_class = branchee ? 'ile-vert' : pourcent <= 20 ? 'ile-rouge' : '';
    }

    // ---------- Musique ----------

    _partieMusique() {
        this._image = new St.Icon({style_class: 'ile-pochette'});
        this._titre = etiquette('ile-titre');
        this._artiste = etiquette('ile-artiste');
        const textes = new St.BoxLayout({style_class: 'ile-textes', orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        textes.add_child(this._titre);
        textes.add_child(this._artiste);
        const morceau = new St.BoxLayout({style_class: 'ile-morceau', x_expand: true});
        morceau.add_child(this._image);
        morceau.add_child(textes);
        const ouvrir = new St.Button({child: morceau, x_expand: true, can_focus: true, accessible_name: 'Ouvrir le lecteur'});
        ouvrir.connect('clicked', () => {
            this._musique.lecteur?.ouvrir();
            this._fermer();
        });

        this._barre = new Slider(0);
        this._barre.add_style_class_name('ile-lecture');
        this._barre.accessible_name = 'Position dans le morceau';
        this._barre.x_expand = true;
        this._barre.y_align = CENTRE;
        this._barre.connect('drag-begin', () => (this._glisse = true));
        this._barre.connect('drag-end', () => {
            this._glisse = false;
            this._demanderSaut(0);
        });
        this._barre.connect('notify::value', () => {
            if (this._miseAJour)
                return;
            this._afficherTemps(this._barre.value * (this._musique.lecteur?.duree ?? 0));
            // Molette ou clavier : on attend la fin du geste.
            if (!this._glisse)
                this._demanderSaut(250);
        });
        this._ecoule = new St.Label({style_class: 'ile-temps', y_align: CENTRE});
        this._reste = new St.Label({style_class: 'ile-temps ile-temps-fin', y_align: CENTRE});
        this._progression = new St.BoxLayout({style_class: 'ile-progression', x_expand: true});
        for (const acteur of [this._ecoule, this._barre, this._reste])
            this._progression.add_child(acteur);

        this._precedent = bouton('media-skip-backward-symbolic', 'Précédent', () => this._musique.lecteur?.precedent());
        this._lecture = bouton('media-playback-start-symbolic', 'Lecture', () => this._musique.lecteur?.lecturePause());
        this._lecture.add_style_class_name('ile-lecture-pause');
        this._suivant = bouton('media-skip-forward-symbolic', 'Suivant', () => this._musique.lecteur?.suivant());
        const boutons = new St.BoxLayout({style_class: 'ile-boutons', x_align: CENTRE});
        for (const acteur of [this._precedent, this._lecture, this._suivant])
            boutons.add_child(acteur);

        this._zoneMusique = new St.BoxLayout({style_class: 'ile-musique', orientation: VERTICAL, x_expand: true});
        for (const acteur of [ouvrir, this._progression, boutons])
            this._zoneMusique.add_child(acteur);
        return this._zoneMusique;
    }

    _afficherMusique() {
        if (!this._visible)
            return;
        const {lecteur} = this._musique;
        this._zoneMusique.visible = !!lecteur;
        if (lecteur) {
            this._titre.text = lecteur.titre;
            this._artiste.text = lecteur.artiste;
            this._artiste.visible = lecteur.artiste !== '';
            const image = this._pochette.images?.grande;
            this._image.style = image ? `background-image: url("${image}");` : null;
            this._image.icon_name = image ? null : 'audio-x-generic-symbolic';
            this._progression.visible = lecteur.duree > 0;
            this._barre.reactive = lecteur.peutChercher;
            activer(this._precedent, lecteur.peutReculer);
            activer(this._suivant, lecteur.peutAvancer);
            this._lecture.child.icon_name = lecteur.enLecture
                ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
            this._lecture.accessible_name = lecteur.enLecture ? 'Pause' : 'Lecture';
            this._afficherPosition();
        }
        this._redimensionner();
    }

    _afficherPosition() {
        const {lecteur} = this._musique;
        if (!this._visible || !lecteur?.duree || this._glisse || this._minuteries.saut)
            return;
        this._miseAJour = true;
        this._barre.value = lecteur.position / lecteur.duree;
        this._miseAJour = false;
        this._afficherTemps(lecteur.position);
    }

    _afficherTemps(position) {
        const duree = this._musique.lecteur?.duree ?? 0;
        // chrono() arrondit vers le haut, pour un compte à rebours. Ici on veut la seconde entamée.
        this._ecoule.text = chrono(Math.floor(position / 1e6) * 1000);
        this._reste.text = `-${chrono(Math.max(0, duree - position) / 1000)}`;
    }

    _demanderSaut(delai) {
        this._arreter('saut');
        const {lecteur} = this._musique;
        this._minuteries.saut = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delai, () => {
            delete this._minuteries.saut;
            if (lecteur && lecteur === this._musique.lecteur)
                lecteur.allerA(this._barre.value * lecteur.duree);
            return GLib.SOURCE_REMOVE;
        });
    }

    // ---------- Minuteurs ----------

    _partieMinuteurs() {
        this._listeMinuteurs = new St.BoxLayout({style_class: 'ile-minuteurs', orientation: VERTICAL, x_expand: true});
        this._durees = new St.BoxLayout({style_class: 'ile-durees'});
        this._saisie = new St.Entry({
            style_class: 'ile-saisie',
            hint_text: 'Minutes',
            can_focus: true,
            x_expand: true,
            accessible_name: 'Durée du minuteur, en minutes',
        });
        this._saisie.clutter_text.connect('activate', () => this._lancerSaisie());
        this._saisie.clutter_text.connect('text-changed', () => this._saisie.remove_style_pseudo_class('error'));

        const choix = new St.BoxLayout({style_class: 'ile-choix', x_expand: true});
        choix.add_child(this._durees);
        choix.add_child(this._saisie);

        const zone = new St.BoxLayout({style_class: 'ile-zone-minuteurs', orientation: VERTICAL, x_expand: true});
        zone.add_child(this._listeMinuteurs);
        zone.add_child(new St.Label({style_class: 'ile-legende', text: 'Nouveau minuteur'}));
        zone.add_child(choix);
        return zone;
    }

    _afficherDurees() {
        this._durees.destroy_all_children();
        const durees = this._reglages.get_value('durees').deepUnpack().filter(m => m > 0).slice(0, 5);
        for (const minutes of durees) {
            const choix = new St.Button({
                style_class: 'ile-duree',
                label: `${minutes}`,
                can_focus: true,
                accessible_name: `Minuteur de ${nomDuree(minutes * 60_000)}`,
            });
            choix.connect('clicked', () => this._minuteurs.ajouter(minutes * 60));
            this._durees.add_child(choix);
        }
    }

    _lancerSaisie() {
        const secondes = lireDuree(this._saisie.text);
        if (secondes) {
            this._saisie.text = '';
            this._minuteurs.ajouter(secondes);
        } else if (this._saisie.text.trim()) {
            this._saisie.add_style_pseudo_class('error');
        }
    }

    _afficherMinuteurs() {
        if (!this._visible)
            return;
        const {liste} = this._minuteurs;
        for (const [minuteur, ligne] of this._lignes) {
            if (!liste.includes(minuteur)) {
                // Le bouton supprimé avait le clavier : on le rend à la saisie.
                const actif = global.stage.key_focus;
                if (actif && ligne.acteur.contains(actif))
                    this._saisie.grab_key_focus();
                ligne.acteur.destroy();
                this._lignes.delete(minuteur);
            }
        }
        for (const minuteur of liste) {
            if (!this._lignes.has(minuteur))
                this._lignes.set(minuteur, this._ligne(minuteur));
            const {temps, pause} = this._lignes.get(minuteur);
            pause.visible = !minuteur.sonne;
            pause.child.icon_name = minuteur.pause ? 'media-playback-start-symbolic' : 'media-playback-pause-symbolic';
            pause.accessible_name = minuteur.pause ? 'Reprendre' : 'Pause';
            temps.opacity = minuteur.pause ? 150 : 255;
        }
        this._listeMinuteurs.visible = liste.length > 0;
        this._afficherTempsRestant();
        this._redimensionner();
    }

    _ligne(minuteur) {
        const anneau = new Anneau();
        anneau.add_style_class_name('ile-anneau-grand');
        const temps = new St.Label({style_class: 'ile-chrono ile-orange', y_align: CENTRE});
        const nom = new St.Label({style_class: 'ile-artiste', text: nomDuree(minuteur.duree), x_expand: true, y_align: CENTRE});
        const pause = bouton('media-playback-pause-symbolic', 'Pause', () => this._minuteurs.basculer(minuteur));
        const fin = bouton('window-close-symbolic', 'Supprimer le minuteur', () => this._minuteurs.retirer(minuteur));
        const acteur = new St.BoxLayout({style_class: 'ile-ligne', x_expand: true});
        for (const element of [anneau, temps, nom, pause, fin])
            acteur.add_child(element);
        this._listeMinuteurs.add_child(acteur);
        return {acteur, anneau, temps, pause};
    }

    _afficherTempsRestant() {
        if (!this._visible)
            return;
        for (const [minuteur, {anneau, temps}] of this._lignes) {
            temps.text = minuteur.sonne ? 'Terminé' : chrono(restant(minuteur));
            anneau.part = restant(minuteur) / minuteur.duree;
        }
    }

    _arreter(nom) {
        if (this._minuteries[nom])
            GLib.source_remove(this._minuteries[nom]);
        delete this._minuteries[nom];
    }
}

function etiquette(style) {
    const texte = new St.Label({style_class: style});
    texte.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return texte;
}

function bouton(icone, nom, action) {
    const resultat = new St.Button({
        style_class: 'ile-bouton',
        child: new St.Icon({icon_name: icone}),
        can_focus: true,
        accessible_name: nom,
        y_align: CENTRE,
    });
    resultat.connect('clicked', action);
    return resultat;
}

function activer(cible, actif) {
    cible.reactive = actif;
    cible.can_focus = actif;
    cible.opacity = actif ? 255 : 90;
}
