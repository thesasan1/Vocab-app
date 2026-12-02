import { createRequire } from 'node:module';
import type { Request } from 'express';

/**
 * The visitor's country (ISO 3166-1 alpha-2) for picking the payment region (D-048).
 * A trusted edge header wins (Cloudflare's CF-IPCountry by default, set GEO_COUNTRY_HEADER for
 * another proxy); otherwise the client IP is looked up offline in the bundled GeoLite2 country data.
 * Returns null when unknown. People can always switch region by hand (VPNs are common).
 */
export function countryFor(req: Pick<Request, 'headers' | 'ip'>, headerName: string): string | null {
  const raw = req.headers[headerName.toLowerCase()];
  const header = (Array.isArray(raw) ? raw[0] : raw)?.trim().toUpperCase();
  if (header && /^[A-Z]{2}$/.test(header) && header !== 'XX' && header !== 'T1') return header;
  return lookupIp(req.ip);
}

type Lookup = (ip: string) => { country: string } | null;
let lookup: Lookup | null | undefined;

function lookupIp(ip: string | undefined): string | null {
  if (!ip) return null;
  if (lookup === undefined) {
    try {
      const require = createRequire(__filename);
      lookup = (require('geoip-country') as { lookup: Lookup }).lookup;
    } catch {
      lookup = null;
    }
  }
  const address = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  return lookup?.(address)?.country ?? null;
}
