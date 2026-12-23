import { useEffect, useRef } from 'preact/hooks';
import type { Meta } from '../shared/schema';
import { ago, int } from './format';

interface Props {
  open: boolean;
  onClose: () => void;
  meta: Meta;
}

/** Fenêtre « Sources, licences et confidentialité » (mentions obligatoires des licences ouvertes). */
export function About({ open, onClose, meta }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} class="about" onClose={onClose} aria-labelledby="about-title">
      <header>
        <h2 id="about-title">Sources, licences et confidentialité</h2>
        <button type="button" class="close" aria-label="Fermer" onClick={onClose}>
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
          </svg>
        </button>
      </header>

      <h3>Données</h3>
      <ul>
        <li>
          <b>Prix des carburants en France</b> : Ministère de l'Économie et des Finances (DGCCRF), flux instantané publié sur{' '}
          <a href="https://data.economie.gouv.fr/explore/dataset/prix-des-carburants-en-france-flux-instantane-v2/" target="_blank" rel="noopener noreferrer">
            data.economie.gouv.fr
          </a>{' '}
          et{' '}
          <a href="https://www.prix-carburants.gouv.fr/rubrique/opendata/" target="_blank" rel="noopener noreferrer">
            prix-carburants.gouv.fr
          </a>
          , sous{' '}
          <a href="https://www.etalab.gouv.fr/licence-ouverte-open-licence/" target="_blank" rel="noopener noreferrer">
            Licence Ouverte 2.0 (Etalab)
          </a>
          .
        </li>
        <li>
          <b>Prix des carburants en Espagne</b> : Gouvernement d'Espagne (Ministerio para la Transición Ecológica y el Reto
          Demográfico / Ministerio de Industria), service{' '}
          <a href="https://energia.serviciosmin.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/help" target="_blank" rel="noopener noreferrer">
            Precios Carburantes
          </a>
          , données publiques réutilisables avec mention de la source. Enseigne : champ « Rótulo » du flux. L'heure de chaque prix
          et les ruptures ne sont pas publiées.
        </li>
        <li>
          <b>Enseignes des stations</b> : référentiel «&nbsp;noms et enseignes de stations-service&nbsp;» publié sur data.gouv.fr et
          données OpenStreetMap, © les contributeurs d'OpenStreetMap, sous licence{' '}
          <a href="https://opendatacommons.org/licenses/odbl/" target="_blank" rel="noopener noreferrer">
            ODbL
          </a>
          .
        </li>
        <li>
          <b>Logos des enseignes</b> : marques de leurs propriétaires respectifs, affichées uniquement pour identifier
          l'enseigne de chaque station. Icônes des sites et applications officiels, et fichiers de{' '}
          <a href="https://commons.wikimedia.org/" target="_blank" rel="noopener noreferrer">
            Wikimedia Commons
          </a>{' '}
          (domaine public ; logo Campsa sous CC BY-SA 4.0).
        </li>
        <li>
          <b>Découpage administratif</b> : API Géo (geo.api.gouv.fr), Licence Ouverte. Contours des statistiques : Natural Earth,
          domaine public.
        </li>
        <li>
          <b>Fond de carte</b> : OpenFreeMap, © OpenMapTiles, données © contributeurs OpenStreetMap. Trajets par la route : OSRM, serveur de FOSSGIS.
        </li>
      </ul>

      <h3>Fraîcheur</h3>
      <ul>
        <li>Données générées : {ago(meta.generatedAt)}.</li>
        {Object.entries(meta.countries).map(([c, m]) => (
          <li key={c}>
            {c} : flux officiel {ago(m!.sourceAt ?? m!.fetchedAt)}, {int(m!.stations)} stations ({int(m!.withPrice)} avec prix).
          </li>
        ))}
        <li>
          Les prix sont déclarés par les stations elles-mêmes : ils peuvent être anciens ou erronés. Le prix affiché à la pompe fait
          foi.
        </li>
      </ul>

      <h3>Confidentialité</h3>
      <ul>
        <li>Aucun compte, aucun cookie, aucune mesure d'audience.</li>
        <li>
          « Autour de moi » utilise la position de l'appareil dans le navigateur : elle n'est ni enregistrée, ni mise dans l'adresse
          de la page, ni envoyée à un serveur, sauf si vous touchez « Calculer par la route ».
        </li>
        <li>
          « Calculer par la route » envoie votre position, arrondie à environ 100 m, et celles des stations proches au serveur
          d'itinéraires de l'association FOSSGIS, qui garde un journal des demandes (
          <a href="https://www.fossgis.de/datenschutzerklärung" target="_blank" rel="noopener noreferrer">
            confidentialité, en allemand
          </a>
          ).
        </li>
        <li>Votre sélection (pays, zone, carburant, marques), votre plein et votre consommation sont mémorisés sur cet appareil seulement.</li>
        <li>
          Le bouton « Rafraîchir en direct » interroge l'API officielle du ministère avec les limites de la zone affichée. Le fond
          de carte est chargé depuis OpenFreeMap.
        </li>
      </ul>
    </dialog>
  );
}
