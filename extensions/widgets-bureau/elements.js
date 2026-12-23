// Petits morceaux communs aux cartes.
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

// opacite : pour un texte secondaire, lisible en mode clair comme en mode sombre.
export function texte(contenu, classe = '', opacite = 255) {
    const etiquette = new St.Label({text: contenu, style_class: classe, opacity: opacite});
    etiquette.clutter_text.ellipsize = Pango.EllipsizeMode.END;
    return etiquette;
}

export function boite(classe, verticale, enfants) {
    const orientation = verticale ? Clutter.Orientation.VERTICAL : Clutter.Orientation.HORIZONTAL;
    const conteneur = new St.BoxLayout({style_class: classe, orientation});
    enfants.forEach(e => conteneur.add_child(e));
    return conteneur;
}
