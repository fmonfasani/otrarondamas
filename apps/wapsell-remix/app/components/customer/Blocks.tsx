import type { ReactNode } from 'react';
import { Form, Link } from 'react-router';
import { Ban } from 'lucide-react';
import { ReportLink } from '~/components/customer/ReportLink';
import { StoreHeader } from '~/components/store/StoreHeader';
import { blockHref, type BlockTarget } from '~/utils/bloqueos';
import type { Brand } from '~/utils/marca';

/** OR-B4-065 — the way to «Bloquear», next to «Reportar». */
export function BlockLink({ tienda, desde, children }: Readonly<BlockTarget & { children: ReactNode }>) {
  return (
    <Link className="wc-report" to={blockHref({ tienda, desde })}>
      <Ban size={15} aria-hidden="true" /> {children}
    </Link>
  );
}

/** Undoes it with one tap and comes back to the same place. */
export function UnblockButton({ tienda, desde, nombre, className = 'wc-button' }: Readonly<BlockTarget & { nombre?: string; className?: string }>) {
  return (
    <Form method="post" action={blockHref({ tienda, desde })}>
      <input type="hidden" name="intent" value="desbloquear" />
      <button type="submit" className={className} aria-label={nombre ? `Desbloquear a ${nombre}` : undefined}>
        Desbloquear
      </button>
    </Form>
  );
}

/** In a chat, instead of the box to write. */
export function BlockedBar({ tienda, desde }: Readonly<BlockTarget>) {
  return (
    <section className="chat-blocked" aria-label="Tienda bloqueada">
      <p>
        <b>Bloqueaste a esta tienda.</b> No te puede escribir, ni vos a ella.
      </p>
      <UnblockButton tienda={tienda} desde={desde} />
    </section>
  );
}

/** The page of a store the person blocked: no products, and the way to their orders there. */
export function BlockedStore({ store, customerName }: Readonly<{ store: { nombre: string; slug: string; marca?: Brand }; customerName: string | null }>) {
  const base = `/tienda/${store.slug}`;
  return (
    <main className="store-shell">
      <StoreHeader store={store} customerName={customerName} />
      <section className="wt-profile" aria-labelledby="wt-profile-name">
        <div className="wt-profile__card">
          <h1 id="wt-profile-name">{store.nombre}</h1>
          <p className="wt-profile__desc">Bloqueaste a esta tienda: no te puede escribir y no te mostramos sus productos.</p>
          <div className="wt-profile__actions">
            <UnblockButton tienda={store.slug} />
            {customerName === null ? null : (
              <Link className="wc-button wc-button--ghost" to={`${base}/cuenta`}>
                Ver mis pedidos
              </Link>
            )}
            <ReportLink reported={{ tipo: 'TIENDA', tienda: store.slug }}>Reportar</ReportLink>
          </div>
        </div>
      </section>
    </main>
  );
}

/** In a list of chats. */
export function BlockedChip() {
  return (
    <span className="wch-blocked">
      <Ban size={13} aria-hidden="true" /> Bloqueada
    </span>
  );
}
