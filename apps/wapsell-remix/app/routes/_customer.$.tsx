/** An address that does not exist: «Esto ya no está», with the way back, instead of a blank page. */
export function loader(): never {
  throw new Response(null, { status: 404 });
}

export default function NoSuchPage() {
  return null;
}
