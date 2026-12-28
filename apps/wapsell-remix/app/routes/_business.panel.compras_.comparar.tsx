import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { PurchasesPage } from '~/components/panel/PurchasesPage';
import { purchasesAction, purchasesLoader } from '~/services/purchases.server';

export const meta: MetaFunction = () => [{ title: 'Comparar proveedores · Compras · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  return purchasesLoader(request, 'comparar');
}

export async function action(args: ActionFunctionArgs) {
  return purchasesAction(args);
}

/** Compras · Comparar (D-PROC-12, PROC-V09): a product's suppliers, cheapest per base unit first. */
export default function SupplierComparisonRoute() {
  return <PurchasesPage />;
}
