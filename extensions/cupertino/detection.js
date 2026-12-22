// Repère les boutons fermer, réduire et agrandir qu'une appli dessine elle-même, dans un
// coin haut de sa fenêtre. Deux méthodes :
//  - chercherRonds : disques gris à la façon de GNOME (Claude et les applis Electron récentes) ;
//  - chercherSymboles : une croix, un trait et un carré alignés et régulièrement espacés,
//    quels que soient leur taille, leur couleur, leur espacement et leur côté.
//
// image : {pixels, canaux, ligne, largeur, hauteur, echelle}, le coin de la fenêtre.
// Résultat : {pas, boutons: [{x, y, role}]} en pixels logiques, ou null.
export const LARGEUR = 200;
export const HAUTEUR = 64;

export function chercher(image) {
    return chercherRonds(image) ?? chercherSymboles(image);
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

// ---------- Ronds gris de GNOME : 24 px de large, espacés de 37 px, à gauche ----------

const PAS_ROND = 37;
const ANGLES = Array.from({length: 12}, (_, i) => i * Math.PI / 6);

function chercherRonds(image) {
    // Plusieurs positions voisines conviennent : le centre du bouton est leur moyenne.
    const trouves = [];
    for (let y = 14; y <= HAUTEUR - 14; y += .5) {
        for (let x = 15; x <= 26; x += .5) {
            if (estRond(image, x, y) && contientCroix(image, x, y))
                trouves.push([x, y]);
        }
    }
    if (trouves.length === 0)
        return null;

    const [x, y] = [0, 1].map(i =>
        Math.round(trouves.reduce((somme, p) => somme + p[i], 0) / trouves.length * 2 + .5) / 2);
    const boutons = [{x, y, role: 'fermer'}];
    for (const role of ['reduire', 'agrandir']) {
        const suivant = x + boutons.length * PAS_ROND;
        if (!estRond(image, suivant, y))
            break;
        boutons.push({x: suivant, y, role});
    }
    return {pas: PAS_ROND, boutons};
}

// Un anneau uni à l'intérieur, un anneau uni d'une autre couleur à l'extérieur.
function estRond(image, x, y) {
    const dedans = lire(image, x - 10, y);
    const dehors = lire(image, x + PAS_ROND / 2, y);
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

function contientCroix(image, x, y) {
    const fond = lire(image, x - 10, y);
    const trace = (dx, dy) => ecart(lire(image, x + dx, y + dy), fond) > 25;
    return [[2, 2], [-2, 2], [2, -2], [-2, -2]].every(([dx, dy]) => trace(dx, dy)) &&
        [[5, 0], [-5, 0], [0, 5], [0, -5]].every(([dx, dy]) => !trace(dx, dy));
}

// ---------- Symboles quelconques : × − □ ----------

function chercherSymboles(image) {
    const formes = decouper(image).map(f => ({...f, role: role(f)})).filter(f => f.role);
    for (const croix of formes.filter(f => f.role === 'fermer')) {
        for (const trait of formes.filter(f => f.role === 'reduire')) {
            // Le trait est parfois dessiné en bas de son bouton.
            if (trait.y - croix.y < -2 || trait.y - croix.y > 7)
                continue;
            // Plusieurs traits empilés, c'est un menu ☰.
            if (formes.some(f => f !== trait && Math.abs(f.x - trait.x) < 4 && f.y !== trait.y && Math.abs(f.y - trait.y) < 12))
                continue;
            for (const carre of formes.filter(f => f.role === 'agrandir')) {
                if (Math.abs(carre.y - croix.y) > 2)
                    continue;
                const [a, b, c] = [croix.x, trait.x, carre.x].sort((m, n) => m - n);
                const pas = (c - a) / 2;
                // La croix est toujours à un bout, jamais au milieu.
                if (croix.x === b || pas < 18 || pas > 64 || Math.abs(b - a - pas) > 1.5)
                    continue;
                return {
                    pas,
                    boutons: [croix, trait, carre].map(f => ({x: f.x, y: croix.y, role: f.role})),
                };
            }
        }
    }
    return null;
}

// Découpe en formes tout ce qui se détache de la couleur dominante.
function decouper(image) {
    const {pixels, canaux, ligne, largeur, hauteur, echelle} = image;
    const comptes = new Map();
    for (let y = 0; y < hauteur; y += 2) {
        for (let i = y * ligne, fin = i + largeur * canaux; i < fin; i += 2 * canaux) {
            const couleur = pixels[i] << 16 | pixels[i + 1] << 8 | pixels[i + 2];
            comptes.set(couleur, (comptes.get(couleur) ?? 0) + 1);
        }
    }

    // La barre et la page dessous ont souvent deux couleurs différentes : on essaie les deux.
    const fonds = [...comptes].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
    return fonds.flatMap(fond => {
        const [r, v, b] = [fond >> 16, fond >> 8 & 255, fond & 255];
        const encre = new Uint8Array(largeur * hauteur);
        for (let y = 0; y < hauteur; y++) {
            for (let x = 0; x < largeur; x++) {
                const i = y * ligne + x * canaux;
                encre[y * largeur + x] = Math.max(Math.abs(pixels[i] - r),
                    Math.abs(pixels[i + 1] - v), Math.abs(pixels[i + 2] - b)) > 40 ? 1 : 0;
            }
        }
        return composantes(encre, largeur, hauteur, echelle);
    });
}

function composantes(encre, largeur, hauteur, echelle) {
    const formes = [];
    const vus = new Uint8Array(encre.length);
    for (let depart = 0; depart < encre.length; depart++) {
        if (!encre[depart] || vus[depart])
            continue;
        const pile = [depart];
        const points = new Set();
        vus[depart] = 1;
        let [x1, x2, y1, y2] = [largeur, 0, hauteur, 0];
        while (pile.length > 0) {
            const p = pile.pop();
            const [x, y] = [p % largeur, Math.floor(p / largeur)];
            points.add(p);
            [x1, x2, y1, y2] = [Math.min(x1, x), Math.max(x2, x), Math.min(y1, y), Math.max(y2, y)];
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const [nx, ny] = [x + dx, y + dy];
                    const n = ny * largeur + nx;
                    if (nx >= 0 && ny >= 0 && nx < largeur && ny < hauteur && encre[n] && !vus[n]) {
                        vus[n] = 1;
                        pile.push(n);
                    }
                }
            }
        }
        formes.push({
            x: (x1 + x2 + 1) / 2 / echelle,
            y: (y1 + y2 + 1) / 2 / echelle,
            l: (x2 - x1 + 1) / echelle,
            h: (y2 - y1 + 1) / echelle,
            // Encre à une position relative de la forme, de 0 à 1.
            encre: (fx, fy) => {
                const cx = Math.round(x1 + fx * (x2 - x1));
                const cy = Math.round(y1 + fy * (y2 - y1));
                return points.has(cy * largeur + cx);
            },
        });
    }
    return formes;
}

function role({l, h, encre}) {
    if (l < 5 || l > 18 || h > 18)
        return null;
    if (h <= 3.5 && l / h >= 2.5)
        return 'reduire';
    if (h < 5 || l / h < .75 || l / h > 1.34)
        return null;

    const diagonales = [[.2, .2], [.8, .2], [.2, .8], [.8, .8], [.5, .5]].every(([x, y]) => encre(x, y));
    const milieux = [[0, .5], [1, .5], [.5, 0], [.5, 1]].map(([x, y]) => encre(x, y));
    if (diagonales && !milieux.some(m => m))
        return 'fermer';
    // Un carré, ou deux carrés décalés quand la fenêtre est agrandie : des bords, pas de centre plein.
    const bords = [[0, .7], [.7, 1], [.3, 1]].every(([x, y]) => encre(x, y));
    return bords && !encre(.4, .6) ? 'agrandir' : null;
}
