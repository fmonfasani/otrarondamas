import type { ReactNode } from 'react';
import { Link, useFetcher } from 'react-router';
import {
  CalendarClock,
  CircleDollarSign,
  FileText,
  ImageOff,
  Receipt,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { NothingFound } from '~/components/panel/ListPicks';
import { KpiCards, Pagination, StatusPill } from '~/components/panel/PageParts';
import { arcaPill } from '~/utils/arca-check';
import {
  DOCUMENT_SEARCH,
  PAYABLE_SEARCH,
  PURCHASE_SEARCH,
  SUPPLIER_SEARCH,
  type DocumentList,
  type DocumentRow,
  type PayableList,
  type PurchaseList,
  type PurchaseRow,
  type SupplierList,
} from '~/utils/commerce-lists';
import { formatMoney } from '~/utils/format';
import {
  PURCHASE_STATES,
  formatCuit,
  paymentTerms,
  purchaseNumberLabel,
  type RecentDocument,
} from '~/utils/inventory';
import {
  cardLink,
  cleared,
  hrefOf,
  isFiltered,
  pageOf,
  type ListResults,
  type ListSearchDefinition,
} from '~/utils/list-search';

/** SSD-SRC-001 stage 3 — the lists of Compras: the search, the number cards and the rows of each. */

const dayLabel = (day: string) => day.split('-').reverse().join('/');
const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The address with a record open beside the list, keeping the filters and the page. */
export function recordHref(params: URLSearchParams, key: string, id: string | null): string {
  const next = new URLSearchParams(params);
  next.delete('nueva');
  next.delete(key);
  if (id) next.set(key, id);
  return hrefOf(next);
}

/** The card of a list: its search, its rows (or why there are none) and its pages. */
function SearchedList<Row>({
  label,
  def,
  list,
  empty,
  note,
  children,
}: Readonly<{
  label: string;
  def: ListSearchDefinition;
  list: ListResults<Row>;
  empty: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}>) {
  const { params } = useListParams();
  return (
    <section className="ws-card" aria-label={label}>
      <ListSearch
        definition={def}
        options={list.opciones}
        suggestions={list.sugerencias}
        total={list.total}
      />
      {note}
      {list.filas.length === 0 ? (
        <NothingFound clear={isFiltered(params, def) ? hrefOf(cleared(params, def)) : null}>
          {empty}
        </NothingFound>
      ) : (
        <ul className="ws-hit">{children}</ul>
      )}
      <Pagination page={pageOf(list)} noun={list.total === 1 ? def.noun[0] : def.noun[1]} />
    </section>
  );
}

// ---- Purchases ------------------------------------------------------------------------------

export function PurchaseCards({ list }: Readonly<{ list: PurchaseList }>) {
  const { params } = useListParams();
  const card = (key: string, value: string) => cardLink(params, PURCHASE_SEARCH, key, value);
  const t = list.tarjetas;
  return (
    <KpiCards
      label="Tus compras"
      items={[
        {
          icon: Truck,
          tone: 'blue',
          value: t.porRecibir,
          label: 'Por recibir',
          note: 'emitidas o recibidas en parte',
          ...card('recepcion', 'pendiente'),
        },
        {
          icon: FileText,
          tone: 'neutral',
          value: t.borradores,
          label: 'Borradores',
          ...card('estado', 'BORRADOR'),
        },
        // What is owed has its own tab, by due date.
        {
          icon: CalendarClock,
          tone: 'red',
          value: t.sinPagar,
          label: 'Con algo por pagar',
          to: '/panel/compras/a-pagar',
        },
        {
          icon: CircleDollarSign,
          tone: 'orange',
          value: formatMoney(t.comprado30),
          label: 'Comprado',
          note: 'últimos 30 días',
          ...card('periodo', '30d'),
        },
      ]}
    />
  );
}

export function PurchaseSearchList({
  list,
  selectedId,
}: Readonly<{ list: PurchaseList; selectedId: string | null }>) {
  return (
    <SearchedList
      label="Compras"
      def={PURCHASE_SEARCH}
      list={list}
      empty={
        <>
          <b>Todavía no hay compras.</b>Usá «Nueva compra» para pedir mercadería a un proveedor.
        </>
      }
    >
      {list.filas.map((purchase) => (
        <PurchaseLine key={purchase.id} purchase={purchase} selected={purchase.id === selectedId} />
      ))}
    </SearchedList>
  );
}

function PurchaseLine({
  purchase: p,
  selected,
}: Readonly<{ purchase: PurchaseRow; selected: boolean }>) {
  const { params } = useListParams();
  const state = PURCHASE_STATES[p.estado];
  const receipt = p.documentos[0] ?? (p.numeroFactura ? `Factura ${p.numeroFactura}` : null);
  return (
    <li className={`ws-hit__row${selected ? ' is-selected' : ''}`}>
      <div className="ws-hit__what">
        <Link
          className="ws-catalog__name"
          to={recordHref(params, 'c', p.id)}
          preventScrollReset
          aria-current={selected ? 'true' : undefined}
        >
          {p.proveedor}
        </Link>
        <p className="ws-hit__meta">
          {[
            dateLabel(p.fecha),
            purchaseNumberLabel(p),
            receipt,
            plural(p.productos, 'producto', 'productos'),
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="ws-hit__marks">
          <StatusPill tone={state.tone}>{state.label}</StatusPill>
        </div>
      </div>
      <div className="ws-hit__figure">
        <b>{formatMoney(p.total)}</b>
        {p.saldo > 0 && p.estado !== 'CANCELADA' && (
          <small className="is-out">Debés {formatMoney(p.saldo)}</small>
        )}
      </div>
    </li>
  );
}

// ---- Suppliers ------------------------------------------------------------------------------

export function SupplierCards({ list }: Readonly<{ list: SupplierList }>) {
  const { params } = useListParams();
  const card = (key: string, value: string) => cardLink(params, SUPPLIER_SEARCH, key, value);
  const t = list.tarjetas;
  return (
    <KpiCards
      label="Tus proveedores"
      items={[
        {
          icon: Users,
          tone: 'green',
          value: t.todos,
          label: 'Proveedores',
          to: hrefOf(cleared(params, SUPPLIER_SEARCH)),
        },
        {
          icon: CalendarClock,
          tone: 'red',
          value: t.conDeuda,
          label: 'Con deuda',
          ...card('deuda', 'con'),
        },
        {
          icon: Wallet,
          tone: 'orange',
          value: formatMoney(t.deuda),
          label: 'Les debés en total',
          to: '/panel/compras/a-pagar',
        },
        {
          icon: FileText,
          tone: 'neutral',
          value: t.sinCuit,
          label: 'Sin CUIT',
          ...card('cuit', 'sin'),
        },
      ]}
    />
  );
}

export function SupplierSearchList({
  list,
  selectedId,
}: Readonly<{ list: SupplierList; selectedId: string | null }>) {
  const { params } = useListParams();
  return (
    <SearchedList
      label="Proveedores"
      def={SUPPLIER_SEARCH}
      list={list}
      empty={
        <>
          <b>Todavía no hay proveedores.</b>Agregá el primero para poder cargar compras.
        </>
      }
    >
      {list.filas.map((s) => (
        <li key={s.id} className={`ws-hit__row${s.id === selectedId ? ' is-selected' : ''}`}>
          <div className="ws-hit__what">
            <Link
              className="ws-catalog__name"
              to={recordHref(params, 'p', s.id)}
              preventScrollReset
              aria-current={s.id === selectedId ? 'true' : undefined}
            >
              {s.nombre}
            </Link>
            <p className="ws-hit__meta">
              {[
                formatCuit(s.cuit) ? `CUIT ${formatCuit(s.cuit)}` : null,
                paymentTerms(s.plazoPagoDias),
                s.telefono,
                s.email,
              ]
                .filter(Boolean)
                .join(' · ') || 'Sin datos de contacto'}
            </p>
            {!s.activo && (
              <div className="ws-hit__marks">
                <StatusPill tone="warning">Dado de baja</StatusPill>
              </div>
            )}
          </div>
          <div className="ws-hit__figure">
            {s.debe > 0 ? <b className="is-out">Debés {formatMoney(s.debe)}</b> : <b>Sin deuda</b>}
            <small>
              {s.ultimaCompra
                ? `${plural(s.compras, 'compra', 'compras')} · última ${dateLabel(s.ultimaCompra)}`
                : 'sin compras'}
            </small>
          </div>
        </li>
      ))}
    </SearchedList>
  );
}

// ---- Documents ------------------------------------------------------------------------------

export function DocumentCards({ list }: Readonly<{ list: DocumentList }>) {
  const { params } = useListParams();
  const card = (key: string, value: string) => cardLink(params, DOCUMENT_SEARCH, key, value);
  const t = list.tarjetas;
  return (
    <KpiCards
      label="Facturas y remitos"
      items={[
        {
          icon: Receipt,
          tone: 'blue',
          value: t.todos,
          label: 'Documentos',
          to: hrefOf(cleared(params, DOCUMENT_SEARCH)),
        },
        {
          icon: Wallet,
          tone: 'orange',
          value: t.sinPagar,
          label: 'Sin pagar',
          ...card('pago', 'debe'),
        },
        {
          icon: CalendarClock,
          tone: 'red',
          value: t.vencidas,
          label: 'Vencidos',
          ...card('vencimiento', 'VENCIDO'),
        },
        {
          icon: ImageOff,
          tone: 'neutral',
          value: t.sinFoto,
          label: 'Sin foto',
          ...card('hojas', 'sin'),
        },
      ]}
    />
  );
}

export function DocumentSearchList({
  list,
  canEdit,
}: Readonly<{ list: DocumentList; canEdit: boolean }>) {
  return (
    <SearchedList
      label="Facturas y remitos"
      def={DOCUMENT_SEARCH}
      list={list}
      empty={
        <>
          <b>Todavía no cargaste documentos.</b>Las facturas y remitos que cargues aparecen acá.
        </>
      }
    >
      {list.filas.map((doc) => (
        <DocumentLine key={doc.id} doc={doc} canEdit={canEdit} />
      ))}
    </SearchedList>
  );
}

function DocumentLine({ doc, canEdit }: Readonly<{ doc: DocumentRow; canEdit: boolean }>) {
  const purchase = doc.compras[0]?.compraId;
  return (
    <li className="ws-hit__row">
      <div className="ws-hit__what">
        {purchase ? (
          <Link className="ws-catalog__name" to={`/panel/compras?c=${purchase}`}>
            {doc.etiqueta}
          </Link>
        ) : (
          <span className="ws-catalog__name">{doc.etiqueta}</span>
        )}
        <p className="ws-hit__meta">{[doc.proveedor, dayLabel(doc.fecha)].join(' · ')}</p>
        <div className="ws-hit__marks">
          {doc.grupo === 'VENCIDO' && <StatusPill tone="danger">Vencido</StatusPill>}
          {doc.grupo === 'ESTA_SEMANA' && <StatusPill tone="warning">Vence esta semana</StatusPill>}
          {doc.debe === false && <StatusPill tone="success">Pagado</StatusPill>}
          {doc.sinAutorizacion && <StatusPill tone="warning">Sin CAE</StatusPill>}
          <ArcaCell doc={doc} canEdit={canEdit} />
          <SheetLinks doc={doc} />
        </div>
      </div>
      <div className="ws-hit__figure">
        <b>{formatMoney(doc.importe)}</b>
        {doc.debe && <small>vence {dayLabel(doc.vencimiento)}</small>}
      </div>
    </li>
  );
}

/** The photos of a document, each on its own tab. */
export function SheetLinks({
  doc,
}: Readonly<{ doc: Pick<RecentDocument, 'id' | 'proveedorId' | 'hojas'> }>) {
  return doc.hojas.map((sheet, i) => (
    <a
      key={sheet}
      className="ws-link"
      href={`/panel/compras/documentos/hoja/${doc.proveedorId}/${doc.id}/${sheet}`}
      target="_blank"
      rel="noopener"
    >
      {doc.hojas.length === 1 ? 'Ver foto' : `Hoja ${i + 1}`}
    </a>
  ));
}

/**
 * Plan v2 stage F: what ARCA said of the receipt, checked alone after the load, and «Consultar»
 * to ask again. Nothing here changes the load (Owner: «no bloquees nada»).
 */
export function ArcaCell({ doc, canEdit }: Readonly<{ doc: RecentDocument; canEdit: boolean }>) {
  const fetcher = useFetcher<{ ok: boolean; message: string }>();
  const pill = arcaPill(doc.arca);
  const checkable = doc.tipo !== 'REMITO' && !doc.sinAutorizacion;
  return (
    <>
      {pill ? (
        <span className={`ws-pill ws-pill--${pill.tone}`} title={pill.title}>
          {pill.label}
        </span>
      ) : null}
      {canEdit && checkable && doc.arca?.estado !== 'VERIFICADA' && (
        <fetcher.Form method="post" className="ws-form--inline">
          <input type="hidden" name="intent" value="checkArca" />
          <input type="hidden" name="proveedorId" value={doc.proveedorId} />
          <input type="hidden" name="documentoId" value={doc.id} />
          <button
            type="submit"
            className="ws-button ws-button--ghost ws-button--auto"
            disabled={fetcher.state !== 'idle'}
          >
            {fetcher.state === 'idle' ? 'Consultar' : 'Consultando…'}
          </button>
        </fetcher.Form>
      )}
      {fetcher.data && <small className="ws-field__hint">{fetcher.data.message}</small>}
    </>
  );
}

// ---- What is owed ---------------------------------------------------------------------------

export function PayableCards({ list }: Readonly<{ list: PayableList }>) {
  const { params } = useListParams();
  const card = (value: string) => cardLink(params, PAYABLE_SEARCH, 'vencimiento', value);
  const t = list.tarjetas;
  return (
    <KpiCards
      label="Lo que debés"
      items={[
        {
          icon: Wallet,
          tone: 'blue',
          value: formatMoney(t.total),
          label: 'Total a pagar',
          to: hrefOf(cleared(params, PAYABLE_SEARCH)),
        },
        {
          icon: CalendarClock,
          tone: 'red',
          value: formatMoney(t.vencido),
          label: 'Vencido',
          ...card('VENCIDO'),
        },
        {
          icon: CalendarClock,
          tone: 'yellow',
          value: formatMoney(t.estaSemana),
          label: 'Esta semana',
          ...card('ESTA_SEMANA'),
        },
        {
          icon: CalendarClock,
          tone: 'neutral',
          value: formatMoney(t.masAdelante),
          label: 'Más adelante',
          ...card('MAS_ADELANTE'),
        },
      ]}
    />
  );
}

const DUE_PILL = {
  VENCIDO: { tone: 'danger', label: 'Vencido' },
  ESTA_SEMANA: { tone: 'warning', label: 'Esta semana' },
  MAS_ADELANTE: { tone: 'muted', label: 'Más adelante' },
} as const;

export function PayableSearchList({ list }: Readonly<{ list: PayableList }>) {
  const { params } = useListParams();
  const filtered = isFiltered(params, PAYABLE_SEARCH);
  return (
    <SearchedList
      label="A pagar"
      def={PAYABLE_SEARCH}
      list={list}
      empty={
        <>
          <b>No le debés nada a nadie.</b>Cuando recibas mercadería, la deuda aparece acá.
        </>
      }
      note={
        filtered && list.total > 0 ? (
          <p className="ws-meta">
            <span>
              Estas suman <b>{formatMoney(list.suma)}</b>
            </span>
          </p>
        ) : null
      }
    >
      {list.filas.map((row) => (
        <li key={row.compraId} className="ws-hit__row">
          <div className="ws-hit__what">
            <Link className="ws-catalog__name" to={`/panel/compras?c=${row.compraId}`}>
              {row.proveedor.nombre}
            </Link>
            <p className="ws-hit__meta">
              {[
                purchaseNumberLabel(row),
                row.documento ?? 'sin factura',
                `vence ${dayLabel(row.vencimiento)}`,
              ].join(' · ')}
            </p>
            <div className="ws-hit__marks">
              <StatusPill tone={DUE_PILL[row.grupo].tone}>
                {row.diasAtraso > 0
                  ? `${plural(row.diasAtraso, 'día', 'días')} de atraso`
                  : DUE_PILL[row.grupo].label}
              </StatusPill>
            </div>
          </div>
          <div className="ws-hit__figure">
            <b>{formatMoney(row.saldo)}</b>
            <Link className="ws-link" to={`/panel/compras?c=${row.compraId}#pay-title`}>
              Pagar
            </Link>
          </div>
        </li>
      ))}
    </SearchedList>
  );
}
