// Reconnaît le programme derrière un port : quel outil, quel projet, depuis quand.
import GLib from 'gi://GLib';

import {lien, lire} from './commandes.js';

// Mot trouvé dans la commande, puis nom affiché. L'ordre compte : le premier trouvé gagne.
const OUTILS = [
    ['storybook', 'Storybook'], ['next', 'Next.js'], ['next-server', 'Next.js'], ['nuxt', 'Nuxt'], ['nuxi', 'Nuxt'],
    ['astro', 'Astro'], ['ng', 'Angular'], ['gatsby', 'Gatsby'], ['expo', 'Expo'], ['react-scripts', 'React'],
    ['remix', 'Remix'], ['react-router', 'React Router'], ['vite', 'Vite'], ['webpack', 'Webpack'],
    ['webpack-dev-server', 'Webpack'], ['parcel', 'Parcel'], ['wrangler', 'Wrangler'], ['http-server', 'http-server'],
    ['serve', 'serve'], ['json-server', 'json-server'], ['manage', 'Django'], ['uvicorn', 'Uvicorn'],
    ['fastapi', 'FastAPI'], ['gunicorn', 'Gunicorn'], ['flask', 'Flask'], ['streamlit', 'Streamlit'],
    ['jupyter-lab', 'Jupyter'], ['jupyter-notebook', 'Jupyter'], ['jupyter', 'Jupyter'], ['http.server', 'Python'],
    ['artisan', 'Laravel'], ['symfony', 'Symfony'], ['rails', 'Rails'], ['puma', 'Puma'], ['jekyll', 'Jekyll'],
    ['hugo', 'Hugo'], ['nginx', 'nginx'], ['caddy', 'Caddy'], ['httpd', 'Apache'], ['ollama', 'Ollama'],
];
const BASES = [
    ['postgres', 'PostgreSQL'], ['mysqld', 'MySQL'], ['mariadbd', 'MariaDB'], ['redis-server', 'Redis'],
    ['valkey-server', 'Valkey'], ['mongod', 'MongoDB'], ['memcached', 'Memcached'],
];
const LANGAGES = [
    [/^node(js)?$/, 'Node.js'], [/^bun$/, 'Bun'], [/^deno$/, 'Deno'], [/^python[\d.]*$/, 'Python'],
    [/^php(-cgi|-fpm)?[\d.]*$/, 'PHP'], [/^ruby[\d.]*$/, 'Ruby'], [/^java$/, 'Java'], [/^dotnet$/, '.NET'],
    [/^beam\.smp$/, 'Elixir'],
];

// Les éditeurs lancent aussi Node ou Python pour eux-mêmes : ce ne sont pas des serveurs de dev.
const EDITEURS = /\/\.(vscode|vscode-oss|vscode-server|cursor|windsurf)\/|\/(JetBrains|zed|Zed|Code|VSCodium)\/|\/resources\/app\//;
const SYSTEME = /^\/(usr|opt|app|snap|nix|var\/lib)\//;

const REPERES = [
    'package.json', 'deno.json', 'pyproject.toml', 'manage.py', 'requirements.txt', 'composer.json', 'Gemfile',
    'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'mix.exs', '.git',
];

const nomDe = chemin => GLib.path_get_basename(chemin);
const existe = chemin => GLib.file_test(chemin, GLib.FileTest.EXISTS);

// « node /projet/node_modules/.bin/vite --port 80 » donne node, vite.
function motsDe(args) {
    const mots = new Set();
    for (const arg of args.slice(0, 4)) {
        // Certains programmes réécrivent leur nom : « next-server (v15.1) », « nginx: master process ».
        const premier = arg.split(' ')[0].replace(/:$/, '');
        if (!premier)
            continue;
        mots.add(nomDe(premier).replace(/\.(js|mjs|cjs|ts|py)$/, ''));
        const paquet = premier.match(/.*\/node_modules\/((?:@[^/]+\/)?[^/.][^/]*)\//)?.[1];
        if (paquet)
            mots.add(paquet);
    }
    return mots;
}

// Le dossier du projet le plus proche, sans remonter jusqu'au dossier personnel.
function projetDe(dossier) {
    const maison = GLib.get_home_dir();
    for (let d = dossier; d && d !== '/' && d !== maison; d = GLib.path_get_dirname(d)) {
        if (REPERES.some(r => existe(`${d}/${r}`)))
            return d;
    }
    return null;
}

// Champs après le nom du programme, qui peut contenir des espaces et des parenthèses.
async function etatDe(pid) {
    const stat = await lire(`/proc/${pid}/stat`);
    const champs = stat?.slice(stat.lastIndexOf(')') + 2).split(' ');
    return champs ? {etat: champs[0], parent: Number(champs[1]), debut: Number(champs[19])} : null;
}

// Heure de départ du processus : avec le pid, elle le désigne sans erreur possible.
export async function debutDe(pid) {
    const e = await etatDe(pid);
    return e && e.etat !== 'Z' ? e.debut : null;
}

export async function parentDe(pid) {
    return (await etatDe(pid))?.parent ?? null;
}

// Secondes depuis le départ (Linux compte 100 tops par seconde).
export async function ageDe(debut) {
    const secondes = parseFloat(await lire('/proc/uptime') ?? '0');
    return Math.max(0, secondes - debut / 100);
}

// Renvoie {dev, titre, outil, web, debut} ou null si le processus est déjà parti.
export async function identifier(pid, nomCourt) {
    const [debut, commande] = await Promise.all([debutDe(pid), lire(`/proc/${pid}/cmdline`)]);
    if (debut === null)
        return null;
    const args = (commande ?? '').split('\0').filter(a => a);
    const exe = (lien(`/proc/${pid}/exe`) ?? '').replace(/ \(deleted\)$/, '');
    const dossier = lien(`/proc/${pid}/cwd`);
    const mots = motsDe(args);
    const projet = projetDe(dossier);

    const base = BASES.find(([mot]) => mots.has(mot) || nomDe(exe) === mot)?.[1];
    const outil = OUTILS.find(([mot]) => mots.has(mot))?.[1];
    const langage = LANGAGES.find(([motif]) => motif.test(nomDe(exe)) || [...mots].some(m => motif.test(m)))?.[1];
    // Un script livré avec le système, comme /usr/bin/python3 /usr/bin/outil, n'est pas un projet.
    const scriptSysteme = !projet && SYSTEME.test(args[1] ?? '');
    // Un programme compilé dans un projet : Go, Rust, C…
    const compile = projet && exe && !SYSTEME.test(exe) && !exe.includes('/.');

    const dev = !EDITEURS.test(`${exe} ${args.slice(0, 3).join(' ')}`) &&
        !!(base || outil || (langage && !scriptSysteme) || compile);
    if (!dev)
        return {dev, titre: nomCourt, outil: null, web: false, debut};

    const nom = base ?? outil ?? langage ?? nomDe(exe);
    const racine = projet ?? (dossier && dossier !== '/' && dossier !== GLib.get_home_dir() ? dossier : null);
    return {
        dev, debut, web: !base,
        titre: base || !racine ? nom : nomDe(racine),
        outil: base || !racine || nom === nomDe(racine) ? null : nom,
    };
}
