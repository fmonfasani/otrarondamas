import { Outlet, useLoaderData, useLocation, type LoaderFunctionArgs } from 'react-router';
import { mergeRouteHeaders } from '~/utils/route-headers.server';
import { CartNotice } from '~/components/cart/CartNotice';
import { CustomerNav, customerTabOf } from '~/components/customer/CustomerNav';
import { useCartOwner } from '~/hooks/useCartSummary';
import { cartOwnerOf } from '~/services/cart.server';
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
 * - What the cart needs on every screen (OR-B4-063): whose it is, and the notice after each «+».
 *
 * SECURITY: This layout is NOT a security boundary. Backend authorization
 * through NestJS is required for all protected operations.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  return { quien: await cartOwnerOf(request) };
}

export default function CustomerLayout() {
  useCartOwner(useLoaderData<typeof loader>().quien);
  const withNav = customerTabOf(useLocation().pathname) !== null;
  return (
    <div data-area="customer-experience" className={withNav ? 'wc-app has-nav' : 'wc-app'}>
      <Outlet />
      <CartNotice />
      <CustomerNav />
    </div>
  );
}
