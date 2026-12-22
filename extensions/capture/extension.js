import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {ajouterBoutons} from './capture-gnome.js';
import {ecrire} from './couleur.js';
import {Epingles} from './epingles.js';
import {Menu} from './menu.js';
import {annuler, choisirCouleur, choisirZone, enHex} from './selection.js';
import {lireTexte, TesseractAbsent} from './texte.js';

const COULEURS_MAX = 8;
const PRESSE = St.ClipboardType.CLIPBOARD;

export default class extends Extension {
    enable() {
        this._reglages = this.getSettings();
        this._annulable = new Gio.Cancellable();
        const iconeTexte = Gio.icon_new_for_string(`${this.path}/icons/texte-symbolic.svg`);

        this._epingles = new Epingles({
            iconeTexte,
            copierImage: image => this._copierImage(image),
            copierTexte: image => this._copierTexte(image),
        }, () => this._menu.montrerEpingles(this._epingles.nombre));

        const outils = [
            {
                titre: 'Copier le texte', icone: {gicon: iconeTexte}, raccourci: 'raccourci-texte',
                action: image => this._copierTexte(image),
                ouvrir: async () => {
                    const image = await choisirZone('Entoure le texte à copier. Échap pour annuler.');
                    if (image)
                        await this._copierTexte(image);
                },
            },
            {
                titre: 'Relever une couleur', icone: {icon_name: 'color-select-symbolic'}, raccourci: 'raccourci-couleur',
                directe: true,
                action: () => this._lancer(() => this._releverCouleur()),
                ouvrir: () => this._releverCouleur(),
            },
            {
                titre: 'Épingler', icone: {icon_name: 'view-pin-symbolic'}, raccourci: 'raccourci-epingle',
                action: image => this._epingles.ajouter(image),
                ouvrir: async () => {
                    const image = await choisirZone('Entoure la zone à épingler. Échap pour annuler.');
                    if (image)
                        this._epingles?.ajouter(image);
                },
            },
        ];

        this._menu = new Menu(this._reglages, outils.map(o => ({...o, ouvrir: () => this._lancer(o.ouvrir)})), {
            copierCouleur: hex => this._copierCouleur(hex),
            fermerEpingles: () => this._epingles.toutFermer(),
        });
        this._menu.montrerEpingles(this._epingles.nombre);
        // À gauche, après les icônes déjà là : la droite reste aux états du PC.
        Main.panel.addToStatusArea(this.uuid, this._menu, -1, 'left');

        this._raccourcis = outils.map(o => o.raccourci);
        for (const {raccourci, ouvrir} of outils) {
            Main.wm.addKeybinding(raccourci, this._reglages, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
                () => this._lancer(ouvrir));
        }
        try {
            this._boutons = ajouterBoutons(outils);
        } catch (e) {
            // L'outil de GNOME a changé : le menu et les raccourcis marchent sans lui.
            logError(e, this.metadata.name);
        }
    }

    disable() {
        annuler();
        this._annulable.cancel();
        this._annonce?.destroy();
        this._raccourcis.forEach(r => Main.wm.removeKeybinding(r));
        this._boutons?.destroy();
        this._menu.destroy();
        this._epingles.destroy();
        this._annulable = this._raccourcis = this._boutons = this._menu = this._epingles = this._reglages = null;
    }

    _lancer(ouvrir) {
        ouvrir().catch(e => {
            logError(e, this.metadata.name);
            this._annoncer('Capture impossible', e.message);
        });
    }

    async _copierTexte({pixbuf}) {
        const annulable = this._annulable;
        try {
            const texte = await lireTexte(pixbuf, this._reglages.get_strv('langues'), annulable);
            if (annulable.is_cancelled())
                return;
            if (texte)
                St.Clipboard.get_default().set_text(PRESSE, texte);
            this._annoncer(texte ? 'Texte copié' : 'Aucun texte trouvé', texte);
        } catch (e) {
            if (annulable.is_cancelled())
                return;
            if (e instanceof TesseractAbsent) {
                this._annoncer('Tesseract manque pour lire le texte',
                    'Installe-le avec : sudo dnf install tesseract tesseract-langpack-fra');
            } else {
                logError(e, this.metadata.name);
                this._annoncer('Texte illisible', e.message);
            }
        }
    }

    _copierImage({png}) {
        St.Clipboard.get_default().set_content(PRESSE, 'image/png', png);
        this._annoncer('Image copiée', '');
    }

    async _releverCouleur() {
        const couleur = await choisirCouleur();
        if (!couleur || !this._reglages)
            return;
        const hex = enHex(couleur);
        const autres = this._reglages.get_strv('couleurs').filter(c => c !== hex);
        this._reglages.set_strv('couleurs', [hex, ...autres].slice(0, COULEURS_MAX));
        this._copierCouleur(hex);
    }

    _copierCouleur(hex) {
        const texte = ecrire(hex, this._reglages.get_string('format'));
        St.Clipboard.get_default().set_text(PRESSE, texte);
        this._annoncer('Couleur copiée', texte);
    }

    // Une seule annonce à la fois : sinon GNOME les montre l'une après l'autre, en retard.
    _annoncer(title, body) {
        this._annonce?.destroy();
        const source = new MessageTray.Source({title: this.metadata.name, iconName: 'screenshot-ui-area-symbolic'});
        Main.messageTray.add(source);
        const annonce = this._annonce = new MessageTray.Notification({source, title, body, isTransient: true});
        annonce.connect('destroy', () => {
            if (this._annonce === annonce)
                this._annonce = null;
        });
        source.addNotification(annonce);
    }
}
