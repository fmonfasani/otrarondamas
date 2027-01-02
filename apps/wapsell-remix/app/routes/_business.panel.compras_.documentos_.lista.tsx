import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { PurchasesPage } from '~/components/panel/PurchasesPage';
import { purchasesAction, purchasesLoader } from '~/services/purchases.server';

export const meta: MetaFunction = () => [{ title: 'Facturas y remitos · Compras · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  return purchasesLoader(request, 'facturas');
}

export async function action(args: ActionFunctionArgs) {
  return purchasesAction(args);
}

/** Compras · Facturas y remitos (SSD-SRC-001 stage 3): every document, apart from the load form. */
export default function DocumentsListRoute() {
  return <PurchasesPage />;
}
