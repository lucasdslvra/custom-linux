// Repère, dans le coin haut gauche d'une fenêtre, les boutons ronds dessinés à la façon
// de GNOME : des disques de 24 px espacés de 37 px, dont le premier contient une croix.
export const LARGEUR = 130;
export const HAUTEUR = 64;
export const PAS = 37;

const ANGLES = Array.from({length: 12}, (_, i) => i * Math.PI / 6);

// image : {pixels, canaux, ligne, largeur, hauteur, echelle}. Renvoie {x, y, nombre} ou null.
export function chercher(image) {
    // Plusieurs positions voisines conviennent : le centre du bouton est leur moyenne.
    const trouves = [];
    for (let y = 14; y <= HAUTEUR - 14; y += .5) {
        for (let x = 15; x <= 26; x += .5) {
            if (estBouton(image, x, y) && estCroix(image, x, y))
                trouves.push([x, y]);
        }
    }
    if (trouves.length === 0)
        return null;

    const [x, y] = [0, 1].map(i =>
        Math.round(trouves.reduce((somme, p) => somme + p[i], 0) / trouves.length * 2 + .5) / 2);
    let nombre = 1;
    while (nombre < 3 && estBouton(image, x + nombre * PAS, y))
        nombre++;
    return {x, y, nombre};
}

function lire({pixels, canaux, ligne, largeur, hauteur, echelle}, x, y) {
    const px = Math.floor(x * echelle);
    const py = Math.floor(y * echelle);
    if (px < 0 || py < 0 || px >= largeur || py >= hauteur)
        return null;
    const i = py * ligne + px * canaux;
    return [pixels[i], pixels[i + 1], pixels[i + 2]];
}

function ecart(a, b) {
    return a && b ? Math.max(...a.map((v, i) => Math.abs(v - b[i]))) : Infinity;
}

// Un anneau uni à l'intérieur, un anneau uni d'une autre couleur à l'extérieur.
function estBouton(image, x, y) {
    const dedans = lire(image, x - 10, y);
    const dehors = lire(image, x + PAS / 2, y);
    const contraste = ecart(dedans, dehors);
    if (contraste < 6 || contraste > 120)
        return false;
    const seuil = Math.min(5, contraste / 2);
    return ANGLES.every(a => {
        const [c, s] = [Math.cos(a), Math.sin(a)];
        return ecart(lire(image, x + 10 * c, y + 10 * s), dedans) < seuil &&
            ecart(lire(image, x + 13.5 * c, y + 13.5 * s), dehors) < seuil;
    });
}

function estCroix(image, x, y) {
    const fond = lire(image, x - 10, y);
    const trace = (dx, dy) => ecart(lire(image, x + dx, y + dy), fond) > 25;
    return [[2, 2], [-2, 2], [2, -2], [-2, -2]].every(([dx, dy]) => trace(dx, dy)) &&
        [[5, 0], [-5, 0], [0, 5], [0, -5]].every(([dx, dy]) => !trace(dx, dy));
}
