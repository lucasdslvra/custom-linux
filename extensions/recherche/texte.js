// Sans majuscules ni accents : « resume » trouve « Résumé ». fichiers.py fait la même chose.
export function simplifier(texte) {
    return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function motsDe(texte) {
    return simplifier(texte).split(/\s+/).filter(Boolean);
}
