// Les éditeurs et les terminaux installés. Utilisé par l'extension et par la page de réglages.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// Éditeurs dont le nom de l'appli ne suffit pas à les reconnaître : dossier de réglages -> fichiers .desktop.
const EDITEURS = {
    'Code': ['code.desktop', 'com.visualstudio.code.desktop'],
    'Code - Insiders': ['code-insiders.desktop', 'com.visualstudio.code.insiders.desktop'],
    'Code - OSS': ['code-oss.desktop', 'com.visualstudio.code-oss.desktop'],
    'VSCodium': ['codium.desktop', 'com.vscodium.codium.desktop'],
    'Zed': ['dev.zed.Zed.desktop', 'zed.desktop'],
    'IdeaIC': ['jetbrains-idea-ce.desktop', 'com.jetbrains.IntelliJ-IDEA-Community.desktop'],
    'PyCharmCE': ['jetbrains-pycharm-ce.desktop', 'com.jetbrains.PyCharm-Community.desktop'],
};
// Essayés dans cet ordre quand aucun projet n'indique d'éditeur.
const PAR_DEFAUT = ['Code', 'Zed', 'VSCodium', 'Cursor', 'Windsurf', 'Antigravity'];

// Fichier .desktop -> commande qui ouvre une nouvelle fenêtre dans un dossier.
const TERMINAUX = {
    'org.gnome.Ptyxis.desktop': d => ['ptyxis', '--new-window', '-d', d],
    'app.devsuite.Ptyxis.desktop': d => ['ptyxis', '--new-window', '-d', d],
    'org.gnome.Console.desktop': d => ['kgx', `--working-directory=${d}`],
    'org.gnome.Terminal.desktop': d => ['gnome-terminal', '--window', `--working-directory=${d}`],
    'com.mitchellh.ghostty.desktop': d => ['ghostty', '--gtk-single-instance=false', `--working-directory=${d}`],
    'kitty.desktop': d => ['kitty', '--directory', d],
    'Alacritty.desktop': d => ['alacritty', '--working-directory', d],
    'org.wezfurlong.wezterm.desktop': d => ['wezterm', 'start', '--cwd', d],
    'foot.desktop': d => ['foot', `--working-directory=${d}`],
    'org.kde.konsole.desktop': d => ['konsole', '--workdir', d],
    'com.gexperts.Tilix.desktop': d => ['tilix', '--action=app-new-window', `--working-directory=${d}`],
};

const reduire = nom => nom.toLowerCase().replace(/[^a-z0-9]/g, '');
const ouvreUnDossier = appli => /%[fFuU]/.test(appli.get_commandline() ?? '');

export class Applis {
    constructor() {
        this._toutes = Gio.AppInfo.get_all().filter(a => a.should_show());
        this._parId = new Map(this._toutes.map(a => [a.get_id(), a]));
        this._connus = new Map();
    }

    // Tout ce qui peut servir d'éditeur, pour la page de réglages.
    get editeurs() {
        return this._toutes.filter(a => ouvreUnDossier(a) &&
            (a.get_categories() ?? '').split(';').some(c => c === 'IDE' || c === 'TextEditor'));
    }

    get terminaux() {
        return Object.keys(TERMINAUX).map(id => this._parId.get(id)).filter(Boolean);
    }

    // L'appli qui correspond au nom donné par projets.py, ou undefined.
    editeur(nom) {
        if (!nom)
            return undefined;
        if (!this._connus.has(nom))
            this._connus.set(nom, this._chercher(nom));
        return this._connus.get(nom);
    }

    _chercher(nom) {
        const connue = EDITEURS[nom]?.map(id => this._parId.get(id)).find(Boolean);
        if (connue)
            return connue;
        const court = reduire(nom);
        const possibles = this._toutes.filter(ouvreUnDossier);
        return possibles.find(a => reduire(a.get_name()) === court) ??
            (court.length > 4 ? possibles.find(a => reduire(a.get_name()).startsWith(court)) : undefined);
    }

    // choix : fichier .desktop des réglages ; noms : éditeurs à essayer, dans l'ordre.
    choisirEditeur(choix, noms) {
        return this._parId.get(choix) ??
            [...noms, ...PAR_DEFAUT].map(nom => this.editeur(nom)).find(Boolean);
    }

    choisirTerminal(choix, favoris) {
        const id = [choix, ...favoris, ...Object.keys(TERMINAUX)].find(i => TERMINAUX[i] && this._parId.has(i));
        return this._parId.get(id);
    }
}

export function commandeTerminal(appli, dossier) {
    const [programme, ...options] = TERMINAUX[appli.get_id()](dossier);
    const flatpak = appli.get_string('X-Flatpak');
    const debut = flatpak ? ['flatpak', 'run', flatpak] : [programme];
    return [...debut, ...options].map(m => GLib.shell_quote(m)).join(' ');
}
