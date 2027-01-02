import { type LoaderFunctionArgs } from 'react-router';
import { ownPhoto } from '~/services/buyer-session.server';

/** SSD-CRE-001 D-CRE-08 — a photo of the creator's own portfolio, published or not. */
export const loader = ({ request, params }: LoaderFunctionArgs) =>
  ownPhoto(request, `/red/creador/portfolio/foto/${encodeURIComponent(params.foto ?? '')}`);
