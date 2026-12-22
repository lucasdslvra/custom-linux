// Trouve les applis installées et l'éditeur de code.
import Shell from 'gi://Shell';

import {motsDe, simplifier} from './texte.js';

const MAX = 5;
// Une partie de l'identifiant suffit : les Flatpak ont un nom plus long.
const EDITEURS = [
    /^code(-insiders)?\./, /^com\.visualstudio\.code/, /codium/, /^cursor/, /windsurf/, /zed/, /sublime_text/,
    /^(com\.)?jetbrains/, /android-studio/, /^org\.gnome\.builder/, /^org\.kde\.kate/, /nvim/, /emacs/,
    /^org\.gnome\.texteditor/,
];

const estUnEditeur = id => EDITEURS.some(e => e.test(id.toLowerCase()));

export class Applis {
    constructor(reglages) {
        this._reglages = reglages;
        this._systeme = Shell.AppSystem.get_default();
        this._usage = Shell.AppUsage.get_default();
        this._liste = this._systeme.get_installed().filter(i => i.should_show()).map(info => {
            const nom = simplifier(info.get_name());
            const mots = nom.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
            return {
                id: info.get_id(), nom, mots, initiales: mots.map(m => m[0]).join(''),
                genre: simplifier(info.get_generic_name() ?? ''),
            };
        });
    }

    // Renvoie {surs, autres} : les applis trouvées par leur nom, puis celles trouvées par leurs mots-clés.
    chercher(texte) {
        const mots = motsDe(texte);
        const cherche = mots.join(' ');
        const notes = this._liste.map(a => ({id: a.id, note: noter(a, mots, cherche)})).filter(a => a.note > 0);
        notes.sort((a, b) => b.note - a.note || this._usage.compare(a.id, b.id));
        const surs = notes.slice(0, MAX).map(a => a.id);
        const connus = new Set(this._liste.map(a => a.id));
        const autres = cherche.length < 3 ? [] : Shell.AppSystem.search(texte.trim()).flat()
            .filter(id => connus.has(id) && !notes.some(a => a.id === id)).slice(0, MAX - surs.length);
        return {surs: this._applis(surs), autres: this._applis(autres)};
    }

    _applis(ids) {
        return ids.map(id => this._systeme.lookup_app(id)).filter(Boolean);
    }

    // L'éditeur choisi dans les réglages, sinon le plus utilisé, sinon le premier de la liste.
    editeur() {
        const choisi = this._systeme.lookup_app(this._reglages.get_string('editeur'));
        if (choisi)
            return choisi;
        const rang = id => EDITEURS.findIndex(e => e.test(id.toLowerCase()));
        const ids = this._liste.map(a => a.id).filter(estUnEditeur);
        ids.sort((a, b) => this._usage.compare(a, b) || rang(a) - rang(b));
        return this._applis(ids.slice(0, 1))[0] ?? null;
    }
}

function noter({nom, mots, initiales, genre}, cherches, texte) {
    if (nom === texte)
        return 100;
    if (nom.startsWith(texte))
        return 90;
    if (cherches.every(c => mots.some(m => m.startsWith(c))))
        return 75;
    if (texte.length > 1 && initiales.startsWith(texte))
        return 60;
    if (texte.length > 1 && cherches.every(c => nom.includes(c)))
        return 45;
    if (texte.length > 2 && cherches.every(c => nom.includes(c) || genre.includes(c)))
        return 30;
    return 0;
}
