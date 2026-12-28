import { Link } from 'react-router';

/**
 * Owner 2026-12-28 ("SI solo que le avise"): published products that the store hides because they
 * have no photo (rule of 2026-12-25). Only a notice: nothing changes by itself.
 */
export function MissingPhotosNotice({ count, to, action }: Readonly<{ count: number; to: string; action: string }>) {
  if (count <= 0) return null;
  return (
    <p className="ws-alert">
      {count === 1
        ? '1 producto está publicado pero no se ve en tu tienda porque le falta la foto. '
        : `${count} productos están publicados pero no se ven en tu tienda porque les falta la foto. `}
      <Link to={to}>{action}</Link>
    </p>
  );
}
