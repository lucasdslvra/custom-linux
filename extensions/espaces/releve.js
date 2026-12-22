// Décrit les fenêtres et les écrans du moment.
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

export const appliDe = fenetre => Shell.WindowTracker.get_default().get_window_app(fenetre);

// Les vraies fenêtres d'applis : ni boîtes de dialogue, ni palettes, ni écrans de démarrage déclarés.
export function estPlacable(fenetre) {
    return fenetre.get_window_type() === Meta.WindowType.NORMAL &&
        !fenetre.get_transient_for() && !fenetre.is_skip_taskbar();
}

export function fenetresPlacables() {
    return global.get_window_actors().map(a => a.meta_window).filter(estPlacable);
}

// GNOME montre d'office depuis tous les bureaux les fenêtres d'un écran secondaire.
export function sansBureau(fenetre) {
    return Meta.prefs_get_workspaces_only_on_primary() && !fenetre.is_on_primary_monitor();
}

export function ecransActuels() {
    const gestion = global.backend.get_monitor_manager();
    const principal = global.display.get_primary_monitor();
    return gestion.get_logical_monitors().map(logique => {
        const [ecran] = logique.get_monitors();
        const index = logique.get_number();
        return {
            index,
            cle: [ecran.get_vendor(), ecran.get_product(), ecran.get_serial()].join('|'),
            prise: ecran.get_connector(),
            nom: ecran.is_builtin() ? 'écran du PC' : ecran.get_display_name(),
            integre: ecran.is_builtin(),
            principal: index === principal,
        };
    });
}

// Rend {fenetres, inconnues} : les descriptions à enregistrer, de l'arrière vers l'avant,
// et les titres des fenêtres que GNOME ne sait pas relancer.
export function relever() {
    const ecrans = ecransActuels();
    const [active] = global.display.get_tab_list(Meta.TabList.NORMAL_ALL, null);
    const fenetres = [];
    const inconnues = [];
    for (const fenetre of global.display.sort_windows_by_stacking(fenetresPlacables())) {
        const appli = appliDe(fenetre);
        if (!appli || appli.is_window_backed()) {
            inconnues.push(fenetre.get_title() ?? 'Sans titre');
            continue;
        }
        const {index, ...ecran} = ecrans.find(e => e.index === fenetre.get_monitor()) ?? ecrans[0];
        fenetres.push({
            appli: appli.get_id(),
            nom: appli.get_name(),
            titre: fenetre.get_title() ?? '',
            ecran,
            cadre: cadreRelatif(fenetre, index),
            etat: fenetre.is_fullscreen() ? 'plein' : fenetre.is_maximized() ? 'agrandie' : 'normale',
            reduite: fenetre.minimized,
            bureau: fenetre.is_on_all_workspaces() ? null : fenetre.get_workspace().index(),
            partout: fenetre.is_on_all_workspaces() && !sansBureau(fenetre),
            active: fenetre === active,
        });
    }
    return {fenetres, inconnues};
}

// En fractions de la zone libre de l'écran, pour s'adapter à un écran d'une autre taille.
function cadreRelatif(fenetre, index) {
    const zone = fenetre.get_work_area_for_monitor(index);
    const cadre = fenetre.get_frame_rect();
    return [
        (cadre.x - zone.x) / zone.width, (cadre.y - zone.y) / zone.height,
        cadre.width / zone.width, cadre.height / zone.height,
    ];
}

// Retrouve l'écran de chaque fenêtre enregistrée. Rend une fonction : description → numéro d'écran.
export function associerEcrans(descriptions) {
    const actuels = ecransActuels();
    const principal = actuels.find(e => e.principal) ?? actuels[0];
    const nomDe = e => `${e.cle}|${e.prise}`;
    const voulus = new Map(descriptions.map(d => [nomDe(d.ecran), d.ecran]));
    const trouves = new Map();
    const pris = new Set();
    // Du plus sûr au moins sûr. Le dernier cas couvre un autre écran externe, au bureau ou à la maison.
    const essais = [
        (v, a) => v.cle === a.cle && v.prise === a.prise,
        (v, a) => v.cle === a.cle,
        (v, a) => !v.integre && !a.integre,
    ];
    for (const convient of essais) {
        for (const [nom, voulu] of voulus) {
            const actuel = trouves.has(nom) ? null : actuels.find(a => !pris.has(a) && convient(voulu, a));
            if (actuel) {
                trouves.set(nom, actuel);
                pris.add(actuel);
            }
        }
    }
    return description => (trouves.get(nomDe(description.ecran)) ?? principal).index;
}
