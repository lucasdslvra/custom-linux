// Lit l'état de la batterie dans /sys.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

Gio._promisify(Gio.File.prototype, 'load_contents_async');

const BASE = '/sys/class/power_supply';
const decodeur = new TextDecoder();

export async function lire(chemin) {
    try {
        const [octets] = await Gio.File.new_for_path(chemin).load_contents_async(null);
        return decodeur.decode(octets).trim();
    } catch {
        return null;
    }
}

async function lireNombre(chemin) {
    const texte = await lire(chemin);
    return texte && Number.isFinite(Number(texte)) ? Number(texte) : null;
}

function nomsDesAlimentations() {
    const noms = [];
    try {
        const dossier = GLib.Dir.open(BASE, 0);
        for (let nom = dossier.read_name(); nom !== null; nom = dossier.read_name())
            noms.push(nom);
        dossier.close();
    } catch {
        // Pas de batterie sur ce PC.
    }
    return noms.sort();
}

// Première batterie du PC, ou null. Un seuil vaut null si le PC ne sait pas le régler.
export async function lireBatterie() {
    for (const nom of nomsDesAlimentations()) {
        const dossier = `${BASE}/${nom}`;
        // eslint-disable-next-line no-await-in-loop
        const [type, uevent, debut, fin] = await Promise.all([
            lire(`${dossier}/type`), lire(`${dossier}/uevent`),
            lireNombre(`${dossier}/charge_control_start_threshold`),
            lireNombre(`${dossier}/charge_control_end_threshold`),
        ]);
        // Les souris et casques sans fil ont aussi une batterie, avec « Device » comme portée.
        if (type === 'Battery' && uevent && !/^POWER_SUPPLY_SCOPE=Device$/m.test(uevent))
            return {nom, debut, fin, ...analyser(uevent)};
    }
    return null;
}

function analyser(uevent) {
    const v = Object.fromEntries(uevent.split('\n').map(ligne => {
        const [cle, ...reste] = ligne.split('=');
        return [cle.replace('POWER_SUPPLY_', '').toLowerCase(), reste.join('=')];
    }));
    const n = cle => v[cle] ? Number(v[cle]) / 1e6 : null;
    // Selon le modèle, la batterie compte en énergie (Wh) ou en charge (Ah).
    const volts = n('voltage_now') ?? 0;
    const wh = cle => n(`energy_${cle}`)
        ?? (n(`charge_${cle}`) === null ? null : n(`charge_${cle}`) * (n('voltage_min_design') ?? volts));
    const [pleine, neuve] = [wh('full'), wh('full_design')];
    return {
        etat: v.status,
        niveau: Number(v.capacity ?? 0),
        watts: Math.abs(n('power_now') ?? (n('current_now') ?? 0) * volts),
        reste: wh('now'),
        pleine,
        neuve,
        // Une batterie récente dépasse parfois sa capacité annoncée.
        usure: pleine && neuve ? Math.max(0, 100 - 100 * pleine / neuve) : null,
        cycles: Number(v.cycle_count) || null,
    };
}
