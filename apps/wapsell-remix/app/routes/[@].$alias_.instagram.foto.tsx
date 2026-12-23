import { type LoaderFunctionArgs } from 'react-router';
import { proxyPublicFile } from '~/services/api.server';

/** The photo of a creator's connected Instagram, while anyone can see their profile (OR-B4-061). */
export const loader = ({ params }: LoaderFunctionArgs) =>
  proxyPublicFile(`/red/@/${encodeURIComponent(params.alias ?? '')}/instagram/foto`);
