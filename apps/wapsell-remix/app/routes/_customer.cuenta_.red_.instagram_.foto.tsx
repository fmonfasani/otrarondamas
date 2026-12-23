import { type LoaderFunctionArgs } from 'react-router';
import { ownPhoto } from '~/services/buyer-session.server';

/** The photo of the creator's connected Instagram, for their own showcase (OR-B4-061). */
export const loader = ({ request }: LoaderFunctionArgs) =>
  ownPhoto(request, '/red/creador/instagram/foto');
