import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { PHOTO_MAX_BYTES } from '../product-photos';

/**
 * Bulk load of goods, stage 3 (Owner, 2026-12-10): photos downloaded from a link. The server
 * fetches someone else's address, so every step is guarded against being pointed inside our own
 * network (SSRF): HTTPS only, on its usual port; the name must resolve only to public addresses,
 * and the connection goes to the very address checked (a DNS answer cannot change in between);
 * each redirect is checked again; size and time are capped. What arrives is checked by its content
 * like any uploaded photo; a copy is stored and the link is kept only as where it came from.
 */

export const LINK_TIMEOUT_MS = 8_000;
export const MAX_REDIRECTS = 3;
/** Links in one import, and the time all of them may take: the preview has to answer. */
export const MAX_LINKS = 100;
export const LINKS_DEADLINE_MS = 45_000;
export const URL_MAX_LENGTH = 2_000;

export class LinkError extends Error {}

const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv6');
}

/** True for an address on the public Internet; private, local, reserved and metadata ones are not. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  if (family !== 6) return false;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]);
  return !blocked.check(address, 'ipv6');
}

/** A link people may give: HTTPS, usual port, no user or password. Throws LinkError otherwise. */
export function checkLink(text: string): URL {
  if (text.length > URL_MAX_LENGTH) throw new LinkError('el link es demasiado largo.');
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new LinkError('no es un link válido.');
  }
  if (url.protocol !== 'https:') throw new LinkError('solo se aceptan links https.');
  if (url.username || url.password)
    throw new LinkError('el link no puede llevar usuario ni clave.');
  if (url.port && url.port !== '443') throw new LinkError('el link no puede usar otro puerto.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublicAddress(host)) {
    throw new LinkError('el link apunta a una dirección interna.');
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) {
    throw new LinkError('el link apunta a una dirección interna.');
  }
  return url;
}

export type Address = { address: string; family: number };

/** One HTTP exchange, against a given (checked) address. */
export type Exchange = (
  url: URL,
  address: Address,
  options: { timeoutMs: number; maxBytes: number },
) => Promise<{ status: number; location: string | null; body: Buffer }>;

export type LinkDeps = {
  resolve: (host: string) => Promise<Address[]>;
  exchange: Exchange;
};

/** Downloads a photo from a link, checking every hop. Throws LinkError with the reason. */
export async function downloadLink(
  text: string,
  deps: LinkDeps = defaultDeps,
  limits = { timeoutMs: LINK_TIMEOUT_MS, maxBytes: PHOTO_MAX_BYTES },
): Promise<Buffer> {
  let url = checkLink(text);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    let addresses: Address[];
    if (isIP(host)) {
      addresses = [{ address: host, family: isIP(host) }];
    } else {
      try {
        addresses = await deps.resolve(host);
      } catch {
        throw new LinkError('no encontramos ese sitio.');
      }
    }
    // Every address must be public: a name with one internal answer is refused whole.
    if (!addresses.length || addresses.some((a) => !isPublicAddress(a.address))) {
      throw new LinkError('el link apunta a una dirección interna.');
    }
    const answer = await deps.exchange(url, addresses[0], limits);
    if ([301, 302, 303, 307, 308].includes(answer.status)) {
      if (!answer.location) throw new LinkError('el sitio redirige a ningún lado.');
      let next: string;
      try {
        next = new URL(answer.location, url).toString();
      } catch {
        throw new LinkError('el sitio redirige a un link inválido.');
      }
      url = checkLink(next);
      continue;
    }
    if (answer.status !== 200) throw new LinkError(`el sitio respondió ${answer.status}.`);
    return answer.body;
  }
  throw new LinkError('el link redirige demasiadas veces.');
}

const exchange: Exchange = (url, address, options) =>
  new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: 'GET',
        agent: false,
        headers: { 'User-Agent': 'Wapsell-Importador/1.0', Accept: 'image/*' },
        // Connect to the address already checked; TLS still verifies the site's own name.
        lookup: (_host, opts, callback) => {
          if ((opts as { all?: boolean }).all) {
            (callback as (e: null, a: Address[]) => void)(null, [address]);
          } else {
            (callback as (e: null, a: string, f: number) => void)(
              null,
              address.address,
              address.family,
            );
          }
        },
        timeout: options.timeoutMs,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === 'string' ? res.headers.location : null;
        if (status !== 200) {
          res.resume();
          resolve({ status, location, body: Buffer.alloc(0) });
          return;
        }
        const declared = Number(res.headers['content-length'] ?? 0);
        if (declared > options.maxBytes) {
          req.destroy();
          reject(new LinkError('la foto pesa más de 5 MB.'));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > options.maxBytes) {
            req.destroy();
            reject(new LinkError('la foto pesa más de 5 MB.'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve({ status, location, body: Buffer.concat(chunks) }));
        res.on('error', () => reject(new LinkError('se cortó la descarga.')));
      },
    );
    const timer = setTimeout(() => {
      req.destroy();
      reject(new LinkError('el sitio tardó demasiado.'));
    }, options.timeoutMs);
    req.on('close', () => clearTimeout(timer));
    req.on('timeout', () => {
      req.destroy();
      reject(new LinkError('el sitio tardó demasiado.'));
    });
    req.on('error', (error) => {
      if (error instanceof LinkError) reject(error);
      else reject(new LinkError('no pudimos conectarnos al sitio.'));
    });
    req.end();
  });

const defaultDeps: LinkDeps = {
  resolve: async (host) => lookup(host, { all: true, verbatim: true }),
  exchange,
};
