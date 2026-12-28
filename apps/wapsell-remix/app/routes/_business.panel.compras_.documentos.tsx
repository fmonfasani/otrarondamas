import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { PurchasesPage } from '~/components/panel/PurchasesPage';
import { purchasesAction, purchasesLoader } from '~/services/purchases.server';

export const meta: MetaFunction = () => [{ title: 'Facturas y remitos · Compras · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  return purchasesLoader(request, 'documentos');
}

export async function action(args: ActionFunctionArgs) {
  return purchasesAction(args);
}

/** Compras · Facturas y remitos (SSD-PROC-DOC-001 E1, DOC-V01..V03): load a supplier document in one step. */
export default function SupplierDocumentsRoute() {
  return <PurchasesPage />;
}
