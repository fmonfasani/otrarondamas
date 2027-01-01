import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData, useSearchParams } from 'react-router';
import { AlertTriangle, Boxes, CircleSlash, Filter, Minus, PauseCircle, Plus, Store, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatMoney } from '~/utils/format';
import { panelPhotoSrc } from '~/utils/catalog';
import { searchQuery } from '~/utils/list-search';
import { PRODUCT_SEARCH, stockText, type ProductResults } from '~/utils/product-search';
import {
  REVIEW,
  VIGENCIA,
  calculate,
  canManageCombos,
  cannotSave,
  comboWhat,
  dayOf,
  moneyOf,
  partsPayload,
  quantity,
  withProduct,
  withQuantity,
  type Combo,
  type DraftPart,
} from '~/utils/combos';
import type { loader as businessLoader } from './_business';
import { FilterBar, KpiCards, PageHeader, ResultNote, StatusPill, type Kpi } from '~/components/panel/PageParts';
import { ListSearch } from '~/components/panel/ListSearch';

export const meta: MetaFunction = () => [{ title: 'Combos · Wapsell' }];
export const handle = { pageHeader: true };

const BASE = '/panel/mercaderia/combos';

const STATE_FILTERS = [
  { value: '', label: 'Activos y pausados' },
  { value: 'activos', label: 'Activos' },
  { value: 'pausados', label: 'Pausados' },
  { value: 'terminados', label: 'Terminados' },
  { value: 'todos', label: 'Todos' },
];
const STORE_FILTERS = [
  { value: '', label: 'En la tienda o no' },
  { value: 'publicados', label: 'En la tienda' },
  { value: 'sin-publicar', label: 'Sin publicar' },
];
const SITUATION_FILTERS = [
  { value: '', label: 'Cualquier situación' },
  { value: 'sin-stock', label: 'Sin stock para armar' },
  { value: 'a-revisar', label: 'A revisar' },
];

const DONE: Record<string, string> = {
  guardado: 'Combo guardado.',
  pausado: 'Combo pausado: la tienda deja de mostrarlo.',
  reactivado: 'Combo reactivado.',
  terminado: 'Combo terminado.',
  publicado: 'Combo publicado en la tienda.',
  despublicado: 'Combo sacado de la tienda: ya no se ve ni se cobra ahí.',
};

/** Which combos the filters leave (state, situation and text), in the loader so the count is right. */
function filtered(combos: Combo[], params: URLSearchParams): Combo[] {
  const state = params.get('estado') ?? '';
  const situation = params.get('situacion') ?? '';
  const inStore = params.get('tienda') ?? '';
  const text = (params.get('q') ?? '').trim().toLowerCase();
  return combos.filter((c) => {
    if (state === '' && c.estado === 'TERMINADO') return false;
    if (state === 'activos' && c.estado !== 'ACTIVO') return false;
    if (state === 'pausados' && c.estado !== 'PAUSADO') return false;
    if (state === 'terminados' && c.estado !== 'TERMINADO') return false;
    if (situation === 'sin-stock' && c.alcanzan > 0) return false;
    if (situation === 'a-revisar' && c.aRevisar.length === 0) return false;
    if (inStore === 'publicados' && !c.publicado) return false;
    if (inStore === 'sin-publicar' && c.publicado) return false;
    if (!text) return true;
    return `${c.nombre} ${c.componentes.map((p) => p.nombre).join(' ')}`.toLowerCase().includes(text);
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const editing = url.searchParams.get('editar');
  const arming = url.searchParams.has('armar') || Boolean(editing);
  const [combos, products] = await Promise.all([
    settle(apiRequest<Combo[]>(token, '/combos?estado=todos')),
    // COMBO-V02: the search of Productos (SSD-SRC-001), only while arming.
    arming ? settle(apiRequest<ProductResults>(token, `/catalogo/productos/buscar?${searchQuery(url.searchParams, PRODUCT_SEARCH)}`)) : null,
  ]);
  const all = combos ?? [];
  const shown = filtered(all, url.searchParams);
  const selectedId = url.searchParams.get('c');
  return data({
    available: combos !== null,
    arming,
    editing: editing ? (all.find((c) => c.id === editing) ?? null) : null,
    combos: shown,
    selected: shown.find((c) => c.id === selectedId) ?? shown[0] ?? null,
    counts: {
      activos: all.filter((c) => c.estado === 'ACTIVO').length,
      sinStock: all.filter((c) => c.estado === 'ACTIVO' && c.alcanzan === 0).length,
      aRevisar: all.filter((c) => c.estado !== 'TERMINADO' && c.aRevisar.length > 0).length,
      pausados: all.filter((c) => c.estado === 'PAUSADO').length,
    },
    products,
    done: DONE[url.searchParams.get('hecho') ?? ''] ?? null,
  });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const id = String(form.get('comboId') ?? '');
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });
  try {
    if (intent === 'save') {
      let body: unknown;
      try {
        body = JSON.parse(String(form.get('combo') ?? ''));
      } catch {
        return fail('No pudimos leer el combo. Probá de nuevo.');
      }
      const saved = await apiRequest<Combo>(token, id ? `/combos/${encodeURIComponent(id)}` : '/combos', {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      });
      return redirect(`${BASE}?c=${encodeURIComponent(saved.id)}&hecho=guardado`);
    }
    const moves: Record<string, [string, string]> = {
      pause: ['pausar', 'pausado'],
      reactivate: ['reactivar', 'reactivado'],
      end: ['terminar', 'terminado'],
      publish: ['publicar', 'publicado'],
      unpublish: ['despublicar', 'despublicado'],
    };
    const move = moves[intent];
    if (move) {
      await apiRequest(token, `/combos/${encodeURIComponent(id)}/${move[0]}`, { method: 'POST' });
      return redirect(`${BASE}?c=${encodeURIComponent(id)}&hecho=${move[1]}`);
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

/**
 * SSD-CAT-COMBO-001 — Gestión de Inventario › Combos: several products sold together at one price.
 * COMBO-V01 lists them with their price, what they save, the profit and how many today's stock
 * completes; COMBO-V02 arms one with the search of Productos and the calculator (total price or
 * percent). Everyone who sees the offers sees them; the Owner and the Admin change them.
 */
export default function CombosPage() {
  const page = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canManage = canManageCombos(layout?.user.rol ?? '');
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const [params] = useSearchParams();

  const kpis: Kpi[] = [
    { icon: Boxes, tone: 'blue', value: page.counts.activos, label: 'Combos activos', to: `${BASE}?estado=activos`, active: params.get('estado') === 'activos' },
    { icon: CircleSlash, tone: 'red', value: page.counts.sinStock, label: 'Sin stock para armar', to: `${BASE}?situacion=sin-stock`, active: params.get('situacion') === 'sin-stock' },
    { icon: AlertTriangle, tone: 'yellow', value: page.counts.aRevisar, label: 'A revisar', to: `${BASE}?situacion=a-revisar`, active: params.get('situacion') === 'a-revisar' },
    { icon: PauseCircle, tone: 'neutral', value: page.counts.pausados, label: 'Pausados', to: `${BASE}?estado=pausados`, active: params.get('estado') === 'pausados' },
  ];

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Gestión de Inventario"
        title="Combos"
        lead="Varios productos juntos a un precio: elegís los productos y ponés el precio total o el descuento."
        action={
          canManage && !page.arming ? (
            <Link className="ws-button ws-button--primary ws-button--auto" to={`${BASE}?armar=1`}>
              <Plus size={16} aria-hidden="true" /> Armar combo
            </Link>
          ) : undefined
        }
      />
      {result ? <ResultNote ok={result.ok} message={result.message} /> : null}
      {page.done && !result ? <ResultNote ok message={page.done} /> : null}
      {!page.available && <p className="ws-alert" role="alert">No pudimos cargar los combos.</p>}

      {page.arming && canManage ? (
        <ComboEditor key={page.editing?.id ?? 'nuevo'} combo={page.editing} products={page.products} busy={busy} />
      ) : (
        <>
          <KpiCards label="Resumen de combos" items={kpis} />
          <div className="ws-workspace">
            <section className="ws-card" aria-labelledby="combos-title" aria-busy={navigation.state === 'loading'}>
              <h2 id="combos-title" className="ws-card__title">Tus combos</h2>
              <FilterBar
                search={{ placeholder: 'Nombre del combo o de un producto', value: params.get('q') ?? '' }}
                selects={[
                  { name: 'estado', label: 'Estado', icon: Filter, value: params.get('estado') ?? '', options: STATE_FILTERS },
                  { name: 'tienda', label: 'Tienda', icon: Store, value: params.get('tienda') ?? '', options: STORE_FILTERS },
                  { name: 'situacion', label: 'Situación', icon: AlertTriangle, value: params.get('situacion') ?? '', options: SITUATION_FILTERS },
                ]}
              />
              {page.combos.length === 0 ? (
                <p className="ws-empty">
                  <b>{params.toString() && !params.has('hecho') ? 'Ningún combo con esos filtros.' : 'Todavía no armaste combos.'}</b>{' '}
                  {canManage ? 'Tocá «Armar combo» para el primero.' : 'Los arma el Owner o un Administrador.'}
                </p>
              ) : (
                <ComboTable combos={page.combos} selectedId={page.selected?.id ?? null} params={params} />
              )}
            </section>
            {page.selected ? <ComboDetail combo={page.selected} canManage={canManage} busy={busy} /> : null}
          </div>
        </>
      )}
    </div>
  );
}

function ComboTable({ combos, selectedId, params }: Readonly<{ combos: Combo[]; selectedId: string | null; params: URLSearchParams }>) {
  const seesProfit = combos.some((c) => c.ganancia !== undefined);
  const hrefOf = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete('hecho');
    next.set('c', id);
    return `?${next.toString()}`;
  };
  return (
    <div className="ws-table-wrap">
      <table className="ws-table">
        <thead>
          <tr>
            <th>Combo</th>
            <th className="is-num">Precio</th>
            <th className="is-num">Ahorro</th>
            {seesProfit && <th className="is-num">Ganancia</th>}
            <th className="is-num">Alcanzan</th>
            <th>Tienda</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          {combos.map((combo) => {
            const state = combo.aRevisar.length > 0 && combo.estado !== 'TERMINADO' ? { label: 'A revisar', tone: 'warning' } : VIGENCIA[combo.vigencia];
            return (
              <tr key={combo.id} className={combo.id === selectedId ? 'is-selected' : undefined}>
                <td>
                  <Link to={hrefOf(combo.id)} preventScrollReset aria-current={combo.id === selectedId ? 'true' : undefined}>
                    <b>{combo.nombre}</b>
                  </Link>
                  <small className="ws-combo__what">{comboWhat(combo.componentes)}</small>
                </td>
                <td className="is-num">{formatMoney(combo.precio)}</td>
                <td className="is-num">{Number(combo.ahorro) > 0 ? `${formatMoney(combo.ahorro)} (${combo.descuentoPorcentaje} %)` : '—'}</td>
                {seesProfit && <td className={`is-num${Number(combo.ganancia) < 0 ? ' is-negative' : ''}`}>{formatMoney(combo.ganancia)}</td>}
                <td className="is-num">{combo.alcanzan}</td>
                <td>{combo.publicado ? <StatusPill tone="success">En la tienda</StatusPill> : <StatusPill tone="muted">Sin publicar</StatusPill>}</td>
                <td><StatusPill tone={state.tone}>{state.label}</StatusPill></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ComboDetail({ combo, canManage, busy }: Readonly<{ combo: Combo; canManage: boolean; busy: boolean }>) {
  const state = VIGENCIA[combo.vigencia];
  const days = [combo.desde ? `Desde el ${dayOf(combo.desde)}` : null, combo.hasta ? `hasta el ${dayOf(combo.hasta, true)}` : null].filter(Boolean).join(' ');
  return (
    <aside className="ws-card" aria-labelledby="combo-detail">
      <div className="ws-card__head">
        <h2 id="combo-detail" className="ws-card__title">{combo.nombre}</h2>
        <span className="ws-combo__pills">
          {combo.publicado ? <StatusPill tone="success">En la tienda</StatusPill> : <StatusPill tone="muted">Sin publicar</StatusPill>}
          <StatusPill tone={state.tone}>{state.label}</StatusPill>
        </span>
      </div>
      {combo.descripcion ? <p className="ws-combo__note">{combo.descripcion}</p> : null}
      <ul className="ws-combo__parts">
        {combo.componentes.map((p) => (
          <li key={p.productoId} className="ws-combo__part">
            {p.fotoId ? <img className="ws-combo__photo" src={panelPhotoSrc(p.productoId, p.fotoId)} alt="" loading="lazy" /> : <span className="ws-combo__photo" aria-hidden="true" />}
            <span>
              <b>{quantity(p.cantidad)} × {p.nombre}</b>
              <small>{formatMoney(p.precio)} c/u · {stockText(p.disponible, p.unidadBase)}{p.activo ? '' : ' · Inactivo'}</small>
            </span>
          </li>
        ))}
      </ul>
      <dl className="ws-combo__sums">
        <div><dt>Por separado</dt><dd>{formatMoney(combo.precioPorSeparado)}</dd></div>
        <div><dt>Precio del combo</dt><dd><b>{formatMoney(combo.precio)}</b></dd></div>
        <div><dt>El cliente ahorra</dt><dd>{formatMoney(combo.ahorro)} ({combo.descuentoPorcentaje} %)</dd></div>
        {combo.costo !== undefined && <div><dt>Costo</dt><dd>{formatMoney(combo.costo)}</dd></div>}
        {combo.ganancia !== undefined && (
          <div>
            <dt>Ganancia</dt>
            <dd className={Number(combo.ganancia) < 0 ? 'is-negative' : undefined}>
              {formatMoney(combo.ganancia)}{combo.gananciaPorcentaje !== null && combo.gananciaPorcentaje !== undefined ? ` (${combo.gananciaPorcentaje} %)` : ''}
            </dd>
          </div>
        )}
        <div><dt>Alcanzan para</dt><dd>{combo.alcanzan === 1 ? '1 combo' : `${combo.alcanzan} combos`}</dd></div>
      </dl>
      <p className="ws-combo__note">
        {combo.tipo === 'PORCENTAJE' ? `Por porcentaje: ${combo.porcentajeGuardado} % menos que por separado, sigue a los precios de lista.` : 'Por precio total: el descuento cambia si cambian los precios de lista.'}
        {days ? ` ${days}.` : ' Sin fechas.'}
      </p>
      {combo.aRevisar.map((reason) => (
        <p key={reason} className="ws-alert">{REVIEW[reason] ?? reason}</p>
      ))}
      {canManage && combo.estado !== 'TERMINADO' && (
        <div className="ws-combo__actions">
          <Form method="post">
            <input type="hidden" name="comboId" value={combo.id} />
            <button className={`ws-button ws-button--auto ${combo.publicado ? 'ws-button--outline' : 'ws-button--primary'}`} name="intent" value={combo.publicado ? 'unpublish' : 'publish'} disabled={busy}>
              {combo.publicado ? 'Sacar de la tienda' : 'Publicar en la tienda'}
            </button>
          </Form>
          <Link className="ws-button ws-button--outline ws-button--auto" to={`${BASE}?editar=${encodeURIComponent(combo.id)}`}>Editar</Link>
          <Form method="post">
            <input type="hidden" name="comboId" value={combo.id} />
            <button className="ws-button ws-button--outline ws-button--auto" name="intent" value={combo.estado === 'ACTIVO' ? 'pause' : 'reactivate'} disabled={busy}>
              {combo.estado === 'ACTIVO' ? 'Pausar' : 'Reactivar'}
            </button>
          </Form>
          <Form
            method="post"
            onSubmit={(event) => {
              if (!globalThis.confirm(`¿Terminar «${combo.nombre}»? No se puede volver a activar.`)) event.preventDefault();
            }}
          >
            <input type="hidden" name="comboId" value={combo.id} />
            <button className="ws-button ws-button--outline ws-button--auto" name="intent" value="end" disabled={busy}>Terminar</button>
          </Form>
        </div>
      )}
    </aside>
  );
}

const fromCombo = (combo: Combo | null): DraftPart[] =>
  (combo?.componentes ?? []).map((p) => ({
    productoId: p.productoId,
    nombre: p.nombre,
    codigo: p.codigo,
    unidadBase: p.unidadBase,
    precio: p.precio,
    ...(p.costo === undefined ? {} : { costo: p.costo }),
    disponible: p.disponible,
    cantidad: p.cantidad,
  }));

/** COMBO-V02 — the search of Productos at the left, the combo being armed and its numbers at the right. */
function ComboEditor({ combo, products, busy }: Readonly<{ combo: Combo | null; products: ProductResults | null; busy: boolean }>) {
  const [parts, setParts] = useState<DraftPart[]>(() => fromCombo(combo));
  const [nombre, setNombre] = useState(combo?.nombre ?? '');
  const [descripcion, setDescripcion] = useState(combo?.descripcion ?? '');
  const [tipo, setTipo] = useState<'PRECIO' | 'PORCENTAJE'>(combo?.tipo ?? 'PRECIO');
  const [valor, setValor] = useState(() => {
    if (!combo) return '';
    return combo.tipo === 'PORCENTAJE' ? String(combo.porcentajeGuardado ?? '') : String(Number(combo.precio));
  });
  const [desde, setDesde] = useState(dayOf(combo?.desde ?? null));
  const [hasta, setHasta] = useState(dayOf(combo?.hasta ?? null, true));
  const [publicado, setPublicado] = useState(combo?.publicado ?? true);
  const [dirty, setDirty] = useState(false);
  const calc = useMemo(() => calculate(parts, tipo, valor), [parts, tipo, valor]);
  const missing = cannotSave(nombre, calc);
  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setDirty(true);
  };
  const setPartsDirty = change(setParts);
  const rows = products?.filas ?? [];

  /** Switching between total and percent keeps the combo at the same price. */
  const switchTo = (next: 'PRECIO' | 'PORCENTAJE') => {
    if (next === tipo) return;
    if (calc.precio !== null) setValor(next === 'PRECIO' ? String(calc.precio / 100) : String(calc.descuento ?? ''));
    setTipo(next);
    setDirty(true);
  };

  const payload = JSON.stringify({
    nombre: nombre.trim(),
    descripcion: descripcion.trim() || null,
    tipo,
    ...(tipo === 'PRECIO' ? { precio: calc.precio === null ? undefined : calc.precio / 100 } : { descuentoPorcentaje: Number(valor.replace(',', '.')) }),
    desde: desde || null,
    hasta: hasta || null,
    componentes: partsPayload(parts),
    publicado,
    ...(combo ? { leidoEn: combo.updatedAt } : {}),
  });

  return (
    <div className="ws-workspace">
      <section className="ws-card" aria-labelledby="combo-search">
        <h2 id="combo-search" className="ws-card__title">Buscá productos</h2>
        {products ? (
          <>
            <ListSearch definition={PRODUCT_SEARCH} options={products.opciones} suggestions={products.sugerencias} total={products.total} />
            {rows.length === 0 ? (
              <p className="ws-empty"><b>Ningún producto con esa búsqueda.</b> Probá con otras palabras o sacá un filtro.</p>
            ) : (
              <ul className="ws-found">
                {rows.map((product) => {
                  const inCombo = parts.find((p) => p.productoId === product.id);
                  return (
                    <li key={product.id} className="ws-found__row ws-combo__found">
                      <div className="ws-found__what">
                        <b>{product.nombre}</b>
                        <p className="ws-found__meta">{[product.codigoInterno, product.marca].filter(Boolean).join(' · ')}</p>
                      </div>
                      <div className="ws-found__figure">
                        <b>{formatMoney(product.precioMinorista)}</b>
                        <small className={product.disponible <= 0 ? 'is-out' : undefined}>{stockText(product.disponible, product.unidadBase)}</small>
                      </div>
                      <button
                        type="button"
                        className="ws-button ws-button--outline ws-button--auto"
                        aria-label={`Agregar ${product.nombre} al combo`}
                        onClick={() =>
                          setPartsDirty(
                            withProduct(parts, {
                              productoId: product.id,
                              nombre: product.nombre,
                              codigo: product.codigoInterno,
                              unidadBase: product.unidadBase,
                              precio: product.precioMinorista,
                              ...(product.costo === undefined ? {} : { costo: product.costo }),
                              disponible: product.disponible,
                            }),
                          )
                        }
                      >
                        <Plus size={16} aria-hidden="true" /> {inCombo ? `Agregar otro (${quantity(inCombo.cantidad)})` : 'Agregar'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {products.total > rows.length ? <p className="ws-combo__note">Se ven {rows.length} de {products.total}: afiná la búsqueda para encontrar el que falta.</p> : null}
          </>
        ) : (
          <p className="ws-alert" role="alert">No pudimos cargar los productos.</p>
        )}
      </section>

      <Form method="post" className="ws-card ws-combo__form" aria-labelledby="combo-draft">
        <input type="hidden" name="intent" value="save" />
        {combo ? <input type="hidden" name="comboId" value={combo.id} /> : null}
        <input type="hidden" name="combo" value={payload} />
        <h2 id="combo-draft" className="ws-card__title">{combo ? 'Editar combo' : 'Tu combo'}</h2>
        <label className="ws-field">
          <span className="ws-field__label">Nombre</span>
          <span className="ws-field__control">
            <input value={nombre} onChange={(e) => change(setNombre)(e.target.value)} maxLength={80} placeholder="3 Speed + vodka" required />
          </span>
        </label>

        {parts.length === 0 ? (
          <p className="ws-empty"><b>Todavía no hay productos.</b> Buscalos a la izquierda y tocá «Agregar».</p>
        ) : (
          <ul className="ws-combo__parts">
            {parts.map((p) => (
              <li key={p.productoId} className="ws-combo__part ws-combo__part--edit">
                <span>
                  <b>{p.nombre}</b>
                  <small>{formatMoney(p.precio)} c/u · {stockText(p.disponible, p.unidadBase)}</small>
                </span>
                <span className="ws-combo__qty" role="group" aria-label={`Cantidad de ${p.nombre}`}>
                  <button type="button" className="ws-icon-button" aria-label="Uno menos" onClick={() => setPartsDirty(withQuantity(parts, p.productoId, p.cantidad - 1))}>
                    <Minus size={16} aria-hidden="true" />
                  </button>
                  <input
                    inputMode="decimal"
                    aria-label={`Cantidad de ${p.nombre}`}
                    value={quantity(p.cantidad)}
                    onChange={(e) => {
                      const typed = Number(e.target.value.replace(/\./g, '').replace(',', '.'));
                      if (Number.isFinite(typed) && typed > 0) setPartsDirty(withQuantity(parts, p.productoId, typed));
                    }}
                  />
                  <button type="button" className="ws-icon-button" aria-label="Uno más" onClick={() => setPartsDirty(withQuantity(parts, p.productoId, p.cantidad + 1))}>
                    <Plus size={16} aria-hidden="true" />
                  </button>
                </span>
                <span className="is-num">{moneyOf(Math.round(Number(p.precio) * 100 * p.cantidad))}</span>
                <button type="button" className="ws-icon-button" aria-label={`Sacar ${p.nombre} del combo`} onClick={() => setPartsDirty(parts.filter((x) => x.productoId !== p.productoId))}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <dl className="ws-combo__sums">
          <div><dt>Por separado</dt><dd>{moneyOf(calc.separado)}</dd></div>
          {calc.costo !== null && <div><dt>Costo (último costo)</dt><dd>{moneyOf(calc.costo)}</dd></div>}
        </dl>

        <fieldset className="ws-combo__mode">
          <legend className="ws-field__label">¿Cómo ponés el precio?</legend>
          <label className="ws-radio">
            <input type="radio" name="tipo-ui" checked={tipo === 'PRECIO'} onChange={() => switchTo('PRECIO')} /> Precio total
          </label>
          <label className="ws-radio">
            <input type="radio" name="tipo-ui" checked={tipo === 'PORCENTAJE'} onChange={() => switchTo('PORCENTAJE')} /> Descuento %
          </label>
        </fieldset>
        <label className="ws-field">
          <span className="ws-field__label">{tipo === 'PRECIO' ? 'Precio total del combo' : 'Descuento sobre el precio por separado'}</span>
          <span className="ws-field__control">
            <input inputMode="decimal" value={valor} onChange={(e) => change(setValor)(e.target.value)} placeholder={tipo === 'PRECIO' ? '10900' : '15'} />
            <span aria-hidden="true">{tipo === 'PRECIO' ? '$' : '%'}</span>
          </span>
        </label>

        <dl className="ws-combo__sums" aria-live="polite">
          {tipo === 'PRECIO' ? (
            <div><dt>Descuento</dt><dd>{calc.descuento === null ? '—' : `${calc.descuento} %`}</dd></div>
          ) : (
            <div><dt>Precio del combo</dt><dd><b>{calc.precio === null ? '—' : moneyOf(calc.precio)}</b></dd></div>
          )}
          <div><dt>El cliente ahorra</dt><dd>{calc.ahorro === null ? '—' : moneyOf(calc.ahorro)}</dd></div>
          {calc.ganancia !== null && (
            <div>
              <dt>Ganancia</dt>
              <dd className={calc.ganancia < 0 ? 'is-negative' : undefined}>
                {moneyOf(calc.ganancia)}{calc.gananciaPorcentaje === null ? '' : ` (${calc.gananciaPorcentaje} % sobre el costo)`}
              </dd>
            </div>
          )}
          <div><dt>Alcanzan para</dt><dd>{calc.alcanzan === 1 ? '1 combo' : `${calc.alcanzan} combos`} con el stock de hoy</dd></div>
        </dl>
        {calc.ganancia !== null && calc.ganancia < 0 ? <p className="ws-alert">Vendés por debajo del costo.</p> : null}
        {calc.precio !== null && calc.precio >= calc.separado && parts.length > 0 ? (
          <p className="ws-alert">Así no conviene: el cliente paga lo mismo o más que por separado, y la tienda no lo aplica.</p>
        ) : null}

        <div className="ws-combo__days">
          <label className="ws-field">
            <span className="ws-field__label">Primer día (opcional)</span>
            <span className="ws-field__control"><input type="date" value={desde} onChange={(e) => change(setDesde)(e.target.value)} /></span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Último día (opcional)</span>
            <span className="ws-field__control"><input type="date" value={hasta} min={desde || undefined} onChange={(e) => change(setHasta)(e.target.value)} /></span>
          </label>
        </div>
        <label className="ws-field">
          <span className="ws-field__label">Descripción para la tienda (opcional)</span>
          <span className="ws-field__control">
            <textarea value={descripcion} onChange={(e) => change(setDescripcion)(e.target.value)} maxLength={300} rows={2} />
          </span>
        </label>

        <label className="ws-check">
          <input type="checkbox" checked={publicado} onChange={(e) => change(setPublicado)(e.target.checked)} />
          <span>
            <b>Publicar en la tienda</b>
            <small>Si no lo marcás, queda guardado pero la tienda no lo muestra ni lo cobra.</small>
          </span>
        </label>

        {missing ? <p className="ws-combo__note">{missing}</p> : null}
        <div className="ws-combo__actions">
          <button className="ws-button ws-button--primary ws-button--auto" disabled={busy || missing !== null}>
            {combo ? 'Guardar cambios' : 'Guardar combo'}
          </button>
          <Link
            className="ws-button ws-button--outline ws-button--auto"
            to={combo ? `${BASE}?c=${encodeURIComponent(combo.id)}` : BASE}
            onClick={(event) => {
              if (dirty && !globalThis.confirm('¿Salir sin guardar el combo?')) event.preventDefault();
            }}
          >
            Cancelar
          </Link>
        </div>
      </Form>
    </div>
  );
}
