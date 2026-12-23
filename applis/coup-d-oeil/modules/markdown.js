// Aperçu d'un fichier Markdown mis en page, comme sur GitHub.
import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gtk from 'gi://Gtk';

import {Renderer} from 'resource://org/gnome/NautilusPreviewer/plugin-api-1.js';
import {marked} from './coup-d-oeil/marked.esm.js';

let WebKit = null;
try {
    WebKit = (await import('gi://WebKit?version=6.0')).default;
} catch {
    // Sans WebKit, Sushi garde son affichage du texte brut.
}

Gio._promisify(Gio.File.prototype, 'load_contents_async', 'load_contents_finish');
Gio._promisify(Gtk.UriLauncher.prototype, 'launch', 'launch_finish');

const [, octets] = Gio.File.new_for_uri(import.meta.url).get_parent().resolve_relative_path('coup-d-oeil/markdown.css').load_contents(null);
const STYLE = new TextDecoder().decode(octets);
// Rien ne part sur Internet et aucun script ne tourne : seules les images du disque s'affichent.
const REGLES = "default-src 'none'; img-src file: data:; style-src 'unsafe-inline'";
const LIENS = new Set(['http', 'https', 'mailto']);

function enPage(texte) {
    // L'en-tête YAML de certains fichiers s'affiche comme du code, pas comme un titre.
    const source = texte.replace(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?=\r?\n|$)/, '```yaml\n$1\n```');
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${REGLES}">
<style>${STYLE}</style></head><body>${marked.parse(source, {gfm: true})}</body></html>`;
}

export const Klass = WebKit && class CoupDoeilMarkdown extends Adw.Bin {
    static {
        GObject.registerClass({Implements: [Renderer]}, this);
    }

    constructor(fichier, _info, proprietes = {}) {
        super(proprietes);
        this.markInitialized();
        this._charger(fichier).catch(erreur => this.markFailed(erreur));
    }

    async _charger(fichier) {
        const [contenu] = await fichier.load_contents_async(this.cancellable);
        const vue = new WebKit.WebView({
            settings: new WebKit.Settings({enable_javascript: false}),
        });
        vue.connect('decide-policy', (_, decision, type) => this._decider(decision, type));
        vue.connect('context-menu', () => true);
        vue.load_html(enPage(new TextDecoder().decode(contenu)), fichier.get_uri());
        this.child = vue;
        this.markReady();
    }

    // Seule la page elle-même se charge ici : un lien cliqué s'ouvre dans le navigateur.
    _decider(decision, type) {
        if (type === WebKit.PolicyDecisionType.RESPONSE)
            return false;
        const action = decision.get_navigation_action();
        const adresse = action.get_request().get_uri();
        if (action.get_navigation_type() !== WebKit.NavigationType.LINK_CLICKED) {
            if (!this._chargee) {
                this._chargee = true;
                return false;
            }
            decision.ignore();
            return true;
        }
        decision.ignore();
        if (LIENS.has(GLib.Uri.parse_scheme(adresse)?.toLowerCase())) {
            Gtk.UriLauncher.new(adresse).launch(this.get_root(), null)
                .catch(erreur => console.warn(`Coup d'œil : ${erreur.message}`));
        }
        return true;
    }

    get topBarStyle() {
        return Adw.ToolbarStyle.RAISED_BORDER;
    }
};

export const contentTypes = WebKit ? ['text/markdown'] : [];
