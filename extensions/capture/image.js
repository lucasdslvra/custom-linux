// Fige l'écran et y découpe des images.
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import Shell from 'gi://Shell';
import St from 'gi://St';

// Une photo de tout l'écran. « echelle » : nombre de pixels réels par pixel de l'interface.
export async function figerEcran() {
    const [contenu, echelle] = await new Shell.Screenshot().screenshot_stage_to_content();
    return {contenu, echelle};
}

// Zone en pixels réels, ou toute la texture sans zone.
export async function decouper(texture, zone, echelle) {
    const flux = Gio.MemoryOutputStream.new_resizable();
    const pixbuf = await Shell.Screenshot.composite_to_stream(
        texture, ...zone ?? [0, 0, -1, -1], echelle, null, 0, 0, 1, flux);
    flux.close(null);
    return {pixbuf, png: flux.steal_as_bytes(), echelle};
}

export function versContenu({pixbuf}) {
    const contenu = St.ImageContent.new_with_preferred_size(pixbuf.width, pixbuf.height);
    contenu.set_bytes(
        global.stage.context.get_backend().get_cogl_context(), pixbuf.read_pixel_bytes(),
        Cogl.PixelFormat.RGBA_8888, pixbuf.width, pixbuf.height, pixbuf.rowstride);
    return contenu;
}
