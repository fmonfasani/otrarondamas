import { type LoaderFunctionArgs } from 'react-router';
import { proxyPublicFile } from '~/services/api.server';

/** SSD-CRE-001 D-CRE-08 — a photo of a creator's portfolio, while anyone can see their showcase. */
export const loader = ({ params }: LoaderFunctionArgs) =>
  proxyPublicFile(
    `/red/@/${encodeURIComponent(params.alias ?? '')}/portfolio/foto/${encodeURIComponent(params.foto ?? '')}`,
  );
