import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { PurchasesPage } from '~/components/panel/PurchasesPage';
import { purchasesAction, purchasesLoader } from '~/services/purchases.server';

export const meta: MetaFunction = () => [{ title: 'A pagar · Compras · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  return purchasesLoader(request, 'a-pagar');
}

export async function action(args: ActionFunctionArgs) {
  return purchasesAction(args);
}

/** Compras · A pagar (D-PROC-20, PROC-V14): what is owed to suppliers, by due date. */
export default function PayablesRoute() {
  return <PurchasesPage />;
}
