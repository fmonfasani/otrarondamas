import { Outlet, useLocation } from 'react-router';
import { mergeRouteHeaders } from '~/utils/route-headers.server';
import { CustomerNav, customerTabOf } from '~/components/customer/CustomerNav';
import customerStyles from '../styles/customer.css?url';

export const headers = mergeRouteHeaders;
export const links = () => [{ rel: 'stylesheet', href: customerStyles }];

/**
 * Customer Experience Layout
 *
 * This layout boundaries the Customer experience area:
 * - Public storefront, catalog, cart, checkout
 * - Customer authentication (distinct from staff)
 * - Order tracking, account, wishlist
 * - The App Cliente's global navigation (CustomerNav), hidden in chat, checkout and payment.
 *
 * SECURITY: This layout is NOT a security boundary. Backend authorization
 * through NestJS is required for all protected operations.
 */
export default function CustomerLayout() {
  const withNav = customerTabOf(useLocation().pathname) !== null;
  return (
    <div data-area="customer-experience" className={withNav ? 'wc-app has-nav' : 'wc-app'}>
      <Outlet />
      <CustomerNav />
    </div>
  );
}
