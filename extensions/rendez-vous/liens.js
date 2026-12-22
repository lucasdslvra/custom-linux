// Trouve le lien de la réunion dans un rendez-vous.

// Nom affiché, adresse du site, début du chemin. Un « . » devant l'adresse accepte ses sous-domaines.
const SERVICES = [
    ['Google Meet', 'meet.google.com', /^\/[a-z]/i],
    ['Teams', 'teams.microsoft.com', /^\/(l\/meetup-join|meet)\//i],
    ['Teams', 'teams.cloud.microsoft', /^\/(l\/meetup-join|meet)\//i],
    ['Teams', 'teams.live.com', /^\/meet\//i],
    ['Zoom', '.zoom.us', /^\/(j|my|w|s|wc)\//i],
    ['Zoom', '.zoom.com', /^\/(j|my|w|s|wc)\//i],
    ['Webex', '.webex.com', /^\/(meet|join|[^/]+\/(j\.php|e\.php|meet|join)|wbxmjs|webappng)/i],
    ['Whereby', '.whereby.com', /^\/[^/]/],
    ['Jitsi', 'meet.jit.si', /^\/[^/]/],
    ['Discord', 'discord.gg', /^\/[^/]/],
    ['Discord', 'discord.com', /^\/(invite|channels|events)\//i],
    ['Slack', 'app.slack.com', /^\/huddle\//i],
    ['FaceTime', 'facetime.apple.com', /^\/join/i],
    ['GoTo', 'meet.goto.com', /^\/[^/]/],
    ['Visio', 'visio.numerique.gouv.fr', /^\/[^/]/],
    ['Webinaire', 'webinaire.numerique.gouv.fr', /^\/[^/]/],
];

// Certaines messageries remplacent les liens par un lien de contrôle qui contient le vrai.
const ENVELOPPES = [
    ['.safelinks.protection.outlook.com', 'url'],
    ['www.google.com', 'q'],
];

// champs : textes à fouiller, du plus sûr au moins sûr. lieu : le champ « lieu » du rendez-vous,
// où n'importe quel lien est pris pour celui de la réunion.
export function trouverLien(champs, lieu, lire) {
    for (const champ of champs) {
        for (const lien of liensDe(champ, lire)) {
            const service = SERVICES.find(([, site, chemin]) =>
                correspond(lien.hote, site) && chemin.test(lien.chemin));
            if (service)
                return {lien: lien.adresse, service: service[0]};
        }
    }
    const [autre] = liensDe(lieu, lire);
    return autre ? {lien: autre.adresse, service: autre.hote} : {lien: null, service: null};
}

function* liensDe(texte, lire) {
    // Les descriptions de Google et d'Outlook sont parfois en HTML.
    const propre = (texte ?? '').replaceAll('&amp;', '&');
    for (const [brut] of propre.matchAll(/https:\/\/[^\s<>"'\\^`{|}]+/gi)) {
        const lien = lire(brut.replace(/[.,;:!?)\]]+$/, ''));
        if (!lien)
            continue;
        const enveloppe = ENVELOPPES.find(([site]) => correspond(lien.hote, site));
        const contenu = enveloppe && lien.parametre(enveloppe[1]);
        const vrai = contenu?.startsWith('https://') ? lire(contenu) : null;
        yield vrai ?? lien;
    }
}

function correspond(hote, site) {
    return site.startsWith('.') ? hote === site.slice(1) || hote.endsWith(site) : hote === site;
}
