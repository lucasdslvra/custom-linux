// Les composants du PC et la façon de lire chacun.
//
// lire(complet) renvoie ce qu'il faut afficher :
//   mesures  valeurs principales, qu'on peut aussi mettre dans la barre
//            {cle, nom, texte, court, alerte}
//   courbe   {format, max, series: [{nom, valeur}]}, max absent = échelle automatique
//   coeurs   charge de chaque cœur, en %
//   details  lignes [nom, valeur]
// complet est faux quand le panneau est fermé : on évite alors les lectures inutiles.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {
    debit, degres, duree, existe, frequence, lire, lireNombre, lister, memoire, nombre, pourcent, reel, taille,
} from './fichiers.js';

Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

const HISTORIQUE = 130; // secondes gardées pour la courbe

const maintenant = () => GLib.get_monotonic_time() / 1e6;

const mesure = {
    charge: (v, nom = 'Charge') => ({cle: 'charge', nom, texte: pourcent(v), genre: 'pourcent'}),
    temperature: (v, seuil) => ({
        cle: 'temperature', nom: 'Température', texte: degres(v), court: `${nombre(v)}°`,
        genre: 'degres', alerte: v >= seuil,
    }),
    debit: (cle, nom, v, fleche) => ({cle, nom, texte: debit(v), court: `${fleche} ${debit(v)}`, genre: 'debit'}),
};

class Composant {
    constructor(id, nom, icone, sousTitre, config) {
        Object.assign(this, {id, nom, icone, sousTitre, config});
        this.etat = null;
        this.historique = [];
        this._avant = new Map();
    }

    async actualiser(complet) {
        const etat = await this.lire(complet);
        etat.mesures = etat.mesures.filter(m => m);
        etat.details = (etat.details ?? []).filter(d => d && d[1] !== null);
        this.etat = etat;

        const t = maintenant();
        if (etat.courbe)
            this.historique.push({t, valeurs: etat.courbe.series.map(s => s.valeur)});
        while (this.historique.length && t - this.historique[0].t > HISTORIQUE)
            this.historique.shift();
    }

    // Vitesse d'un compteur qui ne fait que monter, par seconde. 0 à la première lecture.
    vitesse(cle, valeur) {
        if (valeur === null)
            return 0;
        const t = maintenant();
        const avant = this._avant.get(cle);
        this._avant.set(cle, {t, valeur});
        if (!avant || t - avant.t < 0.05 || valeur < avant.valeur)
            return 0;
        return (valeur - avant.valeur) / (t - avant.t);
    }
}

// ---------- Processeur ----------
class Processeur extends Composant {
    async lire(complet) {
        const [stat, milli, charge] = await Promise.all([
            lire('/proc/stat'), lireNombre(this.config.temperature), complet ? lire('/proc/loadavg') : null,
        ]);
        const charges = [];
        for (const ligne of (stat ?? '').split('\n')) {
            if (!ligne.startsWith('cpu'))
                break;
            const [nom, ...temps] = ligne.split(/\s+/);
            const t = temps.slice(0, 8).map(Number);
            const total = t.reduce((a, b) => a + b, 0);
            const repos = t[3] + t[4];
            const avant = this._avant.get(nom);
            this._avant.set(nom, {total, repos});
            const ecart = avant ? total - avant.total : 0;
            charges.push(ecart > 0 ? Math.min(100, Math.max(0, 100 * (1 - (repos - avant.repos) / ecart))) : 0);
        }
        const [totale = 0, ...coeurs] = charges;

        let moyenne = null;
        if (complet) {
            const f = (await Promise.all(this.config.frequences.map(lireNombre))).filter(v => v);
            if (f.length)
                moyenne = f.reduce((a, b) => a + b, 0) / f.length / 1000;
        }
        return {
            mesures: [
                mesure.charge(totale),
                milli !== null && mesure.temperature(milli / 1000, 90),
                moyenne !== null && {cle: 'frequence', nom: 'Fréquence', texte: frequence(moyenne), genre: 'debit'},
            ],
            courbe: {format: pourcent, max: 100, series: [{nom: 'Charge', valeur: totale}]},
            coeurs,
            details: [
                ['Cœurs', this.config.coeurs],
                ['Charge moyenne (1, 5, 15 min)', charge?.split(' ').slice(0, 3).join('   ').replaceAll('.', ',') ?? null],
            ],
        };
    }
}

async function trouverProcesseur(capteurs) {
    const info = await lire('/proc/cpuinfo') ?? '';
    const modele = info.match(/^model name\s*:\s*(.+)$/m)?.[1]
        .replace(/\((R|TM)\)/gi, '').replace(/ CPU| Processor|\s*@.*$|\s*with Radeon.*$/g, '').replace(/\s+/g, ' ');
    const logiques = (info.match(/^processor\s*:/gm) ?? []).length;
    const physiques = new Set([...info.matchAll(/^physical id\s*:\s*(\d+)[\s\S]*?^core id\s*:\s*(\d+)/gm)]
        .map(m => `${m[1]}-${m[2]}`)).size;

    const chercher = (noms, etiquettes) => {
        const c = capteurs.find(x => noms.includes(x.nom));
        return c?.temperatures.find(t => etiquettes.test(t.etiquette)) ??
            (noms[0] === 'thinkpad' ? undefined : c?.temperatures[0]);
    };
    let temperature = (chercher(['coretemp'], /^Package/) ??
        chercher(['k10temp', 'zenpower'], /^T(ctl|die)$/) ??
        chercher(['cpu_thermal'], /./) ??
        chercher(['thinkpad'], /^CPU$/))?.chemin ?? null;
    if (!temperature) {
        for (const zone of lister('/sys/class/thermal').filter(n => n.startsWith('thermal_zone'))) {
            // eslint-disable-next-line no-await-in-loop
            if (await lire(`/sys/class/thermal/${zone}/type`) === 'x86_pkg_temp')
                temperature = `/sys/class/thermal/${zone}/temp`;
        }
    }
    const cpu = '/sys/devices/system/cpu';
    const frequences = lister(cpu).filter(n => /^cpu\d+$/.test(n))
        .map(n => `${cpu}/${n}/cpufreq/scaling_cur_freq`).filter(existe);
    return new Processeur('processeur', 'Processeur', 'processeur', modele ?? '', {
        temperature, frequences,
        coeurs: physiques && physiques !== logiques ? `${physiques} (${logiques} threads)` : `${logiques}`,
    });
}

// ---------- Mémoire ----------
class Memoire extends Composant {
    async lire() {
        const v = {};
        for (const [, nom, ko] of (await lire('/proc/meminfo') ?? '').matchAll(/^(\w+):\s+(\d+)/gm))
            v[nom] = Number(ko) * 1024;
        const utilisee = v.MemTotal - v.MemAvailable;
        const echange = v.SwapTotal - v.SwapFree;
        const part = 100 * utilisee / v.MemTotal;
        this.sousTitre = memoire(v.MemTotal);
        return {
            mesures: [
                mesure.charge(part, 'Utilisation'),
                {cle: 'utilisee', nom: 'Utilisée', texte: memoire(utilisee), genre: 'debit'},
                {cle: 'disponible', nom: 'Disponible', texte: memoire(v.MemAvailable), genre: 'debit'},
            ],
            courbe: {format: pourcent, max: 100, series: [{nom: 'Utilisation', valeur: part}]},
            details: [
                ['Totale', memoire(v.MemTotal)],
                ['En cache', memoire(v.Cached + v.Buffers + (v.SReclaimable ?? 0))],
                ['Échange (swap)', v.SwapTotal ? `${memoire(echange)} sur ${memoire(v.SwapTotal)}` : 'Aucun'],
            ],
        };
    }
}

// ---------- Cartes graphiques ----------
class CarteGraphique extends Composant {
    async lire() {
        const {dossier} = this.config;
        // Interroger une carte endormie la réveillerait et viderait la batterie.
        if (await lire(`${dossier}/power/runtime_status`) === 'suspended')
            return {mesures: [], resume: 'En veille', details: [['État', 'En veille']]};
        const v = this.config.nvidia ? await this._nvidia() : await this._noyau();
        return {
            mesures: [
                v.charge !== null && mesure.charge(v.charge),
                v.temperature !== null && mesure.temperature(v.temperature, 90),
                v.vram !== null && {cle: 'memoire', nom: 'Mémoire', texte: memoire(v.vram), genre: 'debit'},
                v.frequence !== null && {cle: 'frequence', nom: 'Fréquence', texte: frequence(v.frequence), genre: 'debit'},
            ],
            courbe: v.charge !== null
                ? {format: pourcent, max: 100, series: [{nom: 'Charge', valeur: v.charge}]} : null,
            details: [
                v.vramTotale && ['Mémoire totale', memoire(v.vramTotale)],
                v.watts !== null && ['Consommation', `${nombre(v.watts, 1)} W`],
                this.config.partage && ['Température', 'Celle du processeur (même puce)'],
                !v.repond && ['État', 'Le pilote ne donne aucune mesure'],
            ],
        };
    }

    // Pilotes amdgpu, i915, xe et nouveau : tout est dans /sys.
    async _noyau() {
        const {dossier, carte, capteur} = this.config;
        const premier = async (...chemins) => {
            for (const c of chemins) {
                // eslint-disable-next-line no-await-in-loop
                const valeur = await lireNombre(c);
                if (valeur !== null)
                    return valeur;
            }
            return null;
        };
        const hw = capteur?.dossier ?? '/inexistant';
        const [occupation, repos, milli, vram, vramTotale, mhz, hz, microwatts] = await Promise.all([
            lireNombre(`${dossier}/gpu_busy_percent`),
            // Intel ne donne pas la charge, mais le temps passé au repos.
            premier(`${carte}/gt/gt0/rc6_residency_ms`, `${dossier}/tile0/gt0/gtidle/idle_residency_ms`,
                `${carte}/power/rc6_residency_ms`),
            lireNombre(capteur?.temperatures[0]?.chemin),
            lireNombre(`${dossier}/mem_info_vram_used`),
            lireNombre(`${dossier}/mem_info_vram_total`),
            premier(`${carte}/gt_act_freq_mhz`, `${dossier}/tile0/gt0/freq0/act_freq`),
            lireNombre(`${hw}/freq1_input`),
            premier(`${hw}/power1_average`, `${hw}/power1_input`),
        ]);
        let charge = occupation;
        if (charge === null && repos !== null) {
            const premiere = !this._avant.has('repos');
            const partRepos = this.vitesse('repos', repos) / 10;
            charge = premiere ? 0 : Math.min(100, Math.max(0, 100 - partRepos));
        }
        return {
            charge, vram, vramTotale,
            temperature: milli === null ? null : milli / 1000,
            frequence: mhz ?? (hz === null ? null : hz / 1e6),
            watts: microwatts === null ? null : microwatts / 1e6,
            repond: [charge, milli, vram, mhz, hz].some(x => x !== null),
        };
    }

    async _nvidia() {
        let champs = [];
        try {
            const p = Gio.Subprocess.new(['nvidia-smi', `--id=${this.config.pci}`,
                '--query-gpu=name,utilization.gpu,temperature.gpu,memory.used,memory.total,clocks.gr,power.draw',
                '--format=csv,noheader,nounits'], Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
            const [sortie] = await p.communicate_utf8_async(null, null);
            if (p.get_successful())
                champs = sortie.trim().split(', ');
        } catch {
            // nvidia-smi n'est pas installé.
        }
        const [charge, temperature, vram, vramTotale, mhz, watts] = Array.from({length: 6}, (_, i) => {
            const n = parseFloat(champs[i + 1]);
            return Number.isFinite(n) ? n : null;
        });
        if (champs[0])
            this.sousTitre = champs[0];
        return {
            charge, temperature, watts, frequence: mhz,
            vram: vram === null ? null : vram * 1048576,
            vramTotale: vramTotale === null ? null : vramTotale * 1048576,
            repond: champs.length > 1,
        };
    }
}

const MARQUES = {'0x8086': 'Intel', '0x1002': 'AMD', '0x10de': 'NVIDIA'};
let nomsPci = null;

// « Alder Lake-P GT2 [Iris Xe Graphics] » donne « Iris Xe Graphics ».
async function nomPci(fabricant, modele) {
    if (!nomsPci)
        nomsPci = lire('/usr/share/hwdata/pci.ids');
    const texte = await nomsPci ?? '';
    const debut = texte.indexOf(`\n${fabricant.slice(2)}  `);
    if (debut < 0)
        return null;
    const suite = texte.slice(debut + 1).search(/\n[0-9a-f]{4} {2}/);
    const bloc = suite < 0 ? texte.slice(debut) : texte.slice(debut, debut + 1 + suite);
    const nom = bloc.match(new RegExp(`\\n\\t${modele.slice(2)}  (.+)`))?.[1];
    return nom?.match(/\[(.+)\]/)?.[1] ?? nom ?? null;
}

async function trouverCartes(capteurs) {
    const cartes = await Promise.all(lister('/sys/class/drm').filter(n => /^card\d+$/.test(n)).map(async n => {
        const carte = `/sys/class/drm/${n}`;
        const dossier = reel(`${carte}/device`);
        const [fabricant, modele] = await Promise.all([lire(`${dossier}/vendor`), lire(`${dossier}/device`)]);
        if (!fabricant || !modele)
            return null;
        const pci = GLib.path_get_basename(dossier);
        const pilote = GLib.path_get_basename(reel(`${dossier}/driver`));
        const capteur = capteurs.find(c => c.appareil === dossier);
        const nom = await nomPci(fabricant, modele);
        const marque = MARQUES[fabricant] ?? '';
        return new CarteGraphique(`graphique:${pci}`, `GPU ${marque}`.trim(), 'carte-graphique',
            [marque, nom].filter(x => x).join(' '), {
                carte, dossier, pci, capteur, nvidia: pilote === 'nvidia',
                partage: fabricant === '0x8086' && !capteur?.temperatures.length,
            });
    }));
    return numeroter(cartes.filter(c => c));
}

// ---------- Disques ----------
class Disque extends Composant {
    async lire(complet) {
        const {bloc, capteur} = this.config;
        const [stat, milli, volumes] = await Promise.all([
            lire(`/sys/block/${bloc}/stat`),
            lireNombre(capteur?.temperatures[0]?.chemin),
            Promise.all(this.config.volumes.map(espace)),
        ]);
        // Dans ce fichier, un secteur fait toujours 512 octets.
        const s = stat?.split(/\s+/).map(Number);
        const lecture = this.vitesse('lecture', s ? s[2] * 512 : null);
        const ecriture = this.vitesse('ecriture', s ? s[6] * 512 : null);
        const lisibles = volumes.filter(v => v);
        const total = lisibles.reduce((a, v) => a + v.total, 0);
        const utilise = lisibles.reduce((a, v) => a + v.utilise, 0);
        return {
            mesures: [
                total > 0 && mesure.charge(100 * utilise / total, 'Espace utilisé'),
                milli !== null && mesure.temperature(milli / 1000, 75),
                mesure.debit('lecture', 'Lecture', lecture, 'L'),
                mesure.debit('ecriture', 'Écriture', ecriture, 'É'),
            ],
            courbe: {format: debit, series: [{nom: 'Lecture', valeur: lecture}, {nom: 'Écriture', valeur: ecriture}]},
            details: complet ? [
                ['Capacité', this.config.capacite],
                ...lisibles.map(v => [v.point, `${taille(v.utilise)} sur ${taille(v.total)}`]),
            ] : [],
        };
    }
}

async function espace(point) {
    try {
        const info = await Gio.File.new_for_path(point).query_filesystem_info_async(
            'filesystem::size,filesystem::free', GLib.PRIORITY_DEFAULT, null);
        const total = info.get_attribute_uint64('filesystem::size');
        const libre = info.get_attribute_uint64('filesystem::free');
        return total > 0 ? {point, total, utilise: total - libre} : null;
    } catch {
        return null;
    }
}

// Disques physiques sous une partition, un volume chiffré (LUKS) ou LVM.
function disquesDe(bloc) {
    const dossier = reel(`/sys/class/block/${bloc}`);
    const dessous = lister(`${dossier}/slaves`);
    if (dessous.length)
        return dessous.flatMap(disquesDe);
    return [existe(`${dossier}/partition`) ? GLib.path_get_basename(GLib.path_get_dirname(dossier)) : bloc];
}

async function trouverDisques(capteurs) {
    // Un volume btrfs est monté plusieurs fois (/ et /home) : on garde le chemin le plus court.
    const montages = new Map();
    for (const ligne of (await lire('/proc/self/mounts') ?? '').split('\n')) {
        const [source, brut, format] = ligne.split(' ');
        if (!source.startsWith('/dev/') || ['squashfs', 'iso9660', 'erofs'].includes(format))
            continue;
        const point = brut.replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
        const bloc = GLib.path_get_basename(reel(source));
        if (!montages.has(bloc) || point.length < montages.get(bloc).length)
            montages.set(bloc, point);
    }
    const volumes = new Map();
    for (const [bloc, point] of montages) {
        for (const disque of disquesDe(bloc))
            volumes.set(disque, [...volumes.get(disque) ?? [], point]);
    }

    const disques = await Promise.all(lister('/sys/block').filter(n => !/^(loop|zram|ram|dm-|md|sr|fd)/.test(n)).map(async bloc => {
        const base = `/sys/block/${bloc}`;
        const [secteurs, modele, rotatif, amovible] = await Promise.all([
            lireNombre(`${base}/size`), lire(`${base}/device/model`),
            lire(`${base}/queue/rotational`), lire(`${base}/removable`),
        ]);
        if (!secteurs)
            return null;
        const appareil = reel(`${base}/device`);
        const nom = amovible === '1' ? 'Clé USB' : rotatif === '1' ? 'Disque dur' : 'SSD';
        return new Disque(`disque:${bloc}`, nom, 'disque', modele ?? bloc, {
            bloc, capacite: taille(secteurs * 512),
            volumes: (volumes.get(bloc) ?? []).sort((a, b) => a.length - b.length),
            capteur: capteurs.find(c => c.appareil === appareil),
        });
    }));
    return numeroter(disques.filter(d => d));
}

// ---------- Réseau ----------
let clientNM = null;

// NetworkManager donne le nom du Wi-Fi, son signal et l'adresse IP.
async function networkManager() {
    try {
        const {default: NM} = await import('gi://NM');
        Gio._promisify(NM.Client, 'new_async');
        return await NM.Client.new_async(null);
    } catch {
        return null;
    }
}

export function oublierReseau() {
    clientNM = null;
    nomsPci = null;
}

class Reseau extends Composant {
    async lire(complet) {
        const [routes, compteurs, milli] = await Promise.all([
            lire('/proc/net/route'), lire('/proc/net/dev'), lireNombre(this.config.temperature),
        ]);
        const interfaces = new Map((compteurs ?? '').split('\n').slice(2).map(l => {
            const [nom, reste] = l.split(':');
            const c = reste.trim().split(/\s+/).map(Number);
            return [nom.trim(), {recu: c[0], envoye: c[8]}];
        }));
        // La route par défaut avec la plus petite métrique est celle qu'utilise le PC.
        const nom = (routes ?? '').split('\n').slice(1).map(l => l.split('\t'))
            .filter(r => r[1] === '00000000' && interfaces.has(r[0]))
            .sort((a, b) => Number(a[6]) - Number(b[6]))[0]?.[0] ?? null;
        const c = interfaces.get(nom) ?? {recu: 0, envoye: 0};
        const reception = this.vitesse(`recu ${nom}`, c.recu);
        const envoi = this.vitesse(`envoye ${nom}`, c.envoye);

        let nm = {};
        if (complet && nom) {
            clientNM ??= networkManager();
            const appareil = (await clientNM)?.get_device_by_iface(nom);
            const point = appareil?.active_access_point;
            const ssid = point?.ssid?.get_data();
            nm = {
                ip: appareil?.ip4_config?.get_addresses()[0]?.get_address(),
                wifi: ssid ? new TextDecoder().decode(ssid) : null,
                signal: point ? pourcent(point.strength) : null,
            };
        }
        if (!nom)
            this.sousTitre = 'Non connecté';
        else if (complet)
            this.sousTitre = nm.wifi ?? (existe(`/sys/class/net/${nom}/wireless`) ? 'Wi-Fi' : 'Connecté');
        return {
            mesures: [
                mesure.debit('reception', 'Réception', reception, '↓'),
                mesure.debit('envoi', 'Envoi', envoi, '↑'),
            ],
            courbe: {format: debit, series: [{nom: 'Réception', valeur: reception}, {nom: 'Envoi', valeur: envoi}]},
            resume: nom ? debit(reception) : 'Coupé',
            details: [
                ['Interface', nom],
                ['Signal Wi-Fi', nm.signal ?? null],
                ['Adresse IP', nm.ip ?? null],
                milli !== null && ['Température de la carte Wi-Fi', degres(milli / 1000)],
                nom && ['Reçu depuis le démarrage', taille(c.recu)],
                nom && ['Envoyé depuis le démarrage', taille(c.envoye)],
            ],
        };
    }
}

// ---------- Batteries ----------
const ETATS = {
    Charging: 'En charge', Discharging: 'Sur batterie', Full: 'Pleine', 'Not charging': 'Branchée, charge en pause',
};

class Batterie extends Composant {
    async lire() {
        const v = Object.fromEntries((await lire(`${this.config.dossier}/uevent`) ?? '').split('\n')
            .map(l => l.split('=')).map(([cle, valeur]) => [cle.replace('POWER_SUPPLY_', '').toLowerCase(), valeur]));
        const n = cle => v[cle] === undefined || v[cle] === '' ? null : Number(v[cle]) / 1e6;
        // Selon le modèle, la batterie compte en énergie (Wh) ou en charge (Ah).
        const volts = n('voltage_now') ?? 0;
        const wh = nom => n(`energy_${nom}`) ?? (n(`charge_${nom}`) === null
            ? null : n(`charge_${nom}`) * (n('voltage_min_design') ?? volts));
        const watts = Math.abs(n('power_now') ?? (n('current_now') ?? 0) * volts);
        const [reste, pleine, neuve] = [wh('now'), wh('full'), wh('full_design')];
        const niveau = Number(v.capacity ?? 0);
        let temps = null;
        if (watts > 0.5 && reste !== null) {
            if (v.status === 'Discharging')
                temps = ['Temps restant', duree(reste / watts)];
            else if (v.status === 'Charging' && pleine)
                temps = ['Pleine dans', duree(Math.max(0, pleine - reste) / watts)];
        }
        return {
            mesures: [
                {...mesure.charge(niveau, 'Niveau'), alerte: v.status === 'Discharging' && niveau <= 15},
                {
                    cle: 'puissance', nom: v.status === 'Charging' ? 'Puissance de charge' : 'Consommation',
                    texte: `${nombre(watts, 1)} W`, genre: 'debit',
                },
            ],
            courbe: {format: w => `${nombre(w, 1)} W`, series: [{nom: 'Puissance', valeur: watts}]},
            details: [
                ['État', ETATS[v.status] ?? 'Inconnu'],
                temps,
                neuve && pleine && ['Santé', `${pourcent(100 * pleine / neuve)} (${nombre(pleine, 1)} Wh sur ${nombre(neuve, 1)} Wh)`],
                Number(v.cycle_count) > 0 && ['Cycles de charge', v.cycle_count],
            ],
        };
    }
}

async function trouverBatteries() {
    const base = '/sys/class/power_supply';
    const batteries = await Promise.all(lister(base).map(async n => {
        const infos = await lire(`${base}/${n}/uevent`) ?? '';
        const type = await lire(`${base}/${n}/type`);
        // Les souris et casques sans fil ont aussi une batterie, avec « Device » comme portée.
        if (type !== 'Battery' || /^POWER_SUPPLY_SCOPE=Device$/m.test(infos))
            return null;
        const valeur = cle => infos.match(new RegExp(`^POWER_SUPPLY_${cle}=(.*)$`, 'm'))?.[1].trim();
        return new Batterie(`batterie:${n}`, 'Batterie', 'batterie',
            [valeur('MANUFACTURER'), valeur('MODEL_NAME')].filter(x => x).join(' '), {dossier: `${base}/${n}`});
    }));
    return numeroter(batteries.filter(b => b));
}

// ---------- Ventilateurs et autres capteurs ----------
const NOMS_CAPTEURS = {
    coretemp: 'Processeur', k10temp: 'Processeur', zenpower: 'Processeur', amdgpu: 'Carte graphique',
    nouveau: 'Carte graphique', nvme: 'SSD', drivetemp: 'Disque', acpitz: 'Carte mère', thinkpad: 'ThinkPad',
    spd5118: 'Mémoire', jc42: 'Mémoire', ucsi_source_psy: 'USB-C',
};

function nomCapteur(nom) {
    if (/^(iwlwifi|mt7|ath|rtw)/.test(nom))
        return 'Carte Wi-Fi';
    return nom.startsWith('pch') ? 'Chipset' : NOMS_CAPTEURS[nom] ?? nom;
}

class Capteurs extends Composant {
    async lire(complet) {
        const {capteurs, ventilateurs} = this.config;
        const tours = await Promise.all(ventilateurs.map(v => lireNombre(v.chemin)));
        const temperatures = complet ? await Promise.all(capteurs.flatMap(c => c.temperatures.map(async t => {
            const milli = await lireNombre(t.chemin);
            // 0 ou moins : prise du capteur vide.
            return milli > 0 ? [[nomCapteur(c.nom), t.etiquette].filter(x => x).join(' · '), degres(milli / 1000)] : null;
        }))) : [];
        const presents = ventilateurs.map((v, i) => ({...v, tours: tours[i]})).filter(v => v.tours !== null);
        return {
            mesures: presents.slice(0, 4).map((v, i) => ({
                cle: `ventilateur${i + 1}`, nom: v.nom, texte: `${nombre(v.tours)} tr/min`, genre: 'debit',
            })),
            courbe: presents.length ? {
                format: t => `${nombre(t)} tr/min`,
                series: presents.slice(0, 2).map(v => ({nom: v.nom, valeur: v.tours})),
            } : null,
            resume: presents.length ? `${nombre(Math.max(...presents.map(v => v.tours)))} tr/min` : '',
            details: temperatures,
        };
    }
}

// Toutes les puces de mesure connues du noyau, avec leurs températures et ventilateurs.
async function trouverCapteurs() {
    const base = '/sys/class/hwmon';
    return Promise.all(lister(base).map(async n => {
        const dossier = `${base}/${n}`;
        const fichiers = lister(dossier);
        const entrees = genre => Promise.all(fichiers.filter(f => new RegExp(`^${genre}\\d+_input$`).test(f)).map(async f => ({
            chemin: `${dossier}/${f}`,
            etiquette: await lire(`${dossier}/${f.replace('_input', '_label')}`) ?? '',
        })));
        return {
            dossier, nom: await lire(`${dossier}/name`) ?? '',
            appareil: existe(`${dossier}/device`) ? reel(`${dossier}/device`) : null,
            temperatures: await entrees('temp'), ventilateurs: await entrees('fan'),
        };
    }));
}

function numeroter(liste) {
    const compte = new Map();
    for (const c of liste) {
        const n = (compte.get(c.nom) ?? 0) + 1;
        compte.set(c.nom, n);
        if (n > 1)
            c.nom += ` ${n}`;
    }
    return liste;
}

// Liste des composants, dans l'ordre d'affichage.
export async function trouverComposants() {
    const capteurs = await trouverCapteurs();
    const [processeur, cartes, disques, batteries] = await Promise.all([
        trouverProcesseur(capteurs), trouverCartes(capteurs), trouverDisques(capteurs), trouverBatteries(),
    ]);
    const ventilateurs = capteurs.flatMap(c => c.ventilateurs);
    ventilateurs.forEach((v, i) => (v.nom = v.etiquette || `Ventilateur${ventilateurs.length > 1 ? ` ${i + 1}` : ''}`));
    const wifi = capteurs.find(c => nomCapteur(c.nom) === 'Carte Wi-Fi')?.temperatures[0]?.chemin ?? null;
    const liste = [
        processeur, ...cartes,
        new Memoire('memoire', 'Mémoire', 'memoire', '', {}),
        ...disques,
        new Reseau('reseau', 'Réseau', 'reseau', '', {temperature: wifi}),
        ...batteries,
    ];
    if (capteurs.some(c => c.temperatures.length || c.ventilateurs.length)) {
        liste.push(new Capteurs('capteurs', ventilateurs.length ? 'Ventilateurs' : 'Températures', 'ventilateur',
            'Et températures de tous les capteurs', {capteurs, ventilateurs}));
    }
    return liste;
}
