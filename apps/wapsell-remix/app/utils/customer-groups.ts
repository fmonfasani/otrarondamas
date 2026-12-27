/** Owner 2026-12-26 — the invitation link of a customer's group, and the way back after sign-in. */
const CODE = /^[A-Za-z0-9_-]{16,64}$/;

export const groupInvitePath = (slug: string, codigo: string) => `/tienda/${slug}/chat/grupos/unirse/${codigo}`;

/** `volver` for the account page: `grupo:<code>` comes back to join; `grupos` to the list. */
export function groupBack(slug: string, volver: string | null): string | null {
  if (volver === 'grupos') return `/tienda/${slug}/chat/grupos`;
  const code = volver?.startsWith('grupo:') ? volver.slice('grupo:'.length) : null;
  return code && CODE.test(code) ? groupInvitePath(slug, code) : null;
}

/** «3 personas» — the store counts as one more. */
export const membersLabel = (count: number) => (count === 1 ? '1 persona' : `${count} personas`);

/** Owner 2026-12-27 — «Ana, Vos»: who reacted with that emoji (the chip's tooltip). */
export function reactedBy(message: { reacciones?: ReadonlyArray<{ emoji: string; quienes: string[] }> }, emoji: string): string {
  return message.reacciones?.find((r) => r.emoji === emoji)?.quienes.join(', ') ?? '';
}
