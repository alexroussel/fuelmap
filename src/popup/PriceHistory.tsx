import { useEffect, useState } from 'preact/hooks';
import { FUELS, type FuelCode } from '../../shared/fuels';
import { seriesOf, todayIn, type Point } from '../../shared/history';
import type { CountryCode, HistoryFile } from '../../shared/schema';
import { loadHistory } from '../details';
import { PriceChart } from '../PriceChart';

interface Props {
  country: CountryCode;
  zone: string;
  id: number;
  fuel: FuelCode;
  /** Prix actuel (€/L), NaN en rupture ou non vendu : prolonge la courbe jusqu'à aujourd'hui. */
  price: number;
}

/** Section dépliable de la popup : le fichier du département n'est chargé qu'à l'ouverture. */
export function PriceHistory(props: Props) {
  const { country, zone } = props;
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<HistoryFile | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open || file) return;
    let alive = true;
    setFailed(false);
    loadHistory(country, zone)
      .then((f) => alive && setFile(f))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [open, country, zone]);

  return (
    <details class="more" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Historique des prix</summary>
      {open && (file ? <Chart {...props} file={file} /> : <p class="muted small">{failed ? 'Historique indisponible pour le moment.' : 'Chargement…'}</p>)}
    </details>
  );
}

function Chart({ file, country, id, fuel, price }: Props & { file: HistoryFile }) {
  const today = todayIn(country === 'ES' ? 'Europe/Madrid' : 'Europe/Paris');
  const known = !Number.isNaN(price);
  // L'historique s'arrête hier : le prix affiché dans la popup donne le point du jour.
  const all: Point[] = seriesOf(file, id, fuel).filter(([d]) => d < today);
  if (known) all.push([today, Math.round(price * 1000)]);
  const label = FUELS[fuel].label;
  return (
    <PriceChart all={all} start={file.from} to={known ? today : file.to} today={today} label={label} empty={`Pas d'historique pour le ${label} dans cette station.`} />
  );
}
