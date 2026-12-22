// Le panneau en haut des notifications : pochette, boutons et barre de lecture.
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {BUS} from './lecteur.js';

export class Panneau {
    constructor(lecteur, pochette) {
        this._lecteur = lecteur;
        this._pochette = pochette;
        this._notifications = Main.panel.statusArea.dateMenu._messageList;

        this._construire();
        this._notifications._scrollView.get_parent().insert_child_at_index(this._carte, 0);
        this._remplacerCarteGnome();

        // Rattachés à la carte : si GNOME la détruit à la fermeture de session, tout s'arrête.
        lecteur.connectObject(
            'change', () => this._afficher(),
            'position', () => this._afficherPosition(), this._carte);
        pochette.connectObject('change', () => this._afficherPochette(), this._carte);
        this._carte.connect('notify::mapped', () => this._suivrePosition());
        this._carte.connect('notify::height', () => this._decalerMessageVide());

        this._afficherPochette();
        this._afficher();
    }

    destroy() {
        this._arreter('_minuterie');
        this._arreter('_attenteSaut');
        this._carte.destroy();
        this._carte = null;
        this._notifications._placeholder.translation_y = 0;
        this._rendreCarteGnome();
    }

    _construire() {
        this._carte = new St.Widget({
            style_class: 'spotify-carte',
            layout_manager: new Clutter.BinLayout(),
            x_expand: true,
        });
        const contenu = new St.BoxLayout({
            style_class: 'spotify-contenu',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        this._carte.add_child(contenu);

        // Pochette et textes : un clic ouvre Spotify.
        this._image = new St.Icon({style_class: 'spotify-pochette'});
        this._titre = etiquette('spotify-titre-morceau');
        this._artiste = etiquette('spotify-artiste');
        this._album = etiquette('spotify-album');
        const textes = new St.BoxLayout({
            style_class: 'spotify-textes',
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        for (const texte of [this._titre, this._artiste, this._album])
            textes.add_child(texte);
        const ligne = new St.BoxLayout({style_class: 'spotify-morceau', x_expand: true});
        ligne.add_child(this._image);
        ligne.add_child(textes);
        const ouvrir = new St.Button({
            child: ligne,
            x_expand: true,
            can_focus: true,
            accessible_name: 'Ouvrir Spotify',
        });
        ouvrir.connect('clicked', () => {
            this._lecteur.ouvrir();
            Main.panel.closeCalendar();
        });
        contenu.add_child(ouvrir);

        // Barre de lecture.
        this._barre = new Slider(0);
        this._barre.add_style_class_name('spotify-barre');
        this._barre.accessible_name = 'Position dans le morceau';
        this._barre.connect('drag-begin', () => (this._glisse = true));
        this._barre.connect('drag-end', () => {
            this._glisse = false;
            this._demanderSaut(0);
        });
        this._barre.connect('notify::value', () => {
            if (this._miseAJour)
                return;
            this._afficherTemps(this._barre.value * this._lecteur.duree);
            // Molette ou clavier : on attend la fin du geste.
            if (!this._glisse)
                this._demanderSaut(250);
        });
        contenu.add_child(this._barre);

        this._ecoule = new St.Label({style_class: 'spotify-temps', x_expand: true});
        this._restant = new St.Label({style_class: 'spotify-temps'});
        this._temps = new St.BoxLayout({x_expand: true});
        this._temps.add_child(this._ecoule);
        this._temps.add_child(this._restant);
        contenu.add_child(this._temps);

        // Boutons.
        const boutons = new St.BoxLayout({
            style_class: 'spotify-boutons',
            x_align: Clutter.ActorAlign.CENTER,
        });
        this._precedent = bouton('media-skip-backward-symbolic', 'Précédent', () => this._lecteur.precedent());
        this._lecture = bouton('media-playback-start-symbolic', 'Lecture', () => this._lecteur.lecturePause());
        this._lecture.add_style_class_name('spotify-lecture');
        this._suivant = bouton('media-skip-forward-symbolic', 'Suivant', () => this._lecteur.suivant());
        for (const b of [this._precedent, this._lecture, this._suivant])
            boutons.add_child(b);
        contenu.add_child(boutons);
    }

    _afficher() {
        const l = this._lecteur;
        this._carte.visible = l.actif;
        this._decalerMessageVide();
        this._suivrePosition();
        if (!l.actif)
            return;

        this._titre.text = l.titre;
        this._artiste.text = l.artiste;
        this._artiste.visible = l.artiste !== '';
        this._album.text = l.album;
        this._album.visible = l.album !== '' && l.album !== l.titre;

        this._lecture.child.icon_name = l.enLecture
            ? 'media-playback-pause-symbolic'
            : 'media-playback-start-symbolic';
        this._lecture.accessible_name = l.enLecture ? 'Pause' : 'Lecture';
        activer(this._precedent, l.peutReculer);
        activer(this._suivant, l.peutAvancer);
        this._barre.reactive = l.peutChercher;
        this._barre.visible = l.duree > 0;
        this._temps.visible = l.duree > 0;
        this._afficherPosition();
    }

    _afficherPochette() {
        const images = this._pochette.images;
        this._carte.style = images ? `background-image: url("${images.fond}");` : null;
        this._image.style = images ? `background-image: url("${images.grande}");` : null;
        this._image.icon_name = images ? null : 'audio-x-generic-symbolic';
    }

    _afficherPosition() {
        // Ne pas bouger la barre pendant un glissement.
        if (this._glisse || this._attenteSaut || !this._lecteur.duree)
            return;
        const position = this._lecteur.position;
        this._miseAJour = true;
        this._barre.value = position / this._lecteur.duree;
        this._miseAJour = false;
        this._afficherTemps(position);
    }

    _afficherTemps(position) {
        const secondes = Math.floor(position / GLib.USEC_PER_SEC);
        const total = Math.floor(this._lecteur.duree / GLib.USEC_PER_SEC);
        this._ecoule.text = duree(secondes);
        this._restant.text = `-${duree(Math.max(0, total - secondes))}`;
    }

    _demanderSaut(delai) {
        this._arreter('_attenteSaut');
        this._attenteSaut = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delai, () => {
            this._attenteSaut = 0;
            this._lecteur.allerA(this._barre.value * this._lecteur.duree);
            return GLib.SOURCE_REMOVE;
        });
    }

    // La position n'est demandée que lorsque le panneau est à l'écran et que la musique joue.
    _suivrePosition() {
        const utile = this._carte.mapped && this._lecteur.enLecture;
        if (!utile) {
            this._arreter('_minuterie');
        } else if (!this._minuterie) {
            this._minuterie = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1000, () => {
                this._actualiser();
                return GLib.SOURCE_CONTINUE;
            });
            this._actualiser();
        }
    }

    _actualiser() {
        this._afficherPosition();
        this._lecteur.actualiserPosition().catch(() => {});
    }

    _arreter(source) {
        if (this[source])
            GLib.source_remove(this[source]);
        this[source] = 0;
    }

    // « Aucune notification » est centré dans la colonne : on le centre sous le panneau.
    _decalerMessageVide() {
        this._notifications._placeholder.translation_y =
            this._carte.visible ? Math.round(this._carte.height / 2) : 0;
    }

    // GNOME affiche déjà une petite carte pour chaque lecteur : on retire celle de Spotify.
    _remplacerCarteGnome() {
        const vue = this._notifications._messageView;
        this._injections = new InjectionManager();
        for (const methode of ['_addPlayer', '_removePlayer']) {
            this._injections.overrideMethod(vue, methode, origine => function (lecteur) {
                if (lecteur._busName !== BUS)
                    origine.call(this, lecteur);
            });
        }
        for (const lecteur of [...vue._playerToMessage.keys()]) {
            if (lecteur._busName === BUS)
                Object.getPrototypeOf(vue)._removePlayer.call(vue, lecteur);
        }
    }

    _rendreCarteGnome() {
        this._injections.clear();
        const vue = this._notifications._messageView;
        for (const lecteur of vue._mediaSource.players) {
            if (lecteur._busName === BUS && lecteur.canPlay)
                vue._addPlayer(lecteur);
        }
    }
}

function etiquette(classe) {
    const label = new St.Label({style_class: classe});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return label;
}

function bouton(icone, nom, action) {
    const b = new St.Button({
        style_class: 'spotify-bouton',
        child: new St.Icon({icon_name: icone}),
        can_focus: true,
        accessible_name: nom,
        y_align: Clutter.ActorAlign.CENTER,
    });
    b.connect('clicked', action);
    return b;
}

function activer(b, actif) {
    b.reactive = actif;
    b.can_focus = actif;
    b.opacity = actif ? 255 : 90;
}

function duree(secondes) {
    const h = Math.floor(secondes / 3600);
    const m = Math.floor(secondes / 60) % 60;
    const s = String(secondes % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
