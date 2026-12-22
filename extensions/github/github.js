// Parle à GitHub avec la commande gh. C'est elle qui garde l'accès au compte :
// l'extension ne lit et n'enregistre jamais le jeton.
import GLib from 'gi://GLib';

import {executer} from './commandes.js';

const SITE = 'https://github.com';
const CONNEXION = 'gh auth login -h github.com -p https -w';
const RECENT = 30 * 24 * 3600 * 1000; // ms : au-delà, un dépôt sans envoi est ignoré
const PAGE = 50; // maximum accepté par GitHub pour les notifications

const TESTS = `statusCheckRollup { state contexts(first: 100) { totalCount nodes {
  __typename
  ... on CheckRun { name status conclusion detailsUrl }
  ... on StatusContext { context state targetUrl }
} } }`;
const PR = `nodes { ... on PullRequest {
  number title url isDraft updatedAt reviewDecision mergeable
  author { login } repository { nameWithOwner }
  commits(last: 1) { nodes { commit { oid ${TESTS} } } }
} }`;
export const REQUETE = `query {
  viewer {
    login
    repositories(first: 25, isFork: false, orderBy: {field: PUSHED_AT, direction: DESC}) { nodes {
      nameWithOwner url isArchived pushedAt
      defaultBranchRef { name target { ... on Commit { oid ${TESTS} } } }
    } }
  }
  miennes: search(type: ISSUE, first: 30, query: "is:pr is:open archived:false author:@me sort:updated-desc") { ${PR} }
  relire: search(type: ISSUE, first: 20, query: "is:pr is:open archived:false review-requested:@me sort:updated-desc") { ${PR} }
}`;

// Une erreur que le panneau sait expliquer. commande : ce qu'il faut taper pour la corriger.
export class Erreur extends Error {
    constructor(texte, {commande = null, reseau = false} = {}) {
        super(texte);
        this.commande = commande;
        this.reseau = reseau;
    }
}

async function gh(...arguments_) {
    if (!GLib.find_program_in_path('gh')) {
        throw new Erreur('L’outil gh de GitHub n’est pas installé. Tape cette commande dans un terminal :',
            {commande: `sudo dnf install gh && ${CONNEXION}`});
    }
    const {code, sortie, erreur} = await executer(['gh', 'api', '--hostname', 'github.com', ...arguments_],
        {GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1'});
    if (code === 0)
        return sortie;
    if (code === 4 || erreur.includes('HTTP 401')) {
        throw new Erreur('Ton compte GitHub n’est pas connecté. Tape cette commande dans un terminal :',
            {commande: CONNEXION});
    }
    if (/error connecting|dial tcp|no such host|timeout|ne répond pas/i.test(erreur))
        throw new Erreur('GitHub est injoignable.', {reseau: true});
    // Une organisation peut refuser l'accès à ses dépôts : le reste de la réponse est bon.
    if (sortie.includes('"viewer"'))
        return sortie;
    throw new Erreur(`GitHub a répondu : ${erreur.split('\n')[0] || `erreur ${code}`}`);
}

// Renvoie {login, prs, relire, branches}.
export async function lireDepots() {
    const {data} = JSON.parse(await gh('graphql', '-f', `query=${REQUETE}`));
    if (!data?.viewer)
        throw new Erreur('GitHub a envoyé une réponse vide.');
    const limite = Date.now() - RECENT;
    return {
        login: data.viewer.login,
        prs: listePR(data.miennes),
        relire: listePR(data.relire),
        branches: (data.viewer.repositories?.nodes ?? [])
            .filter(d => d?.defaultBranchRef?.target?.oid && !d.isArchived && Date.parse(d.pushedAt) > limite)
            .map(d => {
                const {name, target} = d.defaultBranchRef;
                return {
                    cle: `${d.nameWithOwner}@${name}`,
                    depot: d.nameWithOwner,
                    lieu: `branche ${name}`,
                    commit: target.oid,
                    pageTests: `${d.url}/commit/${target.oid}`,
                    tests: resumer(target.statusCheckRollup),
                };
            }),
    };
}

function listePR(recherche) {
    return (recherche?.nodes ?? []).filter(p => p?.url).map(p => {
        const commit = p.commits.nodes[0]?.commit;
        return {
            cle: p.url,
            depot: p.repository.nameWithOwner,
            lieu: `#${p.number} ${p.title}`,
            numero: p.number,
            titre: p.title,
            auteur: p.author?.login ?? null,
            url: p.url,
            brouillon: p.isDraft,
            avis: p.reviewDecision,
            conflit: p.mergeable === 'CONFLICTING',
            date: p.updatedAt,
            commit: commit?.oid,
            pageTests: `${p.url}/checks`,
            tests: resumer(commit?.statusCheckRollup),
        };
    });
}

const RATES = ['FAILURE', 'TIMED_OUT', 'STARTUP_FAILURE', 'ACTION_REQUIRED', 'ERROR'];

// Renvoie {etat: 'aucun' | 'ok' | 'cours' | 'echec', echecs: [{nom, url}]}.
export function resumer(rollup) {
    if (!rollup)
        return {etat: 'aucun', echecs: []};
    const echecs = new Map();
    let cours = false;
    for (const t of rollup.contexts.nodes) {
        const execution = t.__typename === 'CheckRun';
        const etat = execution ? t.conclusion : t.state;
        const nom = execution ? t.name : t.context;
        if (execution ? t.status !== 'COMPLETED' : ['PENDING', 'EXPECTED'].includes(etat))
            cours = true;
        else if (RATES.includes(etat) && !echecs.has(nom))
            echecs.set(nom, {nom, url: execution ? t.detailsUrl : t.targetUrl});
    }
    // Au-delà de 100 tests, celui qui échoue peut manquer dans la liste.
    if (!echecs.size && rollup.contexts.totalCount > rollup.contexts.nodes.length && RATES.includes(rollup.state))
        echecs.set('', {nom: 'Un test', url: null});
    return {etat: echecs.size ? 'echec' : cours ? 'cours' : 'ok', echecs: [...echecs.values()]};
}

// Renvoie {liste, complet} : les notifications non lues, les plus récentes d'abord.
export async function lireNotifications() {
    const recues = JSON.parse(await gh(`notifications?per_page=${PAGE}`));
    return {
        complet: recues.length < PAGE,
        liste: recues.map(n => ({
            id: n.id,
            titre: n.subject.title,
            type: n.subject.type,
            raison: n.reason,
            depot: n.repository.full_name,
            date: n.updated_at,
            url: pageDe(n),
        })),
    };
}

// L'API donne des adresses pour les programmes : on retrouve la page à ouvrir.
export function pageDe({subject, repository}) {
    const depot = `${SITE}/${repository.full_name}`;
    const [, genre, id] = subject.url?.match(/\/repos\/[^/]+\/[^/]+\/(\w+)\/([^/]+)$/) ?? [];
    const commentaire = subject.latest_comment_url?.match(/\/issues\/comments\/(\d+)$/)?.[1];
    const ancre = commentaire ? `#issuecomment-${commentaire}` : '';
    if (genre === 'pulls')
        return `${depot}/pull/${id}${ancre}`;
    if (genre === 'issues')
        return `${depot}/issues/${id}${ancre}`;
    if (genre === 'commits')
        return `${depot}/commit/${id}`;
    return {
        Release: `${depot}/releases`,
        Discussion: `${depot}/discussions`,
        CheckSuite: `${depot}/actions`,
        WorkflowRun: `${depot}/actions`,
        RepositoryVulnerabilityAlert: `${depot}/security/dependabot`,
        RepositoryDependabotAlertsThread: `${depot}/security/dependabot`,
        RepositoryInvitation: `${depot}/invitations`,
    }[subject.type] ?? depot;
}

export const marquerLue = id => gh('-X', 'PATCH', `notifications/threads/${id}`);

// Celles arrivées après la date restent non lues.
export const toutMarquerLu = date =>
    gh('-X', 'PUT', 'notifications', '-f', `last_read_at=${date}`, '-F', 'read=true');
