// Le panneau : la liste des composants à gauche, les infos de celui choisi à droite.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {Coeurs, Courbe, discret} from './graphique.js';

const VERTICAL = Clutter.Orientation.VERTICAL;

function defilement(enfant, style) {
    // Boîte sans marge autour de l'enfant : une marge couperait le contenu avant le bord.
    const cadre = new St.BoxLayout({orientation: VERTICAL});
    cadre.add_child(enfant);
    return new St.ScrollView({
        style_class: style, child: cadre, overlay_scrollbars: true,
        hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
    });
}

export const Panneau = GObject.registerClass(
class Panneau extends St.BoxLayout {
    // reglages : la clé « barre » dit quelles mesures sont dans la barre du haut.
    _init(icone, reglages) {
        super._init({style_class: 'moniteur-panneau'});
        this._icone = icone;
        this._reglages = reglages;
        this._choisi = null;
        this._lignes = new Map();
        this._forme = null;

        this._liste = new St.BoxLayout({orientation: VERTICAL, style_class: 'moniteur-liste', x_expand: true});
        this._infos = new St.BoxLayout({orientation: VERTICAL, style_class: 'moniteur-infos', x_expand: true});
        this._vue = defilement(this._infos, 'moniteur-vue-infos');
        this.add_child(defilement(this._liste, 'moniteur-vue-liste'));
        this.add_child(new St.Widget({style_class: 'moniteur-separateur', y_expand: true}));
        this.add_child(this._vue);
    }

    montrer(composants) {
        this._composants = composants;
        const ids = composants.map(c => c.id);
        if (ids.join() !== [...this._lignes.keys()].join())
            this._refaireListe(composants);
        if (!ids.includes(this._choisi))
            this._choisi = ids[0] ?? null;

        for (const c of composants) {
            const {bouton, valeur} = this._lignes.get(c.id);
            valeur.text = c.etat?.resume ?? c.etat?.mesures[0]?.texte ?? '';
            if (c.id === this._choisi)
                bouton.add_style_pseudo_class('checked');
            else
                bouton.remove_style_pseudo_class('checked');
        }
        const composant = composants.find(c => c.id === this._choisi);
        if (composant?.etat)
            this._montrerInfos(composant);
    }

    _refaireListe(composants) {
        this._liste.destroy_all_children();
        this._lignes.clear();
        for (const c of composants) {
            const ligne = new St.BoxLayout({style_class: 'moniteur-ligne-contenu', x_expand: true});
            const valeur = new St.Label({
                style_class: 'moniteur-ligne-valeur', x_expand: true,
                x_align: Clutter.ActorAlign.END, y_align: Clutter.ActorAlign.CENTER,
            });
            ligne.add_child(new St.Icon({gicon: this._icone(c.icone), style_class: 'moniteur-ligne-icone'}));
            ligne.add_child(new St.Label({text: c.nom, y_align: Clutter.ActorAlign.CENTER}));
            ligne.add_child(valeur);
            const bouton = new St.Button({
                style_class: 'moniteur-ligne', child: ligne, can_focus: true, x_expand: true, accessible_name: c.nom,
            });
            bouton.connect('clicked', () => {
                this._choisi = c.id;
                this.montrer(this._composants);
                this._vue.vadjustment.value = 0;
            });
            this._liste.add_child(bouton);
            this._lignes.set(c.id, {bouton, valeur});
        }
    }

    _montrerInfos(c) {
        const {mesures, courbe, coeurs, details} = c.etat;
        const forme = [c.id, c.nom, mesures.map(m => `${m.cle}${m.nom}`), !!courbe, coeurs?.length, details.map(d => d[0])].join('|');
        if (forme !== this._forme) {
            this._forme = forme;
            this._construire(c);
        }
        const v = this._vues;
        v.sousTitre.text = c.sousTitre;
        v.sousTitre.visible = !!c.sousTitre;
        mesures.forEach((m, i) => {
            v.mesures[i].text = m.texte;
            if (m.alerte)
                v.mesures[i].add_style_class_name('moniteur-alerte');
            else
                v.mesures[i].remove_style_class_name('moniteur-alerte');
        });
        if (courbe)
            v.courbe.montrer(courbe, c.historique);
        v.coeurs?.montrer(coeurs);
        details.forEach((d, i) => (v.details[i].text = d[1]));
        this._montrerInterrupteurs();
    }

    _construire(c) {
        const {mesures, courbe, coeurs, details} = c.etat;
        this._infos.destroy_all_children();
        const v = this._vues = {mesures: [], details: [], interrupteurs: new Map()};

        const titre = new St.BoxLayout({orientation: VERTICAL});
        titre.add_child(new St.Label({text: c.nom, style_class: 'moniteur-titre'}));
        titre.add_child(v.sousTitre = discret());
        this._infos.add_child(titre);

        // Quatre mesures font deux rangées de deux.
        const parRangee = mesures.length === 4 ? 2 : 3;
        for (let i = 0; i < mesures.length; i += parRangee) {
            const rangee = new St.BoxLayout({style_class: 'moniteur-rangee', x_expand: true});
            rangee.layout_manager.homogeneous = true;
            for (const m of mesures.slice(i, i + parRangee)) {
                const tuile = new St.BoxLayout({orientation: VERTICAL, style_class: 'moniteur-carte', x_expand: true});
                const valeur = new St.Label({style_class: 'moniteur-valeur'});
                tuile.add_child(discret({text: m.nom}));
                tuile.add_child(valeur);
                rangee.add_child(tuile);
                v.mesures.push(valeur);
            }
            this._infos.add_child(rangee);
        }

        if (courbe)
            this._infos.add_child(v.courbe = new Courbe());
        if (coeurs?.length > 1)
            this._infos.add_child(v.coeurs = new Coeurs());

        if (mesures.length) {
            const carte = this._groupe('Afficher dans la barre');
            for (const m of mesures)
                carte.add_child(this._interrupteur(`${c.id}/${m.cle}`, m.nom));
        }
        if (details.length) {
            const carte = this._groupe('Détails');
            for (const [nom] of details) {
                const ligne = new St.BoxLayout({style_class: 'moniteur-detail', x_expand: true});
                const valeur = new St.Label({x_expand: true, x_align: Clutter.ActorAlign.END});
                valeur.clutter_text.ellipsize = Pango.EllipsizeMode.END;
                ligne.add_child(discret({text: nom}));
                ligne.add_child(valeur);
                carte.add_child(ligne);
                v.details.push(valeur);
            }
        }
    }

    _groupe(titre) {
        this._infos.add_child(new St.Label({text: titre, style_class: 'moniteur-sous-titre'}));
        const carte = new St.BoxLayout({orientation: VERTICAL, style_class: 'moniteur-carte moniteur-groupe-lignes', x_expand: true});
        this._infos.add_child(carte);
        return carte;
    }

    _interrupteur(cle, nom) {
        const ligne = new St.BoxLayout({x_expand: true});
        const bascule = new PopupMenu.Switch(false);
        bascule.x_expand = true;
        bascule.x_align = Clutter.ActorAlign.END;
        ligne.add_child(new St.Label({text: nom, y_align: Clutter.ActorAlign.CENTER}));
        ligne.add_child(bascule);
        const bouton = new St.Button({
            style_class: 'moniteur-interrupteur', child: ligne, can_focus: true, x_expand: true, accessible_name: nom,
        });
        bouton.connect('clicked', () => {
            const choix = this._reglages.get_strv('barre');
            this._reglages.set_strv('barre', choix.includes(cle) ? choix.filter(x => x !== cle) : [...choix, cle]);
            this._montrerInterrupteurs();
        });
        this._vues.interrupteurs.set(cle, bascule);
        return bouton;
    }

    _montrerInterrupteurs() {
        const choix = this._reglages.get_strv('barre');
        for (const [cle, bascule] of this._vues.interrupteurs)
            bascule.state = choix.includes(cle);
    }
});
