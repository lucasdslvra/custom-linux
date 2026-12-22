// Les sorties audio, telles que GNOME les voit : casque, haut-parleurs, écran, Bluetooth…
import GLib from 'gi://GLib';
import Gvc from 'gi://Gvc';

const ATTENTE = 10; // secondes laissées à la sortie d'un écran pour apparaître

export class Son {
    constructor(surChangement) {
        this._surChangement = surChangement;
        this._sorties = new Map();
        this._active = null;
        this._attente = 0;
        // Sa propre connexion : celle de GNOME a déjà annoncé ses sorties et ne les répète pas.
        this._controle = new Gvc.MixerControl({name: 'Écrans et son'});
        this._signaux = [
            this._controle.connect('output-added', (_c, id) => this._ajouter(id)),
            this._controle.connect('output-removed', (_c, id) => {
                this._sorties.delete(id);
                this._surChangement();
            }),
            this._controle.connect('active-output-update', (_c, id) => {
                this._active = id;
                this._surChangement();
            }),
        ];
        this._controle.open();
    }

    destroy() {
        this._oublierAttente();
        for (const signal of this._signaux)
            this._controle.disconnect(signal);
        this._controle.close();
        this._controle = null;
    }

    // [{id, cle, nom, detail, icone, active}]
    get sorties() {
        return [...this._sorties].map(([id, s]) => ({id, ...s, active: id === this._active}));
    }

    get active() {
        return this.sorties.find(s => s.active) ?? null;
    }

    choisir(id) {
        this._oublierAttente();
        const sortie = this._controle.lookup_output_id(id);
        if (sortie)
            this._controle.change_output(sortie);
    }

    // Le son d'un écran n'existe qu'une fois l'écran allumé : on l'attend un peu.
    choisirParCle(cle) {
        this._oublierAttente();
        const sortie = this.sorties.find(s => s.cle === cle);
        if (sortie) {
            this.choisir(sortie.id);
            return;
        }
        this._voulue = cle;
        this._attente = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, ATTENTE, () => {
            this._attente = 0;
            this._voulue = null;
            return GLib.SOURCE_REMOVE;
        });
    }

    _ajouter(id) {
        const sortie = this._controle.lookup_output_id(id);
        if (!sortie)
            return;
        const nom = sortie.description ?? '', detail = sortie.origin ?? '';
        const cle = `${nom}|${detail}`;
        this._sorties.set(id, {cle, nom: nom || detail, detail: nom ? detail : '', icone: sortie.get_gicon()});
        if (cle === this._voulue)
            this.choisir(id);
        this._surChangement();
    }

    _oublierAttente() {
        if (this._attente)
            GLib.source_remove(this._attente);
        this._attente = 0;
        this._voulue = null;
    }
}
