// Repère à l'image les boutons rouge, jaune et vert dans un coin de fenêtre, qu'ils soient
// dessinés par l'appli, par le thème ou peints par l'extension Cupertino.
//
// image : {pixels, canaux, ligne, largeur, hauteur, echelle}
// Résultat : le centre du bouton vert, {x, y} en pixels logiques, ou null.
const COULEURS = {
    rouge: [0xff, 0x5f, 0x57],
    jaune: [0xfe, 0xbc, 0x2e],
    vert: [0x28, 0xc8, 0x40],
};
const TOLERANCE = 45; // le bord des boutons est un peu plus sombre
const DIAMETRE = [8, 20];
const ECART = [14, 64];

export function chercherVert(image) {
    const verts = disques(image, COULEURS.vert);
    if (verts.length === 0)
        return null;
    const rouges = disques(image, COULEURS.rouge);
    const jaunes = disques(image, COULEURS.jaune);
    return verts.find(vert => rouges.some(rouge => jaunes.some(jaune => alignes(rouge, jaune, vert)))) ?? null;
}

function alignes(rouge, jaune, vert) {
    if (Math.abs(rouge.y - vert.y) > 1.5 || Math.abs(jaune.y - vert.y) > 1.5)
        return false;
    // Le rouge est toujours à un bout ; le vert est parfois au milieu, quand les boutons sont à droite.
    const [a, b, c] = [rouge.x, jaune.x, vert.x].sort((m, n) => m - n);
    const ecart = (c - a) / 2;
    return rouge.x !== b && Math.abs(b - a - ecart) <= 1.5 && ecart >= ECART[0] && ecart <= ECART[1];
}

// Les taches rondes d'une couleur donnée.
function disques({pixels, canaux, ligne, largeur, hauteur, echelle}, [r, v, b]) {
    const aVoir = new Uint8Array(largeur * hauteur);
    for (let y = 0; y < hauteur; y++) {
        for (let x = 0; x < largeur; x++) {
            const i = y * ligne + x * canaux;
            aVoir[y * largeur + x] = Math.abs(pixels[i] - r) <= TOLERANCE &&
                Math.abs(pixels[i + 1] - v) <= TOLERANCE && Math.abs(pixels[i + 2] - b) <= TOLERANCE;
        }
    }

    const trouves = [];
    for (let depart = 0; depart < aVoir.length; depart++) {
        if (!aVoir[depart])
            continue;
        aVoir[depart] = 0;
        const pile = [depart];
        let [x1, x2, y1, y2] = [largeur, 0, hauteur, 0];
        while (pile.length > 0) {
            const p = pile.pop();
            const [x, y] = [p % largeur, Math.floor(p / largeur)];
            [x1, x2, y1, y2] = [Math.min(x1, x), Math.max(x2, x), Math.min(y1, y), Math.max(y2, y)];
            for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
                const n = ny * largeur + nx;
                if (nx >= 0 && ny >= 0 && nx < largeur && ny < hauteur && aVoir[n]) {
                    aVoir[n] = 0;
                    pile.push(n);
                }
            }
        }
        const [l, h] = [(x2 - x1 + 1) / echelle, (y2 - y1 + 1) / echelle];
        if (Math.min(l, h) >= DIAMETRE[0] && Math.max(l, h) <= DIAMETRE[1] && Math.abs(l - h) <= 2)
            trouves.push({x: (x1 + x2 + 1) / 2 / echelle, y: (y1 + y2 + 1) / 2 / echelle});
    }
    return trouves;
}
