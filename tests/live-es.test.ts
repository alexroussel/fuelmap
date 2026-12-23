import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bestOf, readBundle, writeBundle } from '../pipeline/history/bundle';
import { encodeHistory, type History } from '../pipeline/history/store';
import { TILE_FUELS } from '../shared/fuels';
import { SCHEMA_VERSION } from '../shared/schema';
import { decodeStations } from '../src/data';
import { applyFuel, applyProvince, esUnits, liveOthers, oldestPrice, stampTimes } from '../src/live-es';

const PROV = ['01', '02', '03', '04', '05', '06', '07', '08'];
const OLD = Date.parse('2026-12-02T09:26:00Z');
const FECHA = '23/12/2026 13:47:08';
const NOW = Date.parse('2026-12-23T12:47:08Z');

/** Une station par province, plus une seconde en « 01 » ; gazole partout à 1,500. */
const table = () => {
  const zone = [0, 0, 1, 2, 3, 4, 5, 6, 7];
  const zeros = zone.map(() => 0);
  const t = decodeStations({
    schema: SCHEMA_VERSION, country: 'ES', generatedAt: '', fuels: [...TILE_FUELS], brands: ['repsol'], zones: PROV,
    id: zone.map((_, i) => i + 1), lat: zone.map((_, i) => 4000000 + i * 1e5), lon: zeros, brand: zeros, zone,
    commune: zeros, flags: zeros, services: zeros,
    price: TILE_FUELS.map((f) => (f === 'gazole' ? zone.map(() => 1500) : zeros)),
    time: TILE_FUELS.map(() => zeros), ruptTemp: zeros, ruptDef: zeros,
  });
  stampTimes(t, OLD);
  return t;
};
const G = TILE_FUELS.indexOf('gazole');
const rec = (id: number, more: Record<string, string>) => ({ IDEESS: String(id), Latitud: '40,0', 'Longitud (WGS84)': '-3,0', 'Tipo Venta': 'P', ...more });
const all = Int32Array.from({ length: 9 }, (_, i) => i);

describe('prix espagnols en direct (D51)', () => {
  it('province : prix, heure du relevé, autres carburants ; station disparue sans prix', () => {
    const t = table();
    const n = applyProvince(t, '01', { Fecha: FECHA, ListaEESSPrecio: [rec(1, { 'Precio Gasoleo A': '1,399', 'Precio Adblue': '0,890' })] });
    expect(n).toBe(2);
    expect(t.price[G]![0]).toBeCloseTo(1.399);
    expect(t.time[G]![0]).toBe(NOW);
    expect(t.price[G]![1]).toBeNaN();
    expect(t.price[G]![2]).toBeCloseTo(1.5); // autre province intacte
    expect(liveOthers(1)).toEqual([['AdBlue', 890, 0]]);
    expect(oldestPrice(t, G, [0])).toBe(NOW);
    expect(oldestPrice(t, G, all)).toBe(OLD);
  });
  it('carburant national : premier produit prioritaire, les autres carburants ne bougent pas', () => {
    const t = table();
    const list = (p: string) => all.reduce<ReturnType<typeof rec>[]>((a, i) => [...a, rec(i + 1, { PrecioProducto: p })], []);
    expect(applyFuel(t, 'gazole', [{ Fecha: FECHA, ListaEESSPrecio: list('1,400') }, { ListaEESSPrecio: list('1,900') }])).toBe(9);
    expect(t.price[G]![8]).toBeCloseTo(1.4);
    expect(oldestPrice(t, G, all)).toBe(NOW);
  });
  it('réponse tronquée ou inattendue : refusée, tableau intact', () => {
    const t = table();
    expect(() => applyFuel(t, 'gazole', [{ Fecha: FECHA, ListaEESSPrecio: [rec(1, { PrecioProducto: '1,4' })] }])).toThrow(/incomplète/);
    expect(() => applyFuel(t, 'gazole', [{}])).toThrow();
    expect(() => applyProvince(t, '01', { Fecha: FECHA, ListaEESSPrecio: [] })).toThrow(/incomplète/);
    expect(t.price[G]![0]).toBeCloseTo(1.5);
  });
  it('lectures : provinces si peu nombreuses, sinon carburant national + vue', () => {
    const t = table();
    const wide: [number, number, number, number] = [-10, 30, 10, 60];
    const near: [number, number, number, number] = [-1, 39.5, 1, 41.5];
    expect(esUnits(t, [0, 1, 2], 'gazole', wide)).toEqual(['prov:01', 'prov:02']);
    expect(esUnits(t, all, 'gazole', wide)).toEqual(['fuel:gazole']);
    expect(esUnits(t, all, 'gazole', near)).toEqual(['fuel:gazole', 'prov:01']);
    expect(esUnits(t, all, 'gazole', near, true)).toEqual(['prov:01']);
  });
});

describe('historique envoyé depuis un PC', () => {
  const h = (from: number, to: number): History => ({ from, to, series: new Map([[1, TILE_FUELS.map((_, i) => (i ? [] : [[from, 1500]]))]]) });
  it('aller-retour par fichier, absent -> null', async () => {
    const root = await mkdtemp(join(tmpdir(), 'carbu-'));
    expect(await readBundle(root)).toBeNull();
    await writeBundle(encodeHistory('ES', h(100, 130), new Map([[1, '01']])), root);
    expect(await readBundle(root)).toEqual(h(100, 130));
    await rm(root, { recursive: true });
  });
  it('garde le plus à jour, puis le plus long', () => {
    const [a, b, c] = [h(100, 130), h(120, 131), h(90, 130)];
    expect(bestOf(a, b)).toBe(b);
    expect(bestOf(a, c)).toBe(c);
    expect(bestOf(c, a)).toBe(c);
    expect(bestOf(null, a)).toBe(a);
  });
});
