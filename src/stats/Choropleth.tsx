import { useMemo } from 'preact/hooks';
import type { CountryCode } from '../../shared/schema';
import { rampColor } from '../map/layers';
import { decodeRing, type Outlines, type ZoneStat } from './compute';

interface Props {
  country: CountryCode;
  outlines: Outlines;
  stats: Map<string, ZoneStat>;
  scale: [number, number];
  selected: string | null;
  onSelect: (zone: string | null) => void;
  label: string;
}

/** Vues : la principale, et un encart pour ce qui est trop petit ou trop loin. */
const VIEWS: Record<CountryCode, { main: (z: string) => boolean; inset: { title: string; has: (z: string) => boolean } }> = {
  FR: { main: () => true, inset: { title: 'Paris et petite couronne', has: (z) => ['75', '92', '93', '94'].includes(z) } },
  ES: { main: (z) => z !== '35' && z !== '38', inset: { title: 'Canaries', has: (z) => z === '35' || z === '38' } },
};

/** Trace les zones en plan (longitudes resserrées selon la latitude moyenne) et donne leur cadre. */
function draw(rings: [string, [number, number][][]][]): { box: string; width: number; paths: [string, string][] } {
  const ys = rings.flatMap(([, r]) => r.flatMap((a) => a.map((p) => p[1])));
  const [y0, y1] = [ys.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.max(a, b))];
  const k = Math.cos((((y0 + y1) / 200) * Math.PI) / 180);
  let x0 = Infinity;
  let x1 = -Infinity;
  const paths = rings.map(([zone, r]): [string, string] => [
    zone,
    r
      .map((ring) => {
        const pts = ring.map(([x, y]) => {
          const px = x * k;
          x0 = Math.min(x0, px);
          x1 = Math.max(x1, px);
          return `${px.toFixed(1)} ${y1 - y}`;
        });
        return `M${pts.join('L')}Z`;
      })
      .join(''),
  ]);
  const m = (y1 - y0) * 0.01;
  const width = x1 - x0 + 2 * m;
  return { box: `${(x0 - m).toFixed(1)} ${-m} ${width.toFixed(1)} ${y1 - y0 + 2 * m}`, width, paths };
}

export function Choropleth({ country, outlines, stats, scale: [lo, hi], selected, onSelect, label }: Props) {
  const views = useMemo(() => {
    const all = Object.entries(outlines[country]).map(([z, r]): [string, [number, number][][]] => [z, r.map(decodeRing)]);
    const v = VIEWS[country];
    return { main: draw(all.filter(([z]) => v.main(z))), inset: draw(all.filter(([z]) => v.inset.has(z))), title: v.inset.title };
  }, [outlines, country]);

  const map = (v: ReturnType<typeof draw>, name: string) => {
    // La zone choisie est tracée en dernier, pour que son contour passe devant ses voisines.
    const paths = [...v.paths].sort((a, b) => Number(a[0] === selected) - Number(b[0] === selected));
    return (
      <svg viewBox={v.box} role="img" aria-label={name}>
        {paths.map(([zone, d]) => {
          const s = stats.get(zone);
          return (
            <path
              key={zone}
              d={d}
              class={zone === selected ? 'selected' : ''}
              fill={s ? rampColor(Math.min(Math.max((s.avg - lo) / (hi - lo), 0), 1)) : 'var(--no-data)'}
              onPointerEnter={(e) => e.pointerType === 'mouse' && onSelect(zone)}
              onClick={() => onSelect(zone)}
            />
          );
        })}
      </svg>
    );
  };

  return (
    <div class={`choropleth ${country.toLowerCase()}`}>
      {map(views.main, label)}
      <figure>
        {map(views.inset, `${label}, ${views.title}`)}
        <figcaption>{views.title}</figcaption>
      </figure>
    </div>
  );
}
