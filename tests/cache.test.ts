import { mkdtemp, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'carbu-cache-'));
  process.env.CARBU_CACHE_DIR = dir;
});

describe('cached', () => {
  it("l'âge vient de l'horodatage enregistré, pas de la date du fichier (restauration actions/cache)", async () => {
    const { cached, DAY } = await import('../pipeline/lib/cache');
    await writeFile(join(dir, 'src.csv'), 'ancien');
    await writeFile(join(dir, 'src.csv.fetched-at'), new Date(Date.now() - 10 * DAY).toISOString());
    await utimes(join(dir, 'src.csv'), new Date(), new Date()); // fichier « tout neuf » après restauration
    const fetcher = vi.fn(async () => 'nouveau');
    const r = await cached('src.csv', { maxAgeMs: 7 * DAY }, fetcher);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(r.data.toString()).toBe('nouveau');
    // Juste rafraîchi : pas de nouveau téléchargement.
    const again = await cached('src.csv', { maxAgeMs: 7 * DAY }, fetcher);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(again.refreshed).toBe(false);
  });

  it('copie périmée gardée si le réseau échoue ; erreur sans copie', async () => {
    const { cached, DAY } = await import('../pipeline/lib/cache');
    await writeFile(join(dir, 'b.json'), 'copie');
    await writeFile(join(dir, 'b.json.fetched-at'), new Date(Date.now() - 30 * DAY).toISOString());
    const down = async () => {
      throw new Error('réseau');
    };
    expect((await cached('b.json', { maxAgeMs: DAY }, down)).data.toString()).toBe('copie');
    await expect(cached('absent.json', { maxAgeMs: DAY }, down)).rejects.toThrow('réseau');
    await expect(cached('absent.json', { maxAgeMs: DAY, allowRefresh: false }, down)).rejects.toThrow('absent du cache');
  });
});
