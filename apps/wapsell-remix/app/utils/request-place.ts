/**
 * The address of the page a request is for, as the person sees it. Going from one page to another
 * the app asks the server for «/page.data?_routes=…», and request.url says that (React Router 8).
 */
export function placeOf(request: Request): string {
  const { pathname, searchParams } = new URL(request.url);
  searchParams.delete('_routes');
  const page = pathname.replace(/(\/)_\.data$|\.data$/, '$1');
  return searchParams.size > 0 ? `${page}?${searchParams}` : page;
}
