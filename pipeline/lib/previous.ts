import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isSafeZone, paths, type CountryCode, type DetailsFile, type Meta, type StationsFile, type ZonesFile } from '../../shared/schema';
import { errMsg, fetchRetry } from './http';
import { addSchedules } from '../output';
import { log } from './log';

/**
 * Accès à la dernière publication valide (DECISIONS.md D8) :
 * - en local, les fichiers déjà présents dans le dossier de sortie ;
 * - en CI, le site en ligne (`SITE_URL`, ex. https://moi.github.io/carte-carburants/).
 */
export class Previous {
  constructor(
    private readonly outDir: string,
    private readonly siteUrl: string | null,
  ) {}

  // Chaque fichier n'est lu (ou téléchargé) qu'une fois par run.
  private readonly memo = new Map<string, Promise<Buffer | null>>();

  private read(rel: string): Promise<Buffer | null> {
    let p = this.memo.get(rel);
    if (!p) this.memo.set(rel, (p = this.load(rel)));
    return p;
  }

  private async load(rel: string): Promise<Buffer | null> {
    try {
      return await readFile(join(this.outDir, rel));
    } catch {
      /* pas de copie locale */
    }
    if (!this.siteUrl) return null;
    try {
      const res = await fetchRetry(new URL(rel, this.siteUrl).href, { label: `publication précédente ${rel}`, attempts: 2, timeoutMs: 30_000 });
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      log.warn(`publication précédente ${rel} indisponible (${errMsg(e)})`);
      return null;
    }
  }

  private async json<T>(rel: string): Promise<T | null> {
    const b = await this.read(rel);
    if (!b) return null;
    try {
      return JSON.parse(b.toString('utf8')) as T;
    } catch {
      return null;
    }
  }

  meta = () => this.json<Meta>(paths.meta);
  stations = (c: CountryCode) => this.json<StationsFile>(paths.stations(c));
  zones = (c: CountryCode) => this.json<ZonesFile>(paths.zones(c));

  /**
   * Recopie dans `outDir` tous les fichiers d'un pays de la dernière publication.
   * Renvoie false si la publication précédente est incomplète ou absente.
   */
  async restoreCountry(c: CountryCode): Promise<boolean> {
    const st = await this.read(paths.stations(c));
    const zo = await this.read(paths.zones(c));
    if (!st || !zo) return false;
    const stations = JSON.parse(st.toString('utf8')) as StationsFile;
    const files: [string, Buffer][] = [
      [paths.stations(c), st],
      [paths.zones(c), zo],
    ];
    // Fichiers venus du site publié : un code de zone inattendu annule la reprise plutôt que d'écrire
    // un chemin hors du dossier de données.
    if (!stations.zones.every(isSafeZone)) {
      log.warn(`publication précédente ${c} : code de zone invalide, reprise annulée`);
      return false;
    }
    const details: DetailsFile[] = [];
    for (const z of stations.zones) {
      const d = await this.read(paths.details(c, z));
      if (!d) return false;
      files.push([paths.details(c, z), d]);
      if (!stations.hours) details.push(JSON.parse(d.toString('utf8')) as DetailsFile);
    }
    // Publication antérieure à D53 : horaires ajoutés au fichier principal.
    if (!stations.hours) {
      addSchedules(stations, details);
      files[0]![1] = Buffer.from(JSON.stringify(stations));
    }
    for (const [rel, data] of files) {
      const file = join(this.outDir, rel);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, data);
    }
    return true;
  }
}
