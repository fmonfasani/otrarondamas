import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { PurchasesPage } from '~/components/panel/PurchasesPage';
import { purchasesAction, purchasesLoader } from '~/services/purchases.server';

export const meta: MetaFunction = () => [{ title: 'Proveedores · Compras · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  return purchasesLoader(request, 'proveedores');
}

export async function action(args: ActionFunctionArgs) {
  return purchasesAction(args);
}

/** Compras · Proveedores (D-PROC-02): a supplier's record and the products it provides (OR-B4-052). */
export default function PurchaseSuppliersRoute() {
  return <PurchasesPage />;
}
