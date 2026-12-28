import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { PurchasesPage } from '~/components/panel/PurchasesPage';
import { purchasesAction, purchasesLoader } from '~/services/purchases.server';

export const meta: MetaFunction = () => [{ title: 'Sugerencia · Compras · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  return purchasesLoader(request, 'sugerencia');
}

export async function action(args: ActionFunctionArgs) {
  return purchasesAction(args);
}

/** Compras · Sugerencia (D-PROC-02): what to order by minimum stock, grouped by usual supplier. */
export default function PurchaseSuggestionRoute() {
  return <PurchasesPage />;
}
