import type { Prisma } from '@prisma/client';
import { photoVersion } from '../profile-photo/profile-photo.service';

/** The network Instagram confirmed first, then the declared ones as they were added. */
export const NETWORKS_ORDER: Prisma.CreatorSocialLinkOrderByWithRelationInput[] = [
  { verificadoAt: { sort: 'desc', nulls: 'last' } },
  { declaradoAt: 'asc' },
];

/** What anyone may see of a connected Instagram: never Meta's ids nor the permission to read it. */
export const INSTAGRAM_CARD = {
  usuario: true,
  nombre: true,
  biografia: true,
  web: true,
  tipo: true,
  seguidores: true,
  seguidos: true,
  publicaciones: true,
  fotoKey: true,
  actualizadoAt: true,
} satisfies Prisma.CreatorInstagramSelect;

type Row = Prisma.CreatorInstagramGetPayload<{ select: typeof INSTAGRAM_CARD }>;

/** The photo's file name stays here; the card carries only the version its link needs. */
export const instagramCard = ({ fotoKey, ...card }: Row) => ({
  ...card,
  foto: photoVersion(fotoKey),
});

/** For its owner, also whether Instagram wants them to connect it again. */
export const OWN_INSTAGRAM_CARD = {
  ...INSTAGRAM_CARD,
  tokenVenceAt: true,
} satisfies Prisma.CreatorInstagramSelect;

export const ownInstagramCard = ({ tokenVenceAt, ...row }: Row & { tokenVenceAt: Date }) => ({
  ...instagramCard(row),
  vencido: tokenVenceAt <= new Date(),
});
