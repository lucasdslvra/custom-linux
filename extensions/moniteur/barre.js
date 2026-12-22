// Les mesures choisies, dans la barre du haut.
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

export const Barre = GObject.registerClass(
class Barre extends St.BoxLayout {
    _init(icone) {
        super._init({style_class: 'moniteur-barre'});
        this._icone = icone;
        this._forme = null;
        this._textes = new Map();
        this.montrer([], []);
    }

    // choix : liste de « composant/mesure ».
    montrer(composants, choix) {
        const groupes = composants.map(c => ({
            composant: c,
            mesures: (c.etat?.mesures ?? []).filter(m => choix.includes(`${c.id}/${m.cle}`)),
        })).filter(g => g.mesures.length);

        // On ne refait les éléments que si leur liste change.
        const forme = groupes.map(g => `${g.composant.id}:${g.mesures.map(m => m.cle)}`).join(' ');
        if (forme !== this._forme) {
            this._forme = forme;
            this._textes.clear();
            this.destroy_all_children();
            for (const {composant, mesures} of groupes) {
                const groupe = new St.BoxLayout({style_class: 'moniteur-groupe'});
                groupe.add_child(new St.Icon({gicon: this._icone(composant.icone), style_class: 'moniteur-icone-barre'}));
                for (const m of mesures) {
                    const texte = new St.Label({
                        style_class: `moniteur-valeur-barre moniteur-${m.genre}`, y_align: Clutter.ActorAlign.CENTER,
                    });
                    groupe.add_child(texte);
                    this._textes.set(`${composant.id}/${m.cle}`, texte);
                }
                this.add_child(groupe);
            }
            if (!groupes.length)
                this.add_child(new St.Icon({gicon: this._icone('moniteur'), style_class: 'moniteur-icone-barre'}));
        }
        for (const {composant, mesures} of groupes) {
            for (const m of mesures) {
                const texte = this._textes.get(`${composant.id}/${m.cle}`);
                texte.text = m.court ?? m.texte;
                if (m.alerte)
                    texte.add_style_class_name('moniteur-alerte');
                else
                    texte.remove_style_class_name('moniteur-alerte');
            }
        }
    }
});
