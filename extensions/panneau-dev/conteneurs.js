// Les conteneurs Podman et Docker, lus avec leurs propres commandes.
import GLib from 'gi://GLib';

import {duree, executer, lien} from './commandes.js';

const UNITES = {second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2592000, year: 31536000};

// « docker.io/library/postgres:17 » donne « postgres:17 ».
const imageCourte = image => (image ?? '').replace(/@sha256:.*$/, '')
    .replace(/^(docker\.io\/library|docker\.io|localhost)\//, '').replace(/^sha256:/, '').replace(/^([0-9a-f]{12})[0-9a-f]+$/, '$1');

// Docker ne donne la durée qu'en anglais : « Up 3 hours », « Up About a minute ».
function dureeDocker(statut) {
    const [, nombre, unite] = statut?.match(/^Up (?:About )?(\d+|an?|Less than a) (second|minute|hour|day|week|month|year)/) ?? [];
    return unite ? duree((nombre.startsWith('Less') ? 0 : parseInt(nombre) || 1) * UNITES[unite]) : null;
}

const unique = ports => [...new Map(ports.map(p => [p.port, p])).values()].sort((a, b) => a.port - b.port);

function depuisPodman(c) {
    const actif = c.State === 'running';
    return {
        id: c.Id,
        nom: c.Names?.[0] ?? c.Id.slice(0, 12),
        image: imageCourte(c.Image),
        etat: c.State,
        duree: actif && c.StartedAt > 0 ? duree(Date.now() / 1000 - c.StartedAt) : null,
        projet: c.Labels?.['com.docker.compose.project'] ?? c.PodName ?? '',
        malade: /unhealthy/.test(c.Status ?? ''),
        ports: unique((c.Ports ?? []).filter(p => p.host_port && (p.protocol ?? 'tcp').includes('tcp'))
            .flatMap(p => Array.from({length: Math.min(p.range || 1, 20)}, (_, i) => ({
                port: p.host_port + i, dedans: p.container_port + i, adresse: p.host_ip,
            })))),
    };
}

function depuisDocker(c) {
    const ports = [];
    for (const morceau of (c.Ports ?? '').split(', ')) {
        const m = morceau.match(/^(?:(.*):)?(\d+)(?:-(\d+))?->(\d+)(?:-\d+)?\/tcp$/);
        if (!m)
            continue;
        const [premier, dernier, dedans] = [Number(m[2]), Number(m[3] ?? m[2]), Number(m[4])];
        for (let i = 0; i <= Math.min(dernier - premier, 19); i++)
            ports.push({port: premier + i, dedans: dedans + i, adresse: m[1]});
    }
    return {
        id: c.ID,
        nom: c.Names.split(',')[0],
        image: imageCourte(c.Image),
        etat: c.State,
        duree: c.State === 'running' ? dureeDocker(c.Status) : null,
        projet: c.Labels?.match(/(?:^|,)com\.docker\.compose\.project=([^,]*)/)?.[1] ?? '',
        malade: /\(unhealthy\)/.test(c.Status ?? ''),
        ports: unique(ports),
    };
}

const MOTEURS = [
    {
        commande: 'podman', nom: 'Podman',
        decoder: sortie => (JSON.parse(sortie || '[]') ?? []).filter(c => !c.IsInfra).map(depuisPodman),
    },
    {
        commande: 'docker', nom: 'Docker',
        decoder: sortie => sortie.split('\n').filter(l => l.trim()).map(l => depuisDocker(JSON.parse(l))),
    },
];

// Le paquet podman-docker de Fedora installe une commande docker qui lance Podman : même liste deux fois.
async function estPodmanDeguise(chemin) {
    if (lien(chemin)?.endsWith('podman'))
        return true;
    const debut = await executer(['head', '-c', '2000', chemin]);
    return debut.sortie.startsWith('#!') && debut.sortie.includes('podman');
}

// Interroger Docker suffit à le démarrer quand il attend derrière docker.socket : on regarde avant.
async function dockerDort() {
    if (GLib.getenv('DOCKER_HOST'))
        return false;
    const {sortie} = await executer(['systemctl', 'is-active', 'docker.service', 'docker.socket']);
    const [service, prise] = sortie.trim().split('\n');
    return service !== 'active' && service !== 'activating' && prise === 'active';
}

function expliquer(moteur, erreur) {
    if (/permission denied/i.test(erreur) && moteur.commande === 'docker')
        return 'Docker refuse l’accès : ton compte n’est pas dans le groupe docker.';
    if (/cannot connect|failed to connect|connection refused|is the docker daemon running/i.test(erreur))
        return `${moteur.nom} est arrêté.`;
    return `${moteur.nom} : ${erreur.split('\n').at(-1).slice(0, 160) || 'erreur inconnue'}`;
}

export async function trouverMoteurs() {
    const trouves = await Promise.all(MOTEURS.map(async m => {
        const chemin = GLib.find_program_in_path(m.commande);
        return chemin && !(m.commande === 'docker' && await estPodmanDeguise(chemin)) ? m : null;
    }));
    return trouves.filter(m => m);
}

// Renvoie {conteneurs, message}. message explique pourquoi la liste manque.
export async function lireConteneurs(moteur) {
    if (moteur.commande === 'docker' && await dockerDort())
        return {conteneurs: [], message: 'Docker est arrêté.'};
    const {ok, sortie, erreur} = await executer([moteur.commande, 'ps', '--all', '--no-trunc', '--format', 'json']);
    if (!ok)
        return {conteneurs: [], message: expliquer(moteur, erreur)};
    try {
        const conteneurs = moteur.decoder(sortie).map(c => ({...c, moteur, cle: `${moteur.commande}:${c.id}`}));
        return {conteneurs, message: null};
    } catch (e) {
        return {conteneurs: [], message: `${moteur.nom} : réponse illisible (${e.message})`};
    }
}

// Un conteneur a 10 secondes pour s'arrêter proprement, d'où le délai plus long.
export const commander = (conteneur, action) => executer([conteneur.moteur.commande, action, conteneur.id], 60);
