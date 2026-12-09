import type { MetaFunction } from 'react-router';
import { Link } from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';

export const meta: MetaFunction = () => [{ title: 'Cuenta eliminada · Wapsell' }];

/** After deleting the buyer account: the session is already closed. */
export default function AccountDeleted() {
  return (
    <AuthShell>
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">LISTO</p>
        <h1 className="ws-intro__title">Tu cuenta fue eliminada</h1>
        <p className="ws-intro__lead">Borramos tus datos. Gracias por haber usado Wapsell.</p>
      </div>
      <p className="ws-switch-account">
        <Link to="/explorar">Volver a Wapsell</Link>
      </p>
    </AuthShell>
  );
}
