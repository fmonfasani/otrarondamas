import type { HeadersFunction } from 'react-router';

type HeadersWithSetCookie = Headers & {
  getSetCookie?: () => string[];
};

/**
 * Single Fetch invokes the deepest matched route's headers export for data requests.
 * Preserve ancestor, loader, action and error headers, including multiple Set-Cookie values.
 */
export const mergeRouteHeaders: HeadersFunction = ({
  actionHeaders,
  errorHeaders,
  loaderHeaders,
  parentHeaders,
}) => {
  const merged = new Headers();

  const append = (source: Headers | undefined) => {
    if (!source) return;

    for (const [name, value] of source.entries()) {
      if (name.toLowerCase() !== 'set-cookie') merged.set(name, value);
    }

    const cookieHeaders = source as HeadersWithSetCookie;
    const cookies = cookieHeaders.getSetCookie?.() ?? (
      source.get('Set-Cookie') ? [source.get('Set-Cookie') as string] : []
    );
    for (const cookie of cookies) merged.append('Set-Cookie', cookie);
  };

  append(parentHeaders);
  append(loaderHeaders);
  append(actionHeaders);
  append(errorHeaders);

  return merged;
};
