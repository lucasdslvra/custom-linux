// Ajoute nos boutons à l'outil de capture de GNOME (touche Impr. écran).
import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {decouper} from './image.js';

// boutons : [{titre, icone, action(image)}]. Une action « directe » s'ouvre sans image.
export function ajouterBoutons(boutons) {
    const outil = Main.screenshotUI;
    const rangee = new St.BoxLayout({style_class: 'capture-rangee', x_align: Clutter.ActorAlign.CENTER});
    for (const {titre, icone, action, directe} of boutons) {
        const contenu = new St.BoxLayout({style_class: 'capture-rangee-contenu'});
        contenu.add_child(new St.Icon({...icone, icon_size: 16}));
        contenu.add_child(new St.Label({text: titre, y_align: Clutter.ActorAlign.CENTER}));
        const bouton = new St.Button({style_class: 'capture-rangee-bouton', can_focus: true, child: contenu});
        bouton.connect('clicked', async () => {
            try {
                const image = directe ? null : await imageChoisie(outil);
                outil.close(true);
                if (directe || image)
                    action(image);
            } catch (e) {
                logError(e, 'Capture');
                outil.close(true);
            }
        });
        rangee.add_child(bouton);
    }
    // Ces boutons n'ont pas de sens pour une vidéo.
    const montrer = () => (rangee.visible = !outil._castButton.checked);
    outil._castButton.connectObject('notify::checked', montrer, rangee);
    montrer();
    outil._panel.add_child(rangee);
    return rangee;
}

// Ce que GNOME enregistrerait : la zone, l'écran ou la fenêtre choisie.
async function imageChoisie(outil) {
    if (outil._windowButton.checked) {
        const fenetre = outil._windowSelectors.flatMap(s => s.windows()).find(f => f.checked);
        const texture = fenetre?.windowContent?.get_texture();
        return texture ? {...await decouper(texture, null, fenetre.bufferScale), fenetre: true} : null;
    }
    const texture = outil._stageScreenshot.get_content()?.get_texture();
    if (!texture)
        return null;
    const [x, y] = outil._getSelectedGeometry(false);
    const zone = outil._getSelectedGeometry(true).map(Math.round);
    return {...await decouper(texture, zone, outil._scale), x, y};
}
