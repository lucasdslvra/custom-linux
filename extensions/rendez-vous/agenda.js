// Programme à part, lancé par l'extension : il lit les calendriers de GNOME et écrit la liste des
// rendez-vous, une ligne de JSON à chaque changement. S'il plante, la session n'est pas touchée.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GioUnix from 'gi://GioUnix';
import System from 'system';

import {trouverLien} from './liens.js';

const JOURS = 7;
const RELECTURE = 5 * 60; // secondes
const LOCAUX = ['local', 'contacts', 'birthdays', 'weather'];

let ECal, EDataServer, ICalGLib;
try {
    ECal = (await import('gi://ECal')).default;
    EDataServer = (await import('gi://EDataServer')).default;
    ICalGLib = (await import('gi://ICalGLib')).default;
} catch (e) {
    printerr(`Prochain rendez-vous : ${e.message}`);
    print(JSON.stringify({erreur: 'bibliotheque'}));
    System.exit(0);
}

Gio._promisify(ECal.Client, 'connect', 'connect_finish');
Gio._promisify(ECal.Client.prototype, 'get_view', 'get_view_finish');
Gio._promisify(EDataServer.SourceRegistry, 'new', 'new_finish');
Gio._promisify(Gio.DataInputStream.prototype, 'read_line_async', 'read_line_finish_utf8');

class Agenda {
    constructor(registre) {
        this._registre = registre;
        this._calendriers = new Map(); // identifiant de la source → calendrier ouvert
        this._attentes = {};
        this._derniere = null;
        for (const signal of ['source-added', 'source-removed', 'source-changed', 'source-enabled', 'source-disabled'])
            registre.connect(signal, () => this._bientot('_ouvrir', 300));
        GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, RELECTURE, () => {
            this._ouvrir();
            this._ecrire();
            return GLib.SOURCE_CONTINUE;
        });
        this._ouvrir();
        // Sans calendrier qui répond, l'extension reçoit quand même une liste vide.
        this._bientot('_ecrire', 3000);
    }

    // Demande aux serveurs les rendez-vous ajoutés depuis la dernière synchronisation.
    actualiser() {
        for (const {client} of this._calendriers.values()) {
            if (client?.check_refresh_supported())
                client.refresh(null, (c, resultat) => tenter(() => c.refresh_finish(resultat)));
        }
    }

    fermer() {
        for (const uid of [...this._calendriers.keys()])
            this._fermer(uid);
        // À faire avant la fin du programme : gjs plante s'il doit fermer le registre lui-même.
        this._registre.run_dispose();
    }

    _bientot(methode, delai) {
        if (this._attentes[methode])
            GLib.source_remove(this._attentes[methode]);
        this._attentes[methode] = GLib.timeout_add(GLib.PRIORITY_DEFAULT, delai, () => {
            this._attentes[methode] = 0;
            this[methode]();
            return GLib.SOURCE_REMOVE;
        });
    }

    // Suit les calendriers cochés dans l'appli Agenda.
    _ouvrir() {
        const extension = EDataServer.SOURCE_EXTENSION_CALENDAR;
        const jour = GLib.DateTime.new_now_local().format('%F');
        const sources = new Map();
        this._comptes = false;
        for (const source of this._registre.list_enabled(extension)) {
            const reglages = source.get_extension(extension);
            this._comptes ||= !LOCAUX.includes(reglages.get_backend_name());
            if (reglages.get_selected())
                sources.set(source.get_uid(), source);
        }
        for (const [uid, calendrier] of this._calendriers) {
            // La surveillance couvre une période fixe : on la refait chaque jour.
            if (!sources.has(uid) || calendrier.jour !== jour)
                this._fermer(uid);
        }
        for (const [uid, source] of sources) {
            if (this._calendriers.has(uid))
                continue;
            const calendrier = {source, jour};
            this._calendriers.set(uid, calendrier);
            this._brancher(uid, calendrier).catch(e => {
                printerr(`Prochain rendez-vous : ${source.get_display_name()} : ${e.message}`);
                // Nouvel essai à la prochaine relecture.
                if (this._calendriers.get(uid) === calendrier)
                    this._fermer(uid);
            });
        }
        this._bientot('_ecrire', 300);
    }

    async _brancher(uid, calendrier) {
        const client = await ECal.Client.connect(calendrier.source, ECal.ClientSourceType.EVENTS, 10, null);
        if (this._calendriers.get(uid) !== calendrier)
            return;
        client.set_default_timezone(zoneLocale());
        calendrier.client = client;
        calendrier.adresse = tenter(() => client.get_backend_property_sync('cal-email-address', null)[1]);
        calendrier.mort = client.connect('backend-died', () => {
            this._fermer(uid);
            this._bientot('_ouvrir', 2000);
        });
        this._bientot('_ecrire', 100);

        const [debut, fin] = periode().map(t => ECal.isodate_from_time_t(t));
        const [vue] = await client.get_view(
            `(occur-in-time-range? (make-time "${debut}") (make-time "${fin}"))`, null);
        if (this._calendriers.get(uid) !== calendrier)
            return;
        calendrier.vue = vue;
        for (const signal of ['objects-added', 'objects-modified', 'objects-removed'])
            vue.connect(signal, () => this._bientot('_ecrire', 300));
        vue.start();
    }

    _fermer(uid) {
        const {client, vue, mort} = this._calendriers.get(uid) ?? {};
        this._calendriers.delete(uid);
        if (vue)
            tenter(() => vue.stop());
        if (mort)
            client.disconnect(mort);
    }

    _ecrire() {
        const trouves = new Map();
        for (const [uid, calendrier] of this._calendriers) {
            if (!calendrier.client)
                continue;
            for (const evenement of tenter(() => lire(uid, calendrier)) ?? []) {
                // Une réunion présente dans deux calendriers n'est montrée qu'une fois.
                const cle = `${evenement.uid} ${evenement.debut}`;
                if (!trouves.has(cle) || (evenement.lien && !trouves.get(cle).lien))
                    trouves.set(cle, evenement);
            }
        }
        const evenements = [...trouves.values()].sort((a, b) =>
            a.debut - b.debut || Boolean(b.lien) - Boolean(a.lien) || a.titre.localeCompare(b.titre));
        const ligne = JSON.stringify({comptes: this._comptes, evenements});
        if (ligne !== this._derniere)
            print(ligne);
        this._derniere = ligne;
    }
}

function lire(identifiant, {client, adresse, source}) {
    const calendrier = source.get_display_name();
    const couleur = source.get_extension(EDataServer.SOURCE_EXTENSION_CALENDAR).get_color();
    const evenements = [];
    const [debut, fin] = periode();
    client.generate_instances_sync(debut, fin, null, (evenement, de, a) => {
        const lu = tenter(() => {
            if (annule(evenement) || refuse(evenement, adresse))
                return null;
            const jour = de.is_date();
            const uid = evenement.get_uid();
            const [d, f] = [secondes(de), secondes(a)];
            return {
                id: `${identifiant} ${uid} ${d}`,
                uid,
                titre: evenement.get_summary()?.trim() || 'Sans titre',
                debut: d * 1000,
                fin: f * 1000,
                jour,
                lieu: evenement.get_location()?.trim() ?? '',
                ...lienDe(evenement),
                couleur,
                calendrier,
            };
        });
        if (lu && lu.fin > debut * 1000)
            evenements.push(lu);
        return true;
    });
    return evenements;
}

function annule(evenement) {
    return proprietes(evenement, 'STATUS').some(p => p.get_value_as_string() === 'CANCELLED');
}

// Invitation refusée par le propriétaire du calendrier.
function refuse(evenement, adresse) {
    if (!adresse)
        return false;
    return proprietes(evenement, 'ATTENDEE').some(p =>
        p.get_attendee()?.replace(/^mailto:/i, '').toLowerCase() === adresse.toLowerCase() &&
        p.get_parameter_as_string('PARTSTAT') === 'DECLINED');
}

function lienDe(evenement) {
    // Google et Outlook rangent le lien dans leurs propres champs.
    const propres = proprietes(evenement, 'X')
        .filter(p => /^X-(GOOGLE-CONFERENCE|MICROSOFT-.*(MEETING|CONF|LINK))/i.test(p.get_x_name() ?? ''))
        .map(p => p.get_x());
    const lieu = evenement.get_location();
    const adresses = proprietes(evenement, 'URL').map(p => p.get_url());
    const descriptions = proprietes(evenement, 'DESCRIPTION').map(p => p.get_description());
    return trouverLien([...propres, lieu, ...adresses, ...descriptions], lieu, adresse => tenter(() => {
        const uri = GLib.Uri.parse(adresse, GLib.UriFlags.ENCODED | GLib.UriFlags.PARSE_RELAXED);
        return {
            adresse,
            hote: uri.get_host().toLowerCase(),
            chemin: uri.get_path(),
            parametre: nom => {
                const valeur = uri.get_query()?.split('&').find(p => p.startsWith(`${nom}=`));
                return valeur && decodeURIComponent(valeur.slice(nom.length + 1));
            },
        };
    }, false));
}

function proprietes(evenement, genre) {
    const type = ICalGLib.PropertyKind[`${genre}_PROPERTY`];
    const liste = [];
    for (let p = evenement.get_first_property(type); p; p = evenement.get_next_property(type))
        liste.push(p);
    return liste;
}

// Une date sans heure commence à minuit, ici.
function secondes(temps) {
    const zone = temps.is_date() ? null : temps.get_timezone();
    return temps.as_timet_with_zone(zone ?? zoneLocale());
}

function zoneLocale() {
    return ECal.util_get_system_timezone() ?? ICalGLib.Timezone.get_utc_timezone();
}

function periode() {
    const maintenant = GLib.DateTime.new_now_local();
    const minuit = GLib.DateTime.new_local(...maintenant.get_ymd(), 0, 0, 0);
    return [maintenant.to_unix(), minuit.add_days(JOURS).to_unix()];
}

function tenter(action, signaler = true) {
    try {
        return action();
    } catch (e) {
        if (signaler)
            printerr(`Prochain rendez-vous : ${e.message}`);
        return null;
    }
}

// L'extension écrit « actualiser » sur l'entrée, et la ferme quand elle s'arrête.
async function ecouter(agenda) {
    const entree = new Gio.DataInputStream({base_stream: new GioUnix.InputStream({fd: 0})});
    for (;;) {
        const [ligne] = await entree.read_line_async(GLib.PRIORITY_DEFAULT, null);
        if (ligne === null) {
            agenda.fermer();
            return;
        }
        agenda.actualiser();
    }
}

// System.exit() attend la fin de la boucle quand il est appelé depuis une promesse : on arrête la boucle.
const boucle = new GLib.MainLoop(null, false);
let code = 0;
EDataServer.SourceRegistry.new(null)
    .then(registre => ecouter(new Agenda(registre)))
    .catch(e => {
        printerr(`Prochain rendez-vous : ${e.message}`);
        code = 1;
    })
    .finally(() => boucle.quit());
await boucle.runAsync();
System.exit(code);
