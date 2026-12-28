import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { PurchasesPage } from '~/components/panel/PurchasesPage';
import { purchasesAction, purchasesLoader } from '~/services/purchases.server';

export { purchaseKpis } from '~/components/panel/PurchasesPage';

export const meta: MetaFunction = () => [{ title: 'Compras · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  return purchasesLoader(request, 'compras');
}

export async function action(args: ActionFunctionArgs) {
  return purchasesAction(args);
}

/** Compras (D-PROC-02): purchase orders, from draft to received; the module's first tab. */
export default function PurchasesRoute() {
  return <PurchasesPage />;
}
