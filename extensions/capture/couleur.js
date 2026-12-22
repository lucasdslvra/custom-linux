// Écrit une couleur « #rrggbb » dans le format choisi.
export const FORMATS = ['hex', 'rgb', 'hsl'];

export function ecrire(hex, format) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    if (format === 'rgb')
        return `rgb(${r}, ${g}, ${b})`;
    if (format === 'hsl')
        return enHsl(r / 255, g / 255, b / 255);
    return hex;
}

function enHsl(r, g, b) {
    const max = Math.max(r, g, b);
    const ecart = max - Math.min(r, g, b);
    const clarte = max - ecart / 2;
    let teinte = 0;
    if (ecart && max === r)
        teinte = (g - b) / ecart + 6;
    else if (ecart && max === g)
        teinte = (b - r) / ecart + 2;
    else if (ecart)
        teinte = (r - g) / ecart + 4;
    const saturation = ecart ? ecart / (1 - Math.abs(2 * clarte - 1)) : 0;
    return `hsl(${Math.round(teinte * 60) % 360}, ${Math.round(saturation * 100)}%, ${Math.round(clarte * 100)}%)`;
}
