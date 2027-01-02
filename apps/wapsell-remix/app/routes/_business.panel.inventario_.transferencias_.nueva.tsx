import { randomUUID } from 'node:crypto';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useFetcher, useLoaderData, useNavigation } from 'react-router';
import { useState } from 'react';
import { ArrowLeft, Search, Trash2 } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PageHeader, ResultNote } from '~/components/panel/PageParts';
import { quantity, requestBodyFrom, type Transfer, type TransferBranch } from '~/utils/stock-transfers';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Pedir mercadería · Wapsell' }];

type Hit = { productoId: string; nombre: string; codigoInterno: string; stockTotal: number };
const MAX_HITS = 8;

/** SUC-V06 «Nueva». `?q=` is the product search, loaded by a fetcher. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const q = new URL(request.url).searchParams.get('q')?.trim() ?? '';
  const [branches, found] = await Promise.all([
    apiRequest<{ sucursales: TransferBranch[] }>(token, '/inventario/transferencias/sucursales'),
    q.length < 2 ? null : apiRequest<{ filas: Hit[] }>(token, `/inventario/stock/buscar?${new URLSearchParams({ q })}`),
  ]);
  const hits = (found?.filas ?? [])
    .slice(0, MAX_HITS)
    .map(({ productoId, nombre, codigoInterno, stockTotal }) => ({ productoId, nombre, codigoInterno, stockTotal }));
  // The key goes in the form: sending the same form twice asks once.
  return data({ branches: branches.sucursales, q, hits, clave: randomUUID() });
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const parsed = requestBodyFrom(await request.formData());
  if (!parsed.ok) return data({ ok: false, message: parsed.message }, { status: 400 });
  try {
    const transfer = await apiRequest<Transfer>(token, '/inventario/transferencias', { method: 'POST', body: JSON.stringify(parsed.body) });
    return redirect(`/panel/inventario/transferencias/${transfer.id}`);
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

function BranchField({
  name,
  label,
  branches,
  chosen,
}: Readonly<{ name: string; label: string; branches: TransferBranch[]; chosen?: string }>) {
  return (
    <label className="ws-field">
      <span className="ws-field__label">{label}</span>
      <span className="ws-field__control">
        <select name={name} defaultValue={chosen ?? ''} required>
          <option value="" disabled>Elegí una sucursal</option>
          {branches.map((branch) => (
            <option key={branch.id} value={branch.id}>{branch.nombre}</option>
          ))}
        </select>
      </span>
    </label>
  );
}

export default function NewTransferPage() {
  const { branches, clave } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const search = useFetcher<typeof loader>();
  const busy = useNavigation().state !== 'idle';
  const [items, setItems] = useState<Hit[]>([]);
  const own = branches.filter((branch) => branch.propia && branch.puedeRecibir);
  const hits = (search.data?.hits ?? []).filter((hit) => !items.some((item) => item.productoId === hit.productoId));
  const searched = search.state === 'idle' && Boolean(search.data && search.data.q.length >= 2);

  return (
    <div className="ws-page">
      <PageHeader
        eyebrow="Inventario"
        title="Pedir mercadería"
        lead="La sucursal que envía tiene que aprobarla. Hasta entonces no se reserva ni se mueve nada."
        action={
          <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/transferencias">
            <ArrowLeft size={16} aria-hidden="true" /> Transferencias
          </Link>
        }
      />
      {result ? <ResultNote ok={result.ok} message={result.message} /> : null}

      <section className="ws-card" aria-labelledby="find-title">
        <h2 id="find-title" className="ws-card__title">Agregar productos</h2>
        <search.Form method="get" className="ws-form ws-form--inline">
          <label className="ws-field">
            <span className="ws-field__label">Nombre o código</span>
            <span className="ws-field__control"><input name="q" type="search" minLength={2} required /></span>
          </label>
          <button className="ws-button ws-button--outline" type="submit">
            <Search size={16} aria-hidden="true" /> Buscar
          </button>
        </search.Form>
        {hits.length > 0 ? (
          <ul className="ws-hit">
            {hits.map((hit) => (
              <li key={hit.productoId} className="ws-hit__row">
                <div className="ws-hit__what">
                  <b>{hit.nombre}</b>
                  <p className="ws-hit__meta">{hit.codigoInterno} · donde estás mirando hay {quantity(hit.stockTotal)}</p>
                </div>
                <button
                  className="ws-button ws-button--outline ws-button--auto"
                  type="button"
                  aria-label={`Agregar ${hit.nombre}`}
                  onClick={() => setItems((current) => [...current, hit])}
                >
                  Agregar
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {searched && hits.length === 0 ? <output>No encontramos otro producto con ese nombre o código.</output> : null}
      </section>

      <Form method="post" className="ws-card ws-form" aria-labelledby="request-title">
        <h2 id="request-title" className="ws-card__title">El pedido</h2>
        <input type="hidden" name="clave" value={clave} />
        <BranchField name="origen" label="Sale de" branches={branches} />
        <BranchField
          name="destino"
          label="Va a"
          branches={branches.filter((branch) => branch.puedeRecibir)}
          chosen={own.length === 1 ? own[0].id : undefined}
        />
        {items.length === 0 ? (
          <p className="ws-field__hint">Buscá un producto y agregalo.</p>
        ) : (
          items.map((item) => (
            <div key={item.productoId} className="ws-form--inline ws-transfer-row">
              <input type="hidden" name="producto" value={item.productoId} />
              <label className="ws-field">
                <span className="ws-field__label">{item.nombre}</span>
                <span className="ws-field__control">
                  <input name="cantidad" inputMode="decimal" required maxLength={12} placeholder="Cantidad" />
                </span>
              </label>
              <button
                className="ws-button ws-button--outline"
                type="button"
                aria-label={`Quitar ${item.nombre}`}
                onClick={() => setItems((current) => current.filter((other) => other.productoId !== item.productoId))}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          ))
        )}
        <label className="ws-field">
          <span className="ws-field__label">Nota (opcional)</span>
          <span className="ws-field__control"><input name="nota" maxLength={300} /></span>
        </label>
        <button className="ws-button ws-button--primary" type="submit" disabled={busy || items.length === 0}>Pedir</button>
      </Form>
    </div>
  );
}
