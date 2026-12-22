// Rouvre un espace : reprend les fenêtres déjà ouvertes, lance les applis qui manquent,
// puis met chaque fenêtre à sa place dès qu'elle arrive.
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {placer} from './placement.js';
import {appliDe, associerEcrans, estPlacable, fenetresPlacables} from './releve.js';

const RYTHME = 250;            // ms entre deux passages
const DUREE_MAX = 60000;       // après, on cesse d'attendre les applis trop lentes
const CALME = 3000;            // sans nouvelle fenêtre, l'appli a fini de rouvrir les siennes
const REPONSE = 10000;         // délai laissé à une appli pour ouvrir une fenêtre de plus
const AFFICHAGE = 1000;        // une fenêtre d'un autre bureau ne signale pas sa première image
const CONTROLES = [400, 1200, 2800]; // une appli remet parfois sa propre taille juste après

const maintenant = () => GLib.get_monotonic_time() / 1000;

export class Ouverture {
    // fini(manquantes) : appelée une fois, avec les noms des applis qui ne se sont pas ouvertes.
    constructor(espace, reduireAutres, fini) {
        this._fini = fini;
        this._debut = maintenant();
        this._suivies = new Map(); // fenêtre → {arrivee, prete, controles, libre}
        this._empilee = false;

        const {fenetres} = espace;
        const ecranDe = associerEcrans(fenetres);
        const bureaux = this._preparerBureaux(fenetres);
        this._places = fenetres.map(description => ({
            description, ecran: ecranDe(description), bureau: bureaux.get(description.bureau) ?? null,
            fenetre: null,
        }));

        this._applis = new Map();
        for (const place of this._places) {
            const id = place.description.appli;
            if (!this._applis.has(id)) {
                this._applis.set(id, {
                    id, appli: Shell.AppSystem.get_default().lookup_app(id), places: [],
                    lancee: false, demande: 0, arrivee: 0, abandon: false,
                });
            }
            this._applis.get(id).places.push(place);
        }

        for (const fenetre of fenetresPlacables())
            this._suivre(fenetre, true);
        global.display.connectObject(
            'window-created', (_d, fenetre) => this._suivre(fenetre, false),
            'grab-op-begin', (_d, fenetre) => this._liberer(fenetre), this);

        this._attribuer();
        if (reduireAutres)
            this._reduireAutres();
        this._minuterie = GLib.timeout_add(GLib.PRIORITY_DEFAULT, RYTHME, () => this._passer());
        this._passer();
    }

    arreter() {
        if (this._minuterie)
            GLib.source_remove(this._minuterie);
        this._minuterie = 0;
        global.display.disconnectObject(this);
        for (const fenetre of this._suivies.keys())
            this._oublier(fenetre);
        // Les bureaux gardés mais restés vides peuvent disparaître.
        for (const bureau of this._bureaux)
            Main.wm.keepWorkspaceAlive(bureau, 1);
        this._bureaux = [];
    }

    // Rend une Map : numéro enregistré → bureau. On garde les bureaux eux-mêmes, car leur numéro
    // change si GNOME en retire un vide pendant l'ouverture.
    _preparerBureaux(descriptions) {
        const gestion = global.workspace_manager;
        const numeros = [...new Set(descriptions.map(d => d.bureau).filter(n => n !== null))];
        const bureaux = new Map();
        for (const numero of numeros) {
            while (Meta.prefs_get_dynamic_workspaces() && gestion.n_workspaces <= numero)
                gestion.append_new_workspace(false, global.get_current_time());
            bureaux.set(numero, gestion.get_workspace_by_index(Math.min(numero, gestion.n_workspaces - 1)));
        }
        this._bureaux = Meta.prefs_get_dynamic_workspaces() ? [...new Set(bureaux.values())] : [];
        for (const bureau of this._bureaux)
            Main.wm.keepWorkspaceAlive(bureau, DUREE_MAX + CALME);
        return bureaux;
    }

    _suivre(fenetre, dejaLa) {
        const suivi = {arrivee: maintenant(), prete: dejaLa, dejaLa, controles: [], libre: false};
        this._suivies.set(fenetre, suivi);
        fenetre.connectObject('unmanaged', () => {
            this._oublier(fenetre);
            // Un écran de démarrage se ferme : sa place attend de nouveau la vraie fenêtre.
            for (const place of this._places) {
                if (place.fenetre === fenetre)
                    place.fenetre = null;
            }
        }, this);
        if (!dejaLa) {
            suivi.acteur = fenetre.get_compositor_private();
            suivi.acteur?.connectObject('first-frame', () => {
                suivi.prete = true;
                this._attribuer();
            }, this);
        }
    }

    _oublier(fenetre) {
        const suivi = this._suivies.get(fenetre);
        fenetre.disconnectObject(this);
        suivi?.acteur?.disconnectObject(this);
        this._suivies.delete(fenetre);
    }

    // Tu déplaces la fenêtre toi-même : on n'y touche plus.
    _liberer(fenetre) {
        const suivi = this._suivies.get(fenetre);
        if (suivi)
            suivi.libre = true;
    }

    // Donne une fenêtre à chaque place, d'après l'appli puis le titre.
    _attribuer() {
        const heure = maintenant();
        for (const [id, groupe] of this._applis) {
            // Passé un moment, une place garde sa fenêtre, même si un titre change.
            const ouvertes = groupe.places.filter(({fenetre}) => {
                const suivi = this._suivies.get(fenetre);
                return !suivi || !suivi.dejaLa && heure - suivi.arrivee < CALME;
            });
            const fixees = new Set(groupe.places.filter(p => !ouvertes.includes(p)).map(p => p.fenetre));
            const candidates = [...this._suivies].filter(([f, s]) =>
                s.prete && !fixees.has(f) && estPlacable(f) && appliDe(f)?.get_id() === id);
            const paires = candidates.flatMap(([fenetre, suivi]) =>
                ouvertes.map(place => ({fenetre, suivi, place, note: noter(fenetre, place)})));
            paires.sort((a, b) => b.note - a.note);

            const avant = new Map(ouvertes.map(p => [p, p.fenetre]));
            const prises = new Set();
            for (const place of ouvertes)
                place.fenetre = null;
            for (const {fenetre, place} of paires) {
                if (place.fenetre || prises.has(fenetre))
                    continue;
                place.fenetre = fenetre;
                prises.add(fenetre);
            }
            for (const {fenetre, suivi, place} of paires) {
                if (place.fenetre !== fenetre || avant.get(place) === fenetre)
                    continue;
                if (!suivi.dejaLa)
                    groupe.arrivee = Math.max(groupe.arrivee, suivi.arrivee);
                if (suivi.libre)
                    continue;
                placer(fenetre, place);
                suivi.controles = CONTROLES.map(d => maintenant() + d);
            }
        }
    }

    _reduireAutres() {
        const gardees = new Set(this._places.map(p => p.fenetre));
        for (const fenetre of this._suivies.keys()) {
            if (estPlacable(fenetre) && !gardees.has(fenetre) && fenetre.can_minimize())
                fenetre.minimize();
        }
    }

    _passer() {
        const heure = maintenant();
        for (const suivi of this._suivies.values())
            suivi.prete ||= heure - suivi.arrivee > AFFICHAGE;
        // Les titres se précisent après l'ouverture : deux fenêtres d'une même appli peuvent s'échanger.
        this._attribuer();
        this._controler(heure);

        for (const groupe of this._applis.values())
            this._completer(groupe, heure);

        const attendues = [...this._applis.values()].filter(g => !g.abandon && g.places.some(p => !p.fenetre));
        const tropLong = heure - this._debut > DUREE_MAX;
        if (!attendues.length && !this._empilee) {
            this._empilee = true;
            this._empiler();
        }
        const calme = [...this._applis.values()].every(g => heure - g.arrivee > CALME) &&
            heure - this._debut > CALME;
        if (!tropLong && (attendues.length || !calme))
            return GLib.SOURCE_CONTINUE;

        this._minuterie = 0;
        const manquantes = [...this._applis.values()].flatMap(g => {
            const nombre = g.places.filter(p => !p.fenetre).length;
            const {nom} = g.places[0].description;
            return nombre ? [nombre > 1 ? `${nom} (${nombre} fenêtres)` : nom] : [];
        });
        this.arreter();
        this._fini(manquantes);
        return GLib.SOURCE_REMOVE;
    }

    _controler(heure) {
        for (const place of this._places) {
            const suivi = this._suivies.get(place.fenetre);
            if (!suivi || suivi.libre || !(suivi.controles[0] <= heure))
                continue;
            suivi.controles.shift();
            placer(place.fenetre, place);
        }
    }

    // Lance l'appli, puis lui demande une à une les fenêtres qu'elle n'a pas rouvertes seule.
    _completer(groupe, heure) {
        const libres = groupe.places.filter(p => !p.fenetre);
        if (!libres.length || groupe.abandon)
            return;
        const {appli} = groupe;
        const bureau = libres[0].bureau?.index() ?? -1;
        try {
            if (!appli) {
                groupe.abandon = true;
            } else if (!groupe.lancee) {
                groupe.lancee = true;
                if (appli.state === Shell.AppState.STOPPED) {
                    groupe.arrivee = heure;
                    appli.launch(0, bureau, Shell.AppLaunchGpu.APP_PREF);
                }
            } else if (groupe.demande > groupe.arrivee) {
                groupe.abandon = heure - groupe.demande > REPONSE;
            } else if (appli.get_n_windows() && (groupe.demande || heure - groupe.arrivee > CALME)) {
                if (appli.can_open_new_window()) {
                    groupe.demande = heure;
                    appli.open_new_window(bureau);
                } else {
                    groupe.abandon = true;
                }
            }
        } catch (e) {
            logError(e, `Espaces de travail : ${groupe.id}`);
            groupe.abandon = true;
        }
    }

    // Remet les fenêtres dans leur ordre, de l'arrière vers l'avant.
    _empiler() {
        const placees = this._places.filter(p => p.fenetre && !p.description.reduite);
        for (const {fenetre} of placees)
            fenetre.raise();
        const active = placees.find(p => p.description.active) ?? placees.at(-1);
        if (active)
            Main.activateWindow(active.fenetre);
    }
}

// Le titre compte le plus ; la place actuelle départage deux fenêtres semblables.
function noter(fenetre, place) {
    const {description, ecran, bureau} = place;
    let note = ressemblance(fenetre.get_title() ?? '', description.titre);
    if (place.fenetre === fenetre)
        note += 0.05;
    if (fenetre.get_monitor() === ecran)
        note += 0.02;
    if (bureau && fenetre.get_workspace() === bureau)
        note += 0.01;
    return note;
}

// De 0 (aucun mot commun) à 1 (mêmes mots).
function ressemblance(a, b) {
    const mots = t => new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
    const [x, y] = [mots(a), mots(b)];
    const communs = [...x].filter(m => y.has(m)).length;
    return communs ? communs / (x.size + y.size - communs) : 0;
}
