// Reconnaît ce qui ressemble à un mot de passe ou à une clé d'accès.

// Marque posée par KeePassXC, Bitwarden, Firefox… quand ils copient un mot de passe.
const MARQUE = 'x-kde-passwordmanagerhint';

const CLES = [
    /-----BEGIN [A-Z ]*PRIVATE KEY/,
    /^(gh[opusr]_|github_pat_|glpat-|sk-|sk_live_|rk_live_|xox[abeoprs]-|AKIA|AIza|npm_|hf_)[\w-]{12,}$/,
    /^eyJ[\w-]+\.[\w-]+\.[\w-]*$/,
];

export function estMarqueSecret(types) {
    return types.some(t => t.toLowerCase() === MARQUE);
}

export function ressembleAUnSecret(texte) {
    const t = texte.trim();
    if (CLES.some(cle => cle.test(t)))
        return true;
    if (t.length < 8 || t.length > 128 || /\s/.test(t))
        return false;
    // Adresses web, e-mails et chemins.
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t) || /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(t) || /^[~.]{0,2}\//.test(t))
        return false;
    // Identifiants, dates, appels de fonction, et tout ce qui contient un vrai mot.
    if (/^[0-9a-f-]+$/i.test(t) || /^[\dTZ:.+-]+$/.test(t) || /\w\(.*\)/.test(t) || /\p{Ll}{5}/u.test(t))
        return false;

    const genres = [...t].map(c => /\p{Ll}/u.test(c) ? 'a' : /\p{Lu}/u.test(c) ? 'A' : /\d/.test(c) ? '0' : '#');
    if (new Set(genres).size < 3 || !/[\d!@#$%^&*?+=~]/.test(t))
        return false;
    // Un mot de passe généré mélange les genres sans arrêt, un nom ou du code les regroupe.
    const changements = genres.filter((g, i) => i && g !== genres[i - 1]).length;
    return changements / (genres.length - 1) >= 0.35;
}
