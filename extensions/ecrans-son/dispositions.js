// Calcul des dispositions, sans rien toucher à l'écran.
//
// Un écran : {cle, connecteur, interne, nom, modes, proprietes}
// Une disposition est une liste de blocs : {x, y, echelle, rotation, principal, ecrans: [{cle, mode}]}
// Un bloc à plusieurs écrans montre la même image sur chacun.

const parCle = (etat, cle) => etat.ecrans.find(e => e.cle === cle);
const surface = m => m.largeur * m.hauteur;
const copie = blocs => blocs.map(b => ({...b, ecrans: b.ecrans.map(e => ({...e}))}));

export const clesAllumees = blocs => blocs.flatMap(b => b.ecrans.map(e => e.cle));
export const ensemble = etat => etat.ecrans.map(e => e.cle).sort().join(' + ');

// Ce qui change l'image envoyée aux écrans : ni la place ni l'écran principal n'en font partie.
export const signature = blocs => blocs
    .map(b => b.ecrans.map(e => `${e.cle}@${e.mode}`).sort().join('=')).sort().join(' + ');

export function identiques(a, b) {
    const texte = blocs => blocs.map(x => [
        x.x, x.y, x.echelle.toFixed(3), x.rotation, x.principal, signature([x]),
    ].join()).sort().join(';');
    return texte(a) === texte(b);
}

// Le mode demandé, sinon le plus proche : une station d'accueil peut en changer la liste.
function trouverMode(ecran, id) {
    const exact = ecran.modes.find(m => m.id === id);
    if (exact)
        return exact;
    const [, largeur, hauteur, frequence] = /^(\d+)x(\d+)@([\d.]+)/.exec(id ?? '') ?? [];
    const proches = ecran.modes.filter(m => m.largeur === +largeur && m.hauteur === +hauteur);
    if (proches.length)
        return proches.sort((a, b) => Math.abs(a.frequence - frequence) - Math.abs(b.frequence - frequence))[0];
    return ecran.modes.find(m => m.prefere) ?? ecran.modes[0];
}

function trouverEchelle(mode, echelle) {
    const proche = mode.echelles.find(e => Math.abs(e - echelle) < 0.01);
    return proche ?? mode.echelle;
}

function taille(bloc, etat) {
    const mode = trouverMode(parCle(etat, bloc.ecrans[0].cle), bloc.ecrans[0].mode);
    const diviseur = etat.physique ? 1 : bloc.echelle;
    const [l, h] = [Math.round(mode.largeur / diviseur), Math.round(mode.hauteur / diviseur)];
    return bloc.rotation % 2 ? [h, l] : [l, h];
}

const rectangle = (bloc, etat) => {
    const [l, h] = taille(bloc, etat);
    return {x1: bloc.x, y1: bloc.y, x2: bloc.x + l, y2: bloc.y + h};
};

// GNOME refuse les écrans qui se chevauchent ou ne se touchent pas.
function bienPlaces(blocs, etat) {
    const rects = blocs.map(b => rectangle(b, etat));
    const chevauchent = (a, b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
    const touchent = (a, b) =>
        ((a.x1 === b.x2 || b.x1 === a.x2) && a.y1 < b.y2 && b.y1 < a.y2) ||
        ((a.y1 === b.y2 || b.y1 === a.y2) && a.x1 < b.x2 && b.x1 < a.x2);
    if (rects.some((a, i) => rects.some((b, j) => i < j && chevauchent(a, b))))
        return false;
    const relies = new Set([0]);
    for (const i of relies) {
        rects.forEach((r, j) => {
            if (touchent(rects[i], r))
                relies.add(j);
        });
    }
    return relies.size === rects.length;
}

// Place les blocs, les remet côte à côte si besoin, et garde un seul écran principal.
function finir(blocs, etat) {
    if (!blocs.length)
        return null;
    if (!bienPlaces(blocs, etat)) {
        let x = 0;
        blocs.sort((a, b) => a.x - b.x);
        for (const bloc of blocs) {
            Object.assign(bloc, {x, y: 0});
            x += taille(bloc, etat)[0];
        }
    }
    const gauche = Math.min(...blocs.map(b => b.x)), haut = Math.min(...blocs.map(b => b.y));
    const principal = blocs.find(b => b.principal) ?? blocs[0];
    for (const bloc of blocs) {
        bloc.x -= gauche;
        bloc.y -= haut;
        bloc.principal = bloc === principal;
    }
    return blocs;
}

// Une disposition enregistrée, ajustée aux écrans branchés. null s'il en manque un.
export function adapter(blocs, etat) {
    const resultat = copie(blocs);
    for (const bloc of resultat) {
        for (const e of bloc.ecrans) {
            const ecran = parCle(etat, e.cle);
            if (!ecran?.modes.length)
                return null;
            e.mode = trouverMode(ecran, e.mode).id;
        }
        const mode = trouverMode(parCle(etat, bloc.ecrans[0].cle), bloc.ecrans[0].mode);
        bloc.echelle = trouverEchelle(mode, bloc.echelle);
    }
    return finir(resultat, etat);
}

function blocSeul(ecran, etat, memoire) {
    const connu = memoire.ecrans?.[ecran.cle];
    const mode = trouverMode(ecran, connu?.mode);
    return {
        x: 0, y: 0, principal: false, rotation: connu?.rotation ?? 0,
        echelle: connu ? trouverEchelle(mode, connu.echelle) : mode.echelle,
        ecrans: [{cle: ecran.cle, mode: mode.id}],
    };
}

export function etendre(etat, memoire) {
    const connue = memoire.etendues?.[ensemble(etat)];
    if (connue)
        return adapter(connue, etat);
    // L'écran du PC d'abord, puis les autres à sa droite.
    const ecrans = [...etat.ecrans].sort((a, b) => b.interne - a.interne);
    let x = 0;
    const blocs = ecrans.map(ecran => {
        const bloc = {...blocSeul(ecran, etat, memoire), x};
        x += taille(bloc, etat)[0];
        return bloc;
    });
    blocs[0].principal = true;
    return finir(blocs, etat);
}

export function internes(etat, memoire) {
    return finir(etat.ecrans.filter(e => e.interne).map(e => blocSeul(e, etat, memoire)), etat);
}

export function externes(etat, memoire) {
    const interne = cle => parCle(etat, cle).interne;
    return finir(etendre(etat, memoire).filter(b => !interne(b.ecrans[0].cle)), etat);
}

// La même image partout, dans la plus grande taille que tous acceptent.
export function dupliquer(etat) {
    const reference = etat.ecrans.find(e => e.interne) ?? etat.ecrans[0];
    const memeTaille = (a, b) => a.largeur === b.largeur && a.hauteur === b.hauteur;
    const mode = reference.modes
        .filter(m => etat.ecrans.every(e => e.modes.some(n => memeTaille(m, n))))
        .sort((a, b) => surface(b) - surface(a))[0];
    if (!mode)
        return null;
    return [{
        x: 0, y: 0, principal: true, rotation: 0, echelle: mode.echelle,
        ecrans: etat.ecrans.map(e => ({
            cle: e.cle,
            mode: e.modes.filter(m => memeTaille(m, mode)).sort((a, b) => b.frequence - a.frequence)[0].id,
        })),
    }];
}

// Pour deux écrans : met `cle` à gauche, au-dessus ou à droite de l'autre.
export function placer(blocs, etat, cle, cote) {
    const resultat = copie(blocs);
    const mobile = resultat.find(b => b.ecrans[0].cle === cle);
    const fixe = resultat.find(b => b !== mobile);
    const [l, h] = taille(mobile, etat);
    const [fl] = taille(fixe, etat);
    const [x, y] = {
        gauche: [-l, 0], dessus: [Math.round((fl - l) / 2), -h], droite: [fl, 0],
    }[cote];
    Object.assign(fixe, {x: 0, y: 0});
    Object.assign(mobile, {x, y});
    return finir(resultat, etat);
}

export function coteDe(blocs, etat, cle) {
    const mobile = rectangle(blocs.find(b => b.ecrans[0].cle === cle), etat);
    const fixe = rectangle(blocs.find(b => b.ecrans[0].cle !== cle), etat);
    if (mobile.x2 <= fixe.x1)
        return 'gauche';
    if (mobile.x1 >= fixe.x2)
        return 'droite';
    return mobile.y2 <= fixe.y1 ? 'dessus' : null;
}

export function choisirPrincipal(blocs, cle) {
    const resultat = copie(blocs);
    for (const bloc of resultat)
        bloc.principal = bloc.ecrans.some(e => e.cle === cle);
    return resultat;
}

// 'internes', 'externes', 'dupliquer', 'etendre', ou null pour un mélange.
export function genre(etat) {
    const allumes = clesAllumees(etat.blocs).map(cle => parCle(etat, cle));
    if (etat.blocs.length === 1 && allumes.length === etat.ecrans.length && allumes.length > 1)
        return 'dupliquer';
    if (etat.blocs.length !== allumes.length)
        return null;
    if (allumes.length === etat.ecrans.length)
        return 'etendre';
    if (allumes.every(e => e.interne))
        return 'internes';
    const dehors = etat.ecrans.filter(e => !e.interne);
    return allumes.length === dehors.length && allumes.every(e => !e.interne) ? 'externes' : null;
}

// Vrai si l'image reste à coup sûr là où l'utilisateur regarde : écran du PC, ou écran principal inchangé.
export function resteVisible(blocs, etat) {
    const actuel = etat.blocs.find(b => b.principal)?.ecrans ?? [];
    return blocs.some(b => b.ecrans.some(e =>
        parCle(etat, e.cle).interne || actuel.some(a => a.cle === e.cle && a.mode === e.mode)));
}

// Retient les réglages en cours, pour les retrouver quand un écran revient.
export function retenir(memoire, etat) {
    const ecrans = {...memoire.ecrans}, etendues = {...memoire.etendues};
    for (const bloc of etat.blocs) {
        if (bloc.ecrans.length === 1) {
            const {cle, mode} = bloc.ecrans[0];
            ecrans[cle] = {mode, echelle: bloc.echelle, rotation: bloc.rotation};
        }
    }
    if (etat.ecrans.length > 1 && genre(etat) === 'etendre')
        etendues[ensemble(etat)] = etat.blocs;
    return {ecrans, etendues};
}
