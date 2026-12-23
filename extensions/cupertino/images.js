// Fabrique les images floutées : on photographie l'écran en petit, puis on floute une seule fois.
import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Mtk from 'gi://Mtk';

import {contexteCogl} from './verre.js';

// Au quart de la taille, il y a 16 fois moins de pixels à calculer, et le flou cache la différence.
const REDUCTION = .25;
const FORCE = 26; // écart type du flou, en pixels de l'écran

// Flou de Gauss dans une direction. Deux passes, une par direction, suffisent.
const DECLARATIONS = 'uniform vec2 pas; uniform float force;';
const FLOU = `
vec2 ici = cogl_tex_coord_in[0].st;
vec4 somme = texture2D(cogl_sampler0, ici);
float total = 1.0;
for (int i = 1; i <= 20; i++) {
    float poids = exp(-float(i * i) / (2.0 * force * force));
    somme += poids * (texture2D(cogl_sampler0, ici + pas * float(i)) + texture2D(cogl_sampler0, ici - pas * float(i)));
    total += 2.0 * poids;
}
cogl_color_out = vec4((somme / total).rgb, 1.0);
`;

let pipeline = null;

export function oublierPipeline() {
    pipeline = null;
}

// Image floutée de ce qui est affiché dans ce rectangle, par exemple un écran.
export function photographier({x, y, width, height}) {
    const arguments_ = [new Mtk.Rectangle({x, y, width, height}), REDUCTION];
    // Les versions récentes de GNOME (51 au moins) prennent aussi les couleurs de l'écran, avant le dernier argument.
    if (global.stage.paint_to_content.length > 3)
        arguments_.push(null);
    const photo = global.stage.paint_to_content(...arguments_, Clutter.PaintFlag.NO_CURSORS).get_texture();
    const intermediaire = passe(photo, 1 / photo.get_width(), 0);
    return {texture: passe(intermediaire, 0, 1 / photo.get_height()), x, y, width, height};
}

function passe(source, dx, dy) {
    if (!pipeline) {
        pipeline = Cogl.Pipeline.new(contexteCogl());
        const fragment = Cogl.Snippet.new(Cogl.SnippetHook.FRAGMENT, DECLARATIONS, null);
        fragment.set_replace(FLOU);
        pipeline.add_snippet(fragment);
        // Sans cela, le bord droit de l'écran déteint sur le bord gauche.
        pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
    }
    const p = pipeline.copy();
    p.set_layer_texture(0, source);
    p.set_uniform_float(p.get_uniform_location('pas'), 2, 1, [dx, dy]);
    p.set_uniform_float(p.get_uniform_location('force'), 1, 1, [FORCE * REDUCTION]);

    const texture = Cogl.Texture2D.new_with_size(contexteCogl(), source.get_width(), source.get_height());
    const cible = Cogl.Offscreen.new_with_texture(texture);
    cible.allocate();
    cible.draw_textured_rectangle(p, -1, 1, 1, -1, 0, 0, 1, 1);
    return texture;
}
