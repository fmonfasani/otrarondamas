import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MLMap, Marker, PopupOptions } from 'maplibre-gl';
import type { Protocol } from 'pmtiles';
import { ZONE_RADIUS_M, circleRing, type LatLng } from '~/utils/map';
import type { MapTheme } from '~/utils/map-style';
import { PIN_ICONS, editLabel, pinClass, type PinKind } from '~/utils/map-pins';

export type MapPin = LatLng & { id: string; label: string; href?: string; zona?: boolean; detail?: string; tipo?: PinKind };

export type MapCourier = LatLng & { id: string; label: string };

type Props = Readonly<{
  center: LatLng;
  zoom: number;
  pins?: MapPin[];
  /** The draggable pin, the store's or the customer's address; every move is reported. */
  editable?: (LatLng & { zona: boolean; tipo: PinKind }) | null;
  onMove?: (point: LatLng) => void;
  /** The customer's own place («cerca mío»), as a blue dot. */
  me?: LatLng | null;
  label: string;
  className?: string;
  /** Where Wapsell's own map is read (the route's loader says). */
  tiles: string | null;
  theme?: MapTheme;
  /** Fase 5: the path the courier already did, drawn as a line, and where they are now. */
  route?: LatLng[];
  courier?: LatLng | null;
  /** Several couriers at once (the store's map), each with its name. */
  couriers?: MapCourier[];
  /** What is left to do: dashed lines, one per delivery, along the streets when the way is known. */
  pending?: LatLng[][];
  /** Frames these places instead of using center and zoom; again when `fitKey` changes. */
  fit?: LatLng[];
  fitKey?: string;
}>;

type Maplibre = typeof import('maplibre-gl');
/** MapLibre is published as UMD: a dynamic import may hand it under `default`. */
const loadMaplibre = async (): Promise<Maplibre> => {
  const mod = (await import('maplibre-gl')) as Maplibre & { default?: Maplibre };
  return typeof mod.Map === 'function' ? mod : (mod.default as Maplibre);
};

/** One reader of the pmtiles:// archives for the whole page. */
let protocol: Protocol | null = null;
const HEADER_TIMEOUT_MS = 8000;

/** Can our file be read? (Until nginx serves it, or when it fails, the map uses OpenStreetMap.) */
async function ownMapReady(ml: Maplibre, url: string): Promise<boolean> {
  try {
    const pmtiles = await import('pmtiles');
    if (!protocol) {
      protocol = new pmtiles.Protocol();
      ml.addProtocol('pmtiles', protocol.tile);
    }
    const archive = protocol.get(url) ?? new pmtiles.PMTiles(url);
    protocol.add(archive);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('El mapa tardó demasiado')), HEADER_TIMEOUT_MS);
    });
    await Promise.race([archive.getHeader(), late]).finally(() => clearTimeout(timer));
    return true;
  } catch {
    return false;
  }
}

/**
 * The pages speak OpenStreetMap's zoom (256 px tiles, as with Leaflet: 4 is Argentina, 14 a
 * neighbourhood, 17 a door). MapLibre counts 512 px tiles: the same view is one level less.
 */
const glZoom = (zoom: number) => Math.max(0, zoom - 1);

const ZONES = 'wapsell-zonas';
const ROUTE = 'wapsell-recorrido';
const PENDING = 'wapsell-falta';
const CORAL = '#f68677';
const BLUE = '#6a9bcc';
/** The courier's dot glides to its new place instead of jumping. */
const GLIDE_MS = 1200;
/** The teardrop pin's tip sits 7 px below its 32 px box: lift it so the tip marks the place. */
const PIN_OFFSET: [number, number] = [0, -7];
/** Its round head then spans 39 px to 7 px above the place: bubbles open clear of it. */
const POPUP_OFFSET: PopupOptions['offset'] = {
  center: [0, -23],
  top: [0, 4],
  'top-left': [0, 4],
  'top-right': [0, 4],
  bottom: [0, -40],
  'bottom-left': [0, -40],
  'bottom-right': [0, -40],
  left: [18, -23],
  right: [-18, -23],
};

/** The drawing inside a pin: a shop front or a house. */
function pinIcon(tipo: PinKind): SVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PIN_ICONS[tipo]);
  svg.append(path);
  return svg;
}

function pinElement(kind: '' | 'is-edit' | 'is-me' | 'is-courier', label: string, role: 'button' | 'img', tipo?: PinKind): HTMLElement {
  const el = document.createElement('div');
  el.className = pinClass(kind, tipo);
  el.setAttribute('aria-label', label);
  el.setAttribute('role', role);
  el.title = label;
  const head = document.createElement('span');
  if (tipo) head.append(pinIcon(tipo));
  el.append(head);
  return el;
}

/** The pin's bubble, built from text (never from HTML). */
function popupNode(pin: MapPin): HTMLElement {
  const root = document.createElement('div');
  const name = document.createElement('b');
  name.textContent = pin.label;
  root.append(name);
  if (pin.detail) {
    const detail = document.createElement('small');
    detail.textContent = pin.detail;
    root.append(document.createElement('br'), detail);
  }
  if (pin.href) {
    const link = document.createElement('a');
    link.href = pin.href;
    link.textContent = 'Ver la tienda';
    root.append(document.createElement('br'), link);
  }
  return root;
}

/** Fase 5: the courier's path, an orange line under the pins. */
function addRouteLayer(m: MLMap) {
  if (m.getSource(ROUTE)) return;
  m.addSource(ROUTE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  m.addLayer({
    id: ROUTE,
    type: 'line',
    source: ROUTE,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': CORAL, 'line-width': 5 },
  });
}

/** What is left of each delivery, under the path and the pins. */
function addPendingLayer(m: MLMap) {
  if (m.getSource(PENDING)) return;
  m.addSource(PENDING, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  m.addLayer({
    id: PENDING,
    type: 'line',
    source: PENDING,
    layout: { 'line-cap': 'round' },
    paint: { 'line-color': BLUE, 'line-width': 4, 'line-dasharray': [0.5, 2] },
  });
}

/** Moves a marker smoothly; at once for people who asked for less motion, or after a long jump. */
function glide(marker: Marker, to: LatLng) {
  const from = marker.getLngLat();
  const far = Math.abs(from.lat - to.lat) + Math.abs(from.lng - to.lng) > 0.02;
  if (far || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    marker.setLngLat([to.lng, to.lat]);
    return () => undefined;
  }
  const start = performance.now();
  let frame = 0;
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / GLIDE_MS);
    marker.setLngLat([from.lng + (to.lng - from.lng) * t, from.lat + (to.lat - from.lat) * t]);
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

function zoneFeature(center: LatLng, opacity: number, id: string | null): GeoJSON.Feature<GeoJSON.Polygon> {
  return { type: 'Feature', properties: { id, opacidad: opacity }, geometry: { type: 'Polygon', coordinates: [circleRing(center, ZONE_RADIUS_M)] } };
}

/** The zones' layer: soft orange circles; tapping one tells whose it is. */
function addZoneLayer(m: MLMap, ml: Maplibre, pinById: (id: unknown) => MapPin | undefined) {
  m.addSource(ZONES, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  m.addLayer({ id: `${ZONES}-fill`, type: 'fill', source: ZONES, paint: { 'fill-color': CORAL, 'fill-opacity': ['get', 'opacidad'] } });
  m.addLayer({ id: `${ZONES}-line`, type: 'line', source: ZONES, paint: { 'line-color': CORAL, 'line-width': 1 } });
  m.on('click', `${ZONES}-fill`, (e) => {
    const pin = pinById(e.features?.[0]?.properties?.id);
    if (pin) new ml.Popup({ offset: 6 }).setLngLat(e.lngLat).setDOMContent(popupNode(pin)).addTo(m);
  });
  m.on('mouseenter', `${ZONES}-fill`, () => {
    m.getCanvas().style.cursor = 'pointer';
  });
  m.on('mouseleave', `${ZONES}-fill`, () => {
    m.getCanvas().style.cursor = '';
  });
}

/** A place of interest whose kind has no icon in the sheet keeps its name, without an icon. */
function quietMissingIcons(m: MLMap) {
  m.on('styleimagemissing', (e) => {
    if (!m.hasImage(e.id)) m.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
  });
}

/** A map that cannot load a piece says so once in the console, not once per piece. */
function warnOnce(m: MLMap) {
  let warned = false;
  m.on('error', (e) => {
    if (warned) return;
    warned = true;
    console.warn('Mapa:', e.error?.message ?? e);
  });
}

/**
 * OR-B4-054 — Wapsell's own map (MapLibre over our Protomaps extract, OpenStreetMap when our
 * file cannot be read), only in the browser: the server renders an empty box of the same size.
 * Pins are Wapsell's drops, with a shop front for the store and a house for the address; a store that shows only its zone is a soft circle, never a
 * dot on a door.
 */
export function WapsellMap({
  center,
  zoom,
  pins = [],
  editable = null,
  onMove,
  me = null,
  label,
  className = '',
  tiles,
  theme = 'claro',
  route = [],
  courier = null,
  couriers = [],
  pending = [],
  fit,
  fitKey = '',
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const lib = useRef<Maplibre | null>(null);
  const markers = useRef<Marker[]>([]);
  const riders = useRef(new Map<string, { marker: Marker; stop: () => void }>());
  const onRoad = courier ? [...couriers, { ...courier, id: 'repartidor', label: 'El repartidor' }] : couriers;
  const [source, setSource] = useState<'cargando' | 'propio' | 'osm'>('cargando');
  const [failed, setFailed] = useState(false);
  const moveRef = useRef(onMove);
  moveRef.current = onMove;
  const latest = useRef({ pins, editable, me, center, zoom, route, pending, fit, riders: onRoad });
  latest.current = { pins, editable, me, center, zoom, route, pending, fit, riders: onRoad };

  // Create the map (again only if the file or the style changes).
  useEffect(() => {
    let cancelled = false;
    let created: MLMap | null = null;
    void (async () => {
      try {
        const [ml, styles] = await Promise.all([loadMaplibre(), import('~/utils/map-style')]);
        const origin = window.location.origin;
        const url = styles.tilesAddress(tiles, origin);
        const own = url ? await ownMapReady(ml, url) : false;
        if (cancelled || !box.current) return;
        const at = latest.current;
        const m = new ml.Map({
          container: box.current,
          style: own && url ? styles.ownStyle(url, origin, theme) : styles.osmStyle(theme),
          center: [at.center.lng, at.center.lat],
          zoom: glZoom(at.zoom),
          maxZoom: glZoom(19),
          locale: styles.MAP_UI_ES,
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
        });
        created = m;
        m.touchZoomRotate.disableRotation();
        m.keyboard.disableRotation();
        m.addControl(new ml.NavigationControl({ showCompass: false }), 'top-left');
        quietMissingIcons(m);
        warnOnce(m);
        m.on('load', () => {
          addZoneLayer(m, ml, (id) => latest.current.pins.find((p) => p.id === id));
          addPendingLayer(m);
          addRouteLayer(m);
          paintZones(m);
          paintRoute(m);
          paintPending(m);
        });
        lib.current = ml;
        map.current = m;
        setSource(own ? 'propio' : 'osm');
        draw();
        drawRiders();
        frame(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];
      riders.current.forEach((rider) => {
        rider.stop();
        rider.marker.remove();
      });
      riders.current.clear();
      created?.remove();
      map.current = null;
    };
  }, [tiles, theme]);

  // Redraw the pins when they change; recentre when asked.
  useEffect(() => {
    draw();
  }, [JSON.stringify(pins), JSON.stringify(editable), JSON.stringify(me), JSON.stringify(route), JSON.stringify(pending)]);

  useEffect(() => {
    drawRiders();
  }, [JSON.stringify(onRoad)]);

  useEffect(() => {
    frame(true);
  }, [fitKey]);

  useEffect(() => {
    if (latest.current.fit) return; // framed by its places, not by a centre
    map.current?.jumpTo({ center: [center.lng, center.lat], zoom: glZoom(zoom) });
  }, [center.lat, center.lng, zoom]);

  function paintZones(m: MLMap) {
    const zones = m.getSource(ZONES) as GeoJSONSource | undefined;
    if (!zones) return; // the style is still loading: 'load' paints them
    const { pins: all, editable: own } = latest.current;
    const features = all.filter((p) => p.zona).map((p) => zoneFeature(p, 0.18, p.id));
    if (own?.zona) features.push(zoneFeature(own, 0.12, null));
    zones.setData({ type: 'FeatureCollection', features });
  }

  function paintRoute(m: MLMap) {
    const line = m.getSource(ROUTE) as GeoJSONSource | undefined;
    if (!line) return; // the style is still loading: 'load' paints it
    const points = latest.current.route.map((p) => [p.lng, p.lat]);
    line.setData({
      type: 'FeatureCollection',
      features: points.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points } }] : [],
    });
  }

  function paintPending(m: MLMap) {
    const lines = m.getSource(PENDING) as GeoJSONSource | undefined;
    if (!lines) return; // the style is still loading: 'load' paints it
    lines.setData({
      type: 'FeatureCollection',
      features: latest.current.pending.map((leg) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: leg.map((p) => [p.lng, p.lat]) },
      })),
    });
  }

  /** Every place of `fit` on screen, clear of the buttons. */
  function frame(animate: boolean) {
    const m = map.current;
    const places = latest.current.fit;
    if (!m || !places?.length) return;
    const lngs = places.map((p) => p.lng);
    const lats = places.map((p) => p.lat);
    m.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: { top: 90, bottom: 60, left: 60, right: 60 }, maxZoom: glZoom(17), animate },
    );
  }

  /** The couriers keep their marker between updates, so each one glides to its new place. */
  function drawRiders() {
    const m = map.current;
    const ml = lib.current;
    if (!m || !ml) return;
    const now = latest.current.riders;
    for (const [id, rider] of riders.current) {
      if (now.some((r) => r.id === id)) continue;
      rider.stop();
      rider.marker.remove();
      riders.current.delete(id);
    }
    for (const rider of now) {
      const known = riders.current.get(rider.id);
      if (known) {
        known.stop();
        known.stop = glide(known.marker, rider);
        continue;
      }
      const marker = new ml.Marker({ element: pinElement('is-courier', rider.label, 'img'), anchor: 'center' }).setLngLat([rider.lng, rider.lat]).addTo(m);
      riders.current.set(rider.id, { marker, stop: () => undefined });
    }
  }

  function draw() {
    const m = map.current;
    const ml = lib.current;
    if (!m || !ml) return;
    markers.current.forEach((marker) => marker.remove());
    markers.current = [];
    const { pins: all, editable: own, me: here } = latest.current;
    paintRoute(m);
    paintPending(m);
    for (const pin of all.filter((p) => !p.zona)) {
      const popup = new ml.Popup({ offset: POPUP_OFFSET }).setDOMContent(popupNode(pin));
      const marker = new ml.Marker({ element: pinElement('', pin.label, 'button', pin.tipo), anchor: 'bottom', offset: PIN_OFFSET })
        .setLngLat([pin.lng, pin.lat])
        .setPopup(popup)
        .addTo(m);
      markers.current.push(marker);
    }
    if (own) {
      const marker = new ml.Marker({ element: pinElement('is-edit', editLabel(own.tipo), 'img', own.tipo), anchor: 'bottom', offset: PIN_OFFSET, draggable: true })
        .setLngLat([own.lng, own.lat])
        .addTo(m);
      marker.on('dragend', () => {
        const at = marker.getLngLat();
        moveRef.current?.({ lat: at.lat, lng: at.lng });
      });
      markers.current.push(marker);
    }
    if (here) {
      markers.current.push(new ml.Marker({ element: pinElement('is-me', 'Vos estás acá', 'img'), anchor: 'center' }).setLngLat([here.lng, here.lat]).addTo(m));
    }
    paintZones(m);
  }

  return (
    <div ref={box} className={`wmap wmap--${theme} ${className}`} role="region" aria-label={label} data-mapa={failed ? 'sin-mapa' : source}>
      {failed ? <p className="wmap__fail">No pudimos mostrar el mapa en este dispositivo.</p> : null}
    </div>
  );
}
