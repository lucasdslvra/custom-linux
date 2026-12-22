// Les ports TCP ouverts, regroupés par programme.
import {executer, lire} from './commandes.js';
import {ageDe, debutDe, identifier, parentDe} from './programmes.js';

// Quand Linux cache le nom d'un programme du système, son port le trahit souvent.
const CONNUS = {
    22: 'SSH', 25: 'Courrier', 53: 'DNS', 80: 'Serveur web', 139: 'Partage de fichiers', 443: 'Serveur web',
    445: 'Partage de fichiers', 631: 'Impression', 3306: 'MySQL', 3389: 'Bureau à distance', 5355: 'Noms du réseau local',
    5432: 'PostgreSQL', 6379: 'Redis', 9090: 'Cockpit', 27017: 'MongoDB',
};
const SANS_PAGE = new Set([
    22, 25, 53, 1025, 1433, 2181, 3306, 5432, 5672, 6379, 9092, 9229, 11211, 27017,
]);
// Programmes qui ouvrent les ports à la place des conteneurs.
const RELAIS = /^(rootlessport|rootlessport-c|pasta|pasta\.avx2|slirp4netns|docker-proxy|conmon|rootlesskit)$/;
const LOCALE = /^(127\.|\[::1\]|\[::ffff:127\.)/;

export const aUnePage = port => !SANS_PAGE.has(port);

export function adresseWeb(adresse, port) {
    const partout = !adresse || ['*', '0.0.0.0', '[::]', '::'].includes(adresse);
    return `http://${partout || LOCALE.test(adresse) ? 'localhost' : adresse}:${port}`;
}

// Empreinte des ports ouverts. Presque gratuite : ss n'est lancé que si elle change.
export async function empreinte() {
    const tables = await Promise.all([lire('/proc/net/tcp'), lire('/proc/net/tcp6')]);
    return tables.flatMap(t => (t ?? '').split('\n').slice(1))
        .map(l => l.trim().split(/\s+/)).filter(c => c[3] === '0A').map(c => `${c[1]}/${c[9]}`).sort().join(' ');
}

function decouper(ligne) {
    const [, , , local] = ligne.split(/\s+/);
    const coupe = local.lastIndexOf(':');
    return {
        adresse: local.slice(0, coupe).replace(/%[^\]]*/, ''),
        port: Number(local.slice(coupe + 1)),
        processus: [...ligne.matchAll(/\("([^"]*)",pid=(\d+)/g)].map(m => ({nom: m[1], pid: Number(m[2])})),
        groupe: ligne.match(/ cgroup:(\S+)/)?.[1] ?? '',
    };
}

// Un serveur et ses enfants partagent souvent le port : on garde le plus ancien parent.
async function principal(processus) {
    const pids = new Set(processus.map(p => p.pid));
    if (pids.size < 2)
        return processus[0] ?? null;
    for (const p of processus) {
        // eslint-disable-next-line no-await-in-loop
        if (!pids.has(await parentDe(p.pid)))
            return p;
    }
    return processus[0];
}

function nomSysteme(groupe, port) {
    const unite = groupe.split('/').find(x => /\.(service|socket)$/.test(x) && !x.startsWith('user@'));
    return CONNUS[port] ?? unite?.replace(/\.(service|socket)$/, '').replace(/@.*$/, '') ?? 'Programme du système';
}

// Renvoie {programmes, erreur}. Chaque programme :
//   {id, dev, titre, outil, web, ports, reseau, age, pid, debut, arretable, relais}
export async function lirePorts() {
    const {ok, sortie, erreur} = await executer(['ss', '-HltnpO', '--cgroup']);
    if (!ok)
        return {programmes: [], erreur};

    const groupes = new Map();
    for (const ligne of sortie.split('\n').filter(l => l.trim())) {
        const {adresse, port, processus, groupe} = decouper(ligne);
        // eslint-disable-next-line no-await-in-loop
        const p = await principal(processus);
        const nom = p?.nom ?? nomSysteme(groupe, port);
        const id = p ? `pid:${p.pid}` : `systeme:${nom}`;
        if (!groupes.has(id))
            groupes.set(id, {id, nom, pid: p?.pid ?? null, groupe, ports: new Map(), reseau: false});
        const g = groupes.get(id);
        if (!g.ports.has(port))
            g.ports.set(port, adresse);
        g.reseau ||= !LOCALE.test(adresse);
    }

    const programmes = await Promise.all([...groupes.values()].map(async g => {
        const infos = g.pid
            ? await identifier(g.pid, g.nom)
            : {dev: false, titre: g.nom, outil: null, web: false, debut: null};
        if (!infos)
            return null;
        return {
            ...infos,
            // L'heure de départ évite de confondre deux programmes qui ont eu le même numéro.
            id: g.pid ? `${g.id}:${infos.debut}` : g.id,
            pid: g.pid,
            age: g.pid ? await ageDe(infos.debut) : null,
            ports: [...g.ports].map(([port, adresse]) => ({port, adresse})).sort((a, b) => a.port - b.port),
            reseau: g.reseau,
            relais: !g.pid || RELAIS.test(g.nom),
            // Arrêter une pièce de GNOME fermerait la session.
            arretable: !!g.pid && !g.groupe.includes('/session.slice/') && !/^(gnome-|systemd)/.test(g.nom),
        };
    }));
    return {
        programmes: programmes.filter(p => p).sort((a, b) => a.ports[0].port - b.ports[0].port),
        erreur: null,
    };
}

// force : ne laisse pas au programme le temps de se fermer proprement.
export async function arreterProgramme({pid, debut}, force) {
    // Le numéro a pu être repris par un autre programme depuis la dernière lecture.
    if (await debutDe(pid) !== debut)
        return {ok: true};
    return executer(['kill', force ? '-KILL' : '-TERM', `${pid}`]);
}
