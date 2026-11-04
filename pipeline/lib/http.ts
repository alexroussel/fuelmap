import { log } from './log';

// Identifie le pipeline auprès des serveurs open data (politique d'usage d'Overpass notamment).
export const USER_AGENT = `carte-carburants/0.1 (+https://github.com/${process.env.GITHUB_REPOSITORY ?? 'local-dev'})`;

export interface FetchOptions {
  /** Libellé pour les logs. */
  label: string;
  headers?: Record<string, string>;
  method?: string;
  body?: string;
  timeoutMs?: number;
  /** Nombre d'essais au total (défaut 3). */
  attempts?: number;
  /** Délai avant le 2e essai, multiplié par 3 ensuite (défaut 2 s). */
  backoffMs?: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * fetch avec timeout, essais multiples et backoff exponentiel. Lève une erreur après le dernier échec.
 * Les réponses 4xx (hors 408/429) ne sont pas réessayées : réessayer ne changerait rien.
 */
export async function fetchRetry(url: string, opts: FetchOptions): Promise<Response> {
  const attempts = opts.attempts ?? 3;
  let delay = opts.backoffMs ?? 2000;
  let lastErr: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, {
        method: opts.method ?? 'GET',
        body: opts.body,
        headers: { 'User-Agent': USER_AGENT, ...opts.headers },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
      });
      if (res.ok) return res;
      const retriable = res.status >= 500 || res.status === 408 || res.status === 429;
      lastErr = new Error(`HTTP ${res.status} ${res.statusText}`);
      if (!retriable) break;
    } catch (e) {
      lastErr = e;
    }
    if (i < attempts) {
      log.warn(`${opts.label} : essai ${i}/${attempts} en échec (${errMsg(lastErr)}), nouvel essai dans ${delay / 1000} s`);
      await sleep(delay);
      delay *= 3;
    }
  }
  throw new Error(`${opts.label} : ${errMsg(lastErr)}`);
}

export async function fetchJson<T = unknown>(url: string, opts: FetchOptions): Promise<T> {
  const res = await fetchRetry(url, { ...opts, headers: { Accept: 'application/json', ...opts.headers } });
  return (await res.json()) as T;
}

export async function fetchBytes(url: string, opts: FetchOptions): Promise<{ bytes: Uint8Array; res: Response }> {
  const res = await fetchRetry(url, opts);
  return { bytes: new Uint8Array(await res.arrayBuffer()), res };
}

export function errMsg(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  // undici : "fetch failed" + cause (souvent une AggregateError sans message, mais avec un code).
  const cause = e.cause as (Error & { code?: string }) | undefined;
  const detail = cause instanceof Error ? cause.message || cause.code || cause.name : '';
  return detail ? `${e.message} (${detail})` : e.message;
}
