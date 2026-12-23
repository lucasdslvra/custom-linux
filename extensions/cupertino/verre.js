// Le verre : dessine, juste sous un élément, un morceau d'image déjà floutée. Il n'y a aucun
// flou à calculer ici, seulement un rectangle à poser quand l'élément est redessiné.
// La teinte et la forme viennent du thème : propriétés -verre-* de gnome-shell.scss.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import GObject from 'gi://GObject';
import St from 'gi://St';

const DECLARATIONS = `
uniform vec2 taille;       // de l'élément, en pixels
uniform vec4 ecran;        // position de l'élément sur l'image, puis taille de l'image
uniform vec4 teinte;
uniform float rayon;       // coins arrondis
uniform float saturation;
uniform float deformation; // déplacement de l'image près des bords, comme une lentille
uniform float opacite;
const float BORD = 18.0;   // largeur de la zone déformée
`;

const DESSIN = `
vec2 point = cogl_tex_coord_in[0].st;
vec2 centre = point - taille * 0.5;
vec2 q = abs(centre) - taille * 0.5 + rayon;
float distance = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rayon;
vec2 sens = q.x > 0.0 && q.y > 0.0 ? normalize(q) : q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
float pres = clamp(1.0 + distance / BORD, 0.0, 1.0);
vec2 source = ecran.xy + point - sens * sign(centre) * pres * pres * deformation;
vec3 couleur = texture2D(cogl_sampler0, clamp(source / ecran.zw, 0.0, 1.0)).rgb;
couleur = mix(vec3(dot(couleur, vec3(0.299, 0.587, 0.114))), couleur, saturation);
couleur = mix(clamp(couleur, 0.0, 1.0), teinte.rgb, teinte.a);
cogl_color_out = vec4(couleur, 1.0) * clamp(0.5 - distance, 0.0, 1.0) * opacite;
`;

let modele = null;

// Un seul programme pour la carte graphique, copié pour chaque élément.
function nouveauPipeline() {
    if (!modele) {
        modele = Cogl.Pipeline.new(contexteCogl());
        const fragment = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, null);
        fragment.set_replace(DESSIN);
        modele.add_snippet(fragment);
        modele.set_layer_null_texture(0);
    }
    return modele.copy();
}

export function contexteCogl() {
    return global.stage.context.get_backend().get_cogl_context();
}

export function oublierModele() {
    modele = null;
}

export const Verre = GObject.registerClass(
class CupertinoVerre extends Clutter.Effect {
    // images : [{texture, x, y, width, height}], ce que chaque texture représente sur le bureau.
    // Avec une seule image, elle couvre tout l'élément. Avec plusieurs, chacune couvre son écran.
    poser(images) {
        this._images = images.map(image => {
            const pipeline = nouveauPipeline();
            pipeline.set_layer_texture(0, image.texture);
            return {...image, pipeline};
        });
        this.queue_repaint();
    }

    vfunc_set_actor(acteur) {
        this.actor?.disconnectObject(this);
        super.vfunc_set_actor(acteur);
        this._style = null;
        acteur?.connectObject('style-changed', () => (this._style = null), this);
    }

    vfunc_paint_node(noeud, contexte, drapeaux) {
        this._images?.forEach(image => this._dessiner(noeud, image));
        super.vfunc_paint_node(noeud, contexte, drapeaux);
    }

    _dessiner(noeud, image) {
        const {pipeline} = image;
        const acteur = this.actor;
        const [largeur, hauteur] = acteur.get_size();
        const [x, y] = acteur.get_transformed_position();
        const style = (this._style ??= lireStyle(acteur));
        const regler = (nom, ...v) => pipeline.set_uniform_float(pipeline.get_uniform_location(nom), v.length, 1, v);
        regler('taille', largeur, hauteur);
        regler('ecran', x - image.x, y - image.y, image.width, image.height);
        regler('teinte', ...style.teinte);
        regler('rayon', Math.min(style.rayon, largeur / 2, hauteur / 2));
        regler('saturation', style.saturation);
        regler('deformation', style.deformation);
        regler('opacite', acteur.get_paint_opacity() / 255);

        const rectangle = Clutter.PipelineNode.new(pipeline);
        let coins = [0, 0, largeur, hauteur];
        if (this._images.length > 1)
            coins = [image.x - x, image.y - y, image.x - x + image.width, image.y - y + image.height];
        const [x1, y1, x2, y2] = coins;
        rectangle.add_texture_rectangle(new Clutter.ActorBox({x1, y1, x2, y2}), ...coins);
        noeud.add_child(rectangle);
    }
});

function lireStyle(acteur) {
    const theme = acteur.get_theme_node();
    const [trouvee, c] = theme.lookup_color('-verre-teinte', false);
    const nombre = (nom, defaut) => {
        const [ok, valeur] = theme.lookup_double(nom, false);
        return ok ? valeur : defaut;
    };
    return {
        teinte: trouvee ? [c.red / 255, c.green / 255, c.blue / 255, c.alpha / 255] : [0, 0, 0, .5],
        rayon: theme.get_border_radius(St.Corner.TOPLEFT),
        saturation: nombre('-verre-saturation', 1),
        deformation: nombre('-verre-deformation', 0),
    };
}
