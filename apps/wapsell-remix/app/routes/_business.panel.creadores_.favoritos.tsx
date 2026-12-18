/**
 * SSD-CRE-001 — tab «Favoritos» of Red › Creadores: the same screen, listing only the business's
 * favorites (the loader reads it from the path).
 */
export { default, loader, action, handle } from './_business.panel.creadores';
import type { MetaFunction } from 'react-router';

export const meta: MetaFunction = () => [{ title: 'Creadores favoritos · Wapsell' }];
