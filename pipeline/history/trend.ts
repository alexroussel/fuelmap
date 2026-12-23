import { decodeSeries } from '../../shared/history';
import { SCHEMA_VERSION, type HistoryFile, type StationsFile, type TrendFile } from '../../shared/schema';

/** Part des stations actuelles qui doivent déjà avoir un prix pour que la moyenne d'un jour soit comparable. */
const MIN_COVERAGE = 0.8;

/**
 * Moyenne nationale par jour (D54). Seules les stations qui vendent aujourd'hui le carburant
 * comptent : une station fermée garderait sinon son dernier prix pour toujours.
 */
export function buildTrend(files: HistoryFile[], current: StationsFile): TrendFile | null {
  const first = files[0];
  if (!first) return null;
  const { from, to, fuels, country } = first;
  const n = to - from + 1;
  const row = new Map(current.id.map((id, i) => [String(id), i]));
  const avg = fuels.map((fuel, fi) => {
    const col = current.price[current.fuels.indexOf(fuel)] ?? [];
    // Variations de la somme et du nombre de prix, cumulées ensuite jour par jour.
    const sum = new Float64Array(n + 1);
    const count = new Int32Array(n + 1);
    for (const f of files) {
      if (f.from !== from || f.to !== to) continue;
      for (const [id, item] of Object.entries(f.items)) {
        const flat = item[String(fi)];
        const i = row.get(id);
        if (!flat || i === undefined || !col[i]) continue;
        let prev = 0;
        decodeSeries(flat, from).forEach(([d, p], k) => {
          const x = Math.max(d - from, 0);
          sum[x]! += p - prev;
          if (!k) count[x]!++;
          prev = p;
        });
      }
    }
    for (let d = 1; d < n; d++) {
      sum[d]! += sum[d - 1]!;
      count[d]! += count[d - 1]!;
    }
    const enough = count[n - 1]! * MIN_COVERAGE;
    return Array.from({ length: n }, (_, d) => (count[d]! > 0 && count[d]! >= enough ? Math.round((sum[d]! / count[d]!) * 10) / 10 : 0));
  });
  return { schema: SCHEMA_VERSION, country, from, to, fuels, avg };
}
