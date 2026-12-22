// Le panneau : dispositions d'écrans, dispositions enregistrées, sorties audio.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Dispositions from './dispositions.js';

const VERTICAL = Clutter.Orientation.VERTICAL;
const CENTRE = Clutter.ActorAlign.CENTER;

const TUILES = [
    {genre: 'internes', nom: 'PC seul', icone: 'shell-display-built-in-only-symbolic'},
    {genre: 'etendre', nom: 'Étendu', icone: 'shell-display-extend-all-symbolic'},
    {genre: 'dupliquer', nom: 'Dupliqué', icone: 'shell-display-mirror-symbolic'},
    {genre: 'externes', nom: 'Externe seul', icone: 'shell-display-external-only-symbolic'},
];
const COTES = [['gauche', 'À gauche'], ['dessus', 'Au-dessus'], ['droite', 'À droite']];

function texte(style, contenu, options = {}) {
    const label = new St.Label({style_class: style, text: contenu, y_align: CENTRE, ...options});
    label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return label;
}

function phrase(contenu) {
    const label = new St.Label({style_class: 'ecrans-message', text: contenu});
    label.clutter_text.line_wrap = true;
    label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    return label;
}

export const Panneau = GObject.registerClass(
class Panneau extends St.ScrollView {
    // actions : {icone, disposer(blocs, nom, cleSon), enregistrer(nom), supprimer(nom), choisirSon(id)}
    _init(ecrans, son, actions) {
        const contenu = new St.BoxLayout({orientation: VERTICAL, style_class: 'ecrans-contenu', x_expand: true});
        // Boîte sans marge autour du contenu : une marge le couperait avant le bord.
        const cadre = new St.BoxLayout({orientation: VERTICAL});
        cadre.add_child(contenu);
        super._init({
            style_class: 'ecrans-panneau', child: cadre, overlay_scrollbars: true,
            hscrollbar_policy: St.PolicyType.NEVER, vscrollbar_policy: St.PolicyType.AUTOMATIC,
        });
        this._ecrans = ecrans;
        this._son = son;
        this._actions = actions;
        this._tour = 0;

        this._corpsEcrans = this._section(contenu, 'Écrans');
        this._corpsListe = this._section(contenu, 'Mes dispositions');
        this._corpsSon = this._section(contenu, 'Sortie audio');
        this.connect('destroy', () => this._tour++);
    }

    ouvrir() {
        this.vadjustment.value = 0;
        this._saisie = false;
        this.montrerEcrans();
        this.montrerSon();
    }

    montrerSon() {
        const {sorties} = this._son;
        this._corpsSon.destroy_all_children();
        for (const s of sorties) {
            this._corpsSon.add_child(this._ligne({
                titre: s.nom, detail: s.detail, gicon: s.icone, active: s.active,
                faire: () => this._actions.choisirSon(s.id),
            }));
        }
        if (!sorties.length)
            this._corpsSon.add_child(phrase('Aucune sortie audio.'));
    }

    montrerEcrans() {
        const {etat} = this._ecrans;
        const tour = ++this._tour;
        this._corpsEcrans.destroy_all_children();
        this._corpsListe.destroy_all_children();
        const plusieurs = etat?.ecrans.length > 1;
        const liste = this._ecrans.dispositions;
        this._corpsListe.get_parent().visible = !!etat && (plusieurs || liste.length > 0);
        if (!etat) {
            this._corpsEcrans.add_child(phrase('Écrans illisibles.'));
            return;
        }
        if (plusieurs)
            this._montrerTuiles(etat, tour);
        else
            this._corpsEcrans.add_child(phrase('Un seul écran. Branche-en un autre pour choisir une disposition.'));
        this._montrerListe(etat, liste, plusieurs);
    }

    _section(parent, titre) {
        const section = new St.BoxLayout({orientation: VERTICAL, style_class: 'ecrans-section', x_expand: true});
        section.add_child(texte('ecrans-titre', titre));
        const corps = new St.BoxLayout({orientation: VERTICAL, style_class: 'ecrans-carte', x_expand: true});
        section.add_child(corps);
        parent.add_child(section);
        return corps;
    }

    _montrerTuiles(etat, tour) {
        const actuel = Dispositions.genre(etat);
        const rangee = new St.BoxLayout({style_class: 'ecrans-tuiles', x_expand: true});
        rangee.layout_manager.homogeneous = true;
        for (const {genre, nom, icone} of TUILES) {
            const blocs = Dispositions[genre](etat, this._ecrans.memoire);
            const boite = new St.BoxLayout({orientation: VERTICAL, style_class: 'ecrans-tuile-contenu', x_expand: true});
            boite.add_child(new St.Icon({icon_name: icone, style_class: 'ecrans-tuile-icone'}));
            boite.add_child(texte('ecrans-tuile-nom', nom, {x_align: CENTRE}));
            const tuile = this._bouton('ecrans-tuile', boite, nom, genre === actuel,
                () => this._actions.disposer(blocs, nom));
            this._activer(tuile, !!blocs);
            // GNOME peut refuser une disposition, par exemple quand le PC est fermé.
            if (blocs && genre !== actuel) {
                this._ecrans.possible(blocs).then(possible => {
                    if (tour === this._tour)
                        this._activer(tuile, possible);
                });
            }
            rangee.add_child(tuile);
        }
        this._corpsEcrans.add_child(rangee);
        if (actuel === 'etendre')
            this._montrerPlaces(etat);
    }

    // Réglages rapides de l'étendu : place de l'écran externe et écran principal.
    _montrerPlaces(etat) {
        const {blocs, ecrans} = etat;
        const externe = ecrans.find(e => !e.interne);
        if (ecrans.length === 2 && ecrans.some(e => e.interne)) {
            const cote = Dispositions.coteDe(blocs, etat, externe.cle);
            this._corpsEcrans.add_child(this._choix(externe.nom, COTES.map(([cle, nom]) => ({
                nom, actif: cle === cote,
                faire: () => this._actions.disposer(Dispositions.placer(blocs, etat, externe.cle, cle), 'Étendu'),
            }))));
        }
        if (ecrans.length <= 3) {
            const principal = blocs.find(b => b.principal)?.ecrans[0].cle;
            this._corpsEcrans.add_child(this._choix('Écran principal', ecrans.map(({cle, nom}) => ({
                nom, actif: cle === principal,
                faire: () => this._actions.disposer(Dispositions.choisirPrincipal(blocs, cle), 'Étendu'),
            }))));
        }
    }

    _choix(titre, options) {
        const boite = new St.BoxLayout({orientation: VERTICAL, style_class: 'ecrans-choix', x_expand: true});
        boite.add_child(texte('ecrans-detail', titre));
        const rangee = new St.BoxLayout({style_class: 'ecrans-options', x_expand: true});
        rangee.layout_manager.homogeneous = true;
        for (const {nom, actif, faire} of options) {
            rangee.add_child(this._bouton('ecrans-option', texte('ecrans-option-nom', nom, {x_align: CENTRE, x_expand: true}),
                `${titre} : ${nom}`, actif, faire));
        }
        boite.add_child(rangee);
        return boite;
    }

    _montrerListe(etat, liste, plusieurs) {
        for (const {nom, blocs, son} of liste) {
            const adaptes = Dispositions.adapter(blocs, etat);
            const nombre = Dispositions.clesAllumees(blocs).length;
            const details = [`${nombre} écran${nombre > 1 ? 's' : ''}`, son?.nom];
            const ligne = this._ligne({
                titre: nom,
                detail: adaptes ? details.filter(d => d).join(' · ') : 'Écrans non branchés',
                active: !!adaptes && Dispositions.identiques(adaptes, etat.blocs) &&
                    (!son || son.cle === this._son.active?.cle),
                faire: () => this._actions.disposer(adaptes, nom, son?.cle),
                bouton: this._bouton('ecrans-supprimer',
                    new St.Icon({gicon: this._actions.icone('supprimer'), style_class: 'ecrans-icone'}),
                    `Supprimer ${nom}`, false, () => this._actions.supprimer(nom)),
            });
            this._activer(ligne.principal, !!adaptes);
            this._corpsListe.add_child(ligne);
        }
        if (plusieurs)
            this._corpsListe.add_child(this._saisie ? this._creerSaisie(liste) : this._creerAjout());
    }

    _creerAjout() {
        return this._bouton('ecrans-ajout', texte('', 'Enregistrer la disposition actuelle', {x_expand: true}), null, false, () => {
            this._saisie = true;
            this.montrerEcrans();
            this._champ.grab_key_focus();
        });
    }

    _creerSaisie(liste) {
        this._champ = new St.Entry({
            style_class: 'ecrans-champ', can_focus: true, x_expand: true,
            hint_text: liste.length ? 'Nom, par exemple Salon' : 'Nom, par exemple Bureau',
        });
        this._champ.clutter_text.connect('activate', () => {
            const nom = this._champ.text.trim();
            if (!nom)
                return;
            this._saisie = false;
            this._actions.enregistrer(nom);
        });
        return this._champ;
    }

    _ligne({titre, detail, gicon, active, faire, bouton}) {
        const boite = new St.BoxLayout({style_class: 'ecrans-ligne-contenu', x_expand: true});
        if (gicon)
            boite.add_child(new St.Icon({gicon, style_class: 'ecrans-ligne-icone', y_align: CENTRE}));
        const textes = new St.BoxLayout({orientation: VERTICAL, x_expand: true, y_align: CENTRE});
        textes.add_child(texte('ecrans-nom', titre));
        if (detail)
            textes.add_child(texte('ecrans-detail', detail));
        boite.add_child(textes);
        if (active)
            boite.add_child(new St.Icon({gicon: this._actions.icone('coche'), style_class: 'ecrans-icone ecrans-coche', y_align: CENTRE}));
        const principal = this._bouton('ecrans-ligne', boite, titre, false, faire);
        if (!bouton)
            return principal;
        const ligne = new St.BoxLayout({x_expand: true});
        ligne.principal = principal;
        ligne.add_child(principal);
        bouton.y_align = CENTRE;
        ligne.add_child(bouton);
        return ligne;
    }

    _bouton(style, enfant, nom, coche, faire) {
        const bouton = new St.Button({
            style_class: style, child: enfant, can_focus: true, x_expand: style !== 'ecrans-supprimer',
            checked: coche, accessible_name: nom ?? enfant.text,
        });
        bouton.connect('clicked', faire);
        return bouton;
    }

    _activer(bouton, actif) {
        bouton.reactive = bouton.can_focus = actif;
        bouton.opacity = actif ? 255 : 100;
    }
});
