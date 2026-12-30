import { Injectable, Logger } from '@nestjs/common';

export type Point = { lat: number; lng: number };
/** What is left to ride along the streets, from the courier to the door; `plan` changes when it is planned again. */
export type StreetRoute = { puntos: Point[]; km: number; plan: number };

const TIMEOUT_MS = 1_500;
/** After the engine fails, nobody waits for it again until this passes. */
const REST_MS = 30_000;
/** Further than this from the planned path, the courier took another street: plan again. */
const OFF_ROUTE_M = 60;
/** A place this far from any street has no route worth drawing. */
const MAX_TO_STREET_M = 500;
/** Routes kept in memory, one per delivery on its way. */
const KEPT = 500;

const M_PER_DEGREE = 111_195;

/** Metres east and north of `origin`: flat, exact enough within a city. */
const flat = (origin: Point, p: Point) => ({
  x: (p.lng - origin.lng) * M_PER_DEGREE * Math.cos((origin.lat * Math.PI) / 180),
  y: (p.lat - origin.lat) * M_PER_DEGREE,
});

const metres = (a: Point, b: Point) => {
  const { x, y } = flat(a, b);
  return Math.hypot(x, y);
};

/** The part of the path still ahead of `at`, and how far `at` is from the path. */
export function ahead(path: Point[], at: Point): { rest: Point[]; away: number } {
  let best = { away: Infinity, rest: path };
  for (let i = 1; i < path.length; i++) {
    const a = flat(at, path[i - 1]);
    const b = flat(at, path[i]);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const long = dx * dx + dy * dy;
    const t = long === 0 ? 0 : Math.min(1, Math.max(0, -(a.x * dx + a.y * dy) / long));
    const away = Math.hypot(a.x + dx * t, a.y + dy * t);
    if (away < best.away) {
      const on = {
        lat: path[i - 1].lat + (path[i].lat - path[i - 1].lat) * t,
        lng: path[i - 1].lng + (path[i].lng - path[i - 1].lng) * t,
      };
      best = { away, rest: [on, ...path.slice(i)] };
    }
  }
  return best;
}

type OsrmAnswer = {
  code?: string;
  routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
  waypoints?: Array<{ distance?: number }>;
};

/**
 * SSD-FUL-001 D-FUL-07 B — the courier's likely way along the streets, respecting their
 * direction, from Wapsell's own OSRM engine (OpenStreetMap data). ROUTES_URL says where it is;
 * without it, or when it fails, there is no route and the screens keep their straight line.
 * It is asked once per delivery, and again only when the courier leaves the planned path.
 */
@Injectable()
export class StreetRoutesService {
  private readonly logger = new Logger(StreetRoutesService.name);
  private readonly planned = new Map<string, { to: Point; path: Point[]; plan: number }>();
  private restUntil = 0;

  async left(orderId: string, from: Point | null, to: Point | null): Promise<StreetRoute | null> {
    const base = process.env.ROUTES_URL;
    if (!base || !from || !to) return null;
    const known = this.planned.get(orderId);
    if (known?.to.lat === to.lat && known.to.lng === to.lng) {
      const { rest, away } = ahead(known.path, from);
      if (away <= OFF_ROUTE_M) return this.drawn(from, rest, to, known.plan);
    }
    if (Date.now() < this.restUntil) return null;
    const path = await this.ask(base, from, to);
    if (!path) return null;
    this.planned.delete(orderId);
    const plan = Date.now();
    this.planned.set(orderId, { to, path, plan });
    if (this.planned.size > KEPT) this.planned.delete(this.planned.keys().next().value as string);
    return this.drawn(from, path, to, plan);
  }

  private drawn(from: Point, path: Point[], to: Point, plan: number): StreetRoute {
    const puntos = [from, ...path, to];
    const total = puntos.slice(1).reduce((sum, p, i) => sum + metres(puntos[i], p), 0);
    return { puntos, km: total / 1000, plan };
  }

  private async ask(base: string, from: Point, to: Point): Promise<Point[] | null> {
    try {
      const response = await fetch(
        new URL(
          `/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
          base,
        ).href,
        { signal: AbortSignal.timeout(TIMEOUT_MS) },
      );
      // 400 is an answer too: «no way between these two places».
      if (!response.ok && response.status !== 400) throw new Error(`respondió ${response.status}`);
      const answer = (await response.json()) as OsrmAnswer;
      const line = answer.routes?.[0]?.geometry?.coordinates;
      if (answer.code !== 'Ok' || !line || line.length < 2) return null;
      if (answer.waypoints?.some((w) => (w.distance ?? 0) > MAX_TO_STREET_M)) return null;
      return line.map(([lng, lat]) => ({ lat, lng }));
    } catch (error) {
      this.restUntil = Date.now() + REST_MS;
      // Never the places: they are somebody's address.
      this.logger.warn(`Rutas por calles: ${error instanceof Error ? error.message : 'falló'}`);
      return null;
    }
  }
}
