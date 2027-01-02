import { redirect, type ActionFunctionArgs } from 'react-router';
import { requireAuth, safeRedirectPath } from '~/services/auth.server';
import { ALL_BRANCHES, saveBranchChoice, validBranchChoice } from '~/services/branch.server';

/** SSD-SUC-001: saves in which branch the person works. Whether they may is decided by the API. */
export async function action({ request }: ActionFunctionArgs) {
  await requireAuth(request);
  const form = await request.formData();
  const choice = validBranchChoice(form.get('sucursal')) ?? ALL_BRANCHES;
  return redirect(safeRedirectPath(form.get('volver')), {
    headers: { 'Set-Cookie': await saveBranchChoice(choice) },
  });
}

export const loader = () => redirect('/panel');
