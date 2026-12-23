import { type LoaderFunctionArgs } from 'react-router';
import { ownPhoto } from '~/services/buyer-session.server';

/** The buyer's profile photo (Owner, 2026-12-11). */
export const loader = ({ request }: LoaderFunctionArgs) =>
  ownPhoto(request, '/auth/comprador/foto');
