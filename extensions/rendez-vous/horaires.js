// Choisit le rendez-vous à montrer et écrit les heures en français.
import GLib from 'gi://GLib';

const MINUTE = 60 * 1000;
const HEURE = 60 * MINUTE;
const HORIZON = 12 * HEURE; // au-delà, la barre ne montre que l'icône
// Une réunion commencée passe avant la suivante pendant 15 min, ou 5 min si l'autre approche.
const DEBUT = 15 * MINUTE;
const DEBUT_COURT = 5 * MINUTE;

// La réunion qui vient de commencer, sinon la prochaine, sinon celle qui est encore en cours.
export function choisir(evenements, maintenant, avance, seulementVisio) {
    const possibles = evenements.filter(e =>
        !e.jour && e.fin > maintenant && e.debut < maintenant + HORIZON && (e.lien || !seulementVisio));
    const suivant = possibles.find(e => e.debut > maintenant);
    const enCours = possibles.filter(e => e.debut <= maintenant);
    const dernier = enCours.find(e => e.debut === enCours.at(-1).debut);
    if (!suivant)
        return dernier ?? null;
    const priorite = bientot(suivant, maintenant, avance) ? DEBUT_COURT : DEBUT;
    return dernier && maintenant - dernier.debut < priorite ? dernier : suivant;
}

// Assez proche, ou commencé : on peut le rejoindre.
export function bientot(evenement, maintenant, avance) {
    return evenement.debut - maintenant <= avance * MINUTE;
}

export function heure(date) {
    return locale(date).format('%H:%M');
}

// « 14:30 », ou « demain 08:30 »
export function debut(evenement, maintenant) {
    const ecart = joursEntre(maintenant, evenement.debut);
    return ecart === 1 ? `demain ${heure(evenement.debut)}` : heure(evenement.debut);
}

// « dans 12 min », « maintenant », « encore 20 min » ; vide si c'est dans plus d'une heure.
export function reste({debut: de, fin}, maintenant, toujours = false) {
    if (de > maintenant) {
        if (de - maintenant > HEURE && !toujours)
            return '';
        return `dans ${duree(de - maintenant)}`;
    }
    return maintenant - de < MINUTE ? 'maintenant' : `encore ${duree(fin - maintenant)}`;
}

export function nomDuJour(date, maintenant) {
    const ecart = joursEntre(maintenant, date);
    if (ecart <= 0)
        return 'Aujourd’hui';
    if (ecart === 1)
        return 'Demain';
    const nom = new Date(date).toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'});
    return nom[0].toUpperCase() + nom.slice(1);
}

function duree(ms) {
    const minutes = Math.ceil(ms / MINUTE);
    if (minutes < 60)
        return `${minutes} min`;
    const m = minutes % 60;
    return `${Math.floor(minutes / 60)} h${m ? ` ${String(m).padStart(2, '0')}` : ''}`;
}

function joursEntre(a, b) {
    const minuit = date => {
        const d = new Date(date);
        return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    };
    return Math.round((minuit(b) - minuit(a)) / (24 * HEURE));
}

function locale(date) {
    return GLib.DateTime.new_from_unix_local(Math.floor(date / 1000));
}
