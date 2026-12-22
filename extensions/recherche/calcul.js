// Calcule ce qui est tapé, sans jamais l'exécuter comme du code.
const FONCTIONS = {
    sqrt: Math.sqrt, racine: Math.sqrt, abs: Math.abs, round: Math.round, arrondi: Math.round,
    sin: Math.sin, cos: Math.cos, tan: Math.tan, ln: Math.log, log: Math.log10, exp: Math.exp,
};
const CONSTANTES = {pi: Math.PI, π: Math.PI, e: Math.E};
const SYMBOLES = {'×': '*', '÷': '/', '−': '-', ':': '/', '²': '^2', '³': '^3', '√': 'sqrt', '**': '^'};
// « 1 250 000 » : les espaces entre groupes de trois chiffres font partie du nombre.
const MORCEAU = /\s*(?:(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?![\d])(?:[.,]\d+)?|\d+(?:[.,]\d+)?|[.,]\d+)|([a-zπ]+)|([-+*/^%()]))/y;
const DATE = /^\d{4}-\d{1,2}(-\d{1,2})?$|^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/;

// Renvoie {affiche, copie}, ou null si le texte n'est pas un calcul.
export function calculer(saisie) {
    let texte = saisie.trim().toLowerCase().replace(/=$/, '').trim();
    if (!texte || texte.length > 200 || DATE.test(texte))
        return null;
    texte = texte.replace(/\*\*|[×÷−:²³√]/g, s => SYMBOLES[s])
        .replace(/(\d)\s*x\s*(?=[\d(.,])/g, '$1*')
        .replace(/%\s*(de|du|of)\s/g, '%*');
    const morceaux = decouper(texte);
    if (!morceaux || !estUnCalcul(morceaux))
        return null;
    const valeur = new Lecture(morceaux).resultat();
    if (valeur === null || !Number.isFinite(valeur))
        return null;
    const point = /\d\.\d/.test(saisie) && !saisie.includes(',');
    return {affiche: afficher(valeur), copie: copier(valeur, point)};
}

function decouper(texte) {
    const morceaux = [];
    MORCEAU.lastIndex = 0;
    while (MORCEAU.lastIndex < texte.length) {
        const m = MORCEAU.exec(texte);
        if (!m)
            return null;
        if (m[1])
            morceaux.push(Number(m[1].replace(/\s/g, '').replace(',', '.')));
        else
            morceaux.push(m[2] ?? m[3]);
    }
    return morceaux;
}

// Un nombre seul, ou une appli qui s'appelle « log », n'est pas un calcul.
function estUnCalcul(morceaux) {
    if (morceaux.length === 1)
        return ['pi', 'π'].includes(morceaux[0]);
    const valeurs = morceaux.filter(m => typeof m === 'number' || m in CONSTANTES).length;
    const [premier, second] = morceaux;
    if (valeurs === 1 && morceaux.length === 2 && ['-', '+'].includes(premier) && typeof second === 'number')
        return false;
    return valeurs > 0;
}

// Du moins au plus prioritaire : + et -, * et /, signe, puissance, pourcentage.
class Lecture {
    constructor(morceaux) {
        this._morceaux = morceaux;
        this._rang = 0;
        this._profondeur = 0;
    }

    resultat() {
        try {
            const valeur = this._somme();
            return this._rang === this._morceaux.length ? valeur.n : null;
        } catch (e) {
            if (e instanceof SyntaxError)
                return null;
            throw e;
        }
    }

    _prendre(...attendus) {
        const m = this._morceaux[this._rang];
        if (!attendus.includes(m))
            return null;
        this._rang++;
        return m;
    }

    // « 150 + 20 % » ajoute 20 % de 150, comme une calculatrice.
    _somme() {
        let gauche = this._produit();
        for (let signe; (signe = this._prendre('+', '-'));) {
            const droite = this._produit();
            const n = droite.pourcent ? gauche.n * droite.n : droite.n;
            gauche = {n: signe === '+' ? gauche.n + n : gauche.n - n};
        }
        return gauche;
    }

    _produit() {
        let gauche = this._signe();
        for (;;) {
            const signe = this._prendre('*', '/');
            const suivant = this._morceaux[this._rang];
            // « 2(3+4) » et « 2pi » : la multiplication est sous-entendue. Pas avec e : « 2e » est un rang.
            if (!signe && !(suivant === '(' || suivant in FONCTIONS || ['pi', 'π'].includes(suivant)))
                return gauche;
            const droite = this._signe();
            gauche = {n: signe === '/' ? gauche.n / droite.n : gauche.n * droite.n};
        }
    }

    _signe() {
        const signe = this._prendre('-', '+');
        if (!signe)
            return this._puissance();
        const valeur = this._imbriquer(() => this._signe());
        return signe === '-' ? {...valeur, n: -valeur.n} : valeur;
    }

    _puissance() {
        const base = this._pourcent();
        if (!this._prendre('^'))
            return base;
        return {n: base.n ** this._imbriquer(() => this._signe()).n};
    }

    // « 17 % 5 » est un reste de division, « 20 % » un pourcentage.
    _pourcent() {
        const valeur = {n: this._valeur()};
        if (!this._prendre('%'))
            return valeur;
        const suivant = this._morceaux[this._rang];
        if (typeof suivant === 'number' || suivant === '(')
            return {n: valeur.n % this._valeur()};
        return {n: valeur.n / 100, pourcent: true};
    }

    _valeur() {
        const m = this._morceaux[this._rang++];
        if (typeof m === 'number')
            return m;
        if (Object.hasOwn(CONSTANTES, m))
            return CONSTANTES[m];
        if (m === '(') {
            const valeur = this._imbriquer(() => this._somme());
            // La parenthèse finale peut manquer pendant la frappe.
            if (!this._prendre(')') && this._rang < this._morceaux.length)
                throw new SyntaxError();
            return valeur.n;
        }
        if (Object.hasOwn(FONCTIONS, m))
            return FONCTIONS[m](this._imbriquer(() => this._valeur()));
        throw new SyntaxError();
    }

    _imbriquer(lire) {
        if (++this._profondeur > 60)
            throw new SyntaxError();
        const valeur = lire();
        this._profondeur--;
        return valeur;
    }
}

// 0,1 + 0,2 donne 0,3 : les derniers chiffres d'un nombre à virgule ne sont pas fiables.
const arrondir = n => Number(n.toPrecision(13));

function afficher(valeur) {
    const n = arrondir(valeur);
    if (n !== 0 && (Math.abs(n) >= 1e15 || Math.abs(n) < 1e-9))
        return n.toExponential().replace('.', ',').replace(/e\+?(-?\d+)$/, ' × 10^$1');
    const [entier, decimales] = enClair(n).split('.');
    const groupes = entier.replace(/\B(?=(\d{3})+$)/g, '\u202f');
    return decimales ? `${groupes},${decimales}` : groupes;
}

// Copié sans espaces, avec le même séparateur que dans la saisie.
function copier(valeur, point) {
    const texte = enClair(arrondir(valeur));
    return point ? texte : texte.replace('.', ',');
}

function enClair(n) {
    const texte = String(n);
    return /e-/.test(texte) && Math.abs(n) >= 1e-9 ? n.toFixed(20).replace(/0+$/, '') : texte;
}
