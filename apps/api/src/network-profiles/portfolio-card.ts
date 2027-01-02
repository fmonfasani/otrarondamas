import type { Prisma } from '@prisma/client';
import { photoVersion } from '../profile-photo/profile-photo.service';

/** What anyone may see of a work in a creator's portfolio. */
export const PORTFOLIO_CARD = {
  tipo: true,
  url: true,
  fotoKey: true,
  titulo: true,
  marcaMencionada: true,
} satisfies Prisma.CreatorPortfolioItemSelect;

type Row = Prisma.CreatorPortfolioItemGetPayload<{ select: typeof PORTFOLIO_CARD }>;

/** The photo's file name stays here; `foto` is the version its link needs. */
export const portfolioCard = ({ tipo, url, fotoKey, titulo, marcaMencionada }: Row) => ({
  tipo,
  url,
  foto: photoVersion(fotoKey),
  titulo,
  marcaMencionada,
});

/** The stored photo with that version among these works, if any. */
export const photoOfVersion = (items: Array<{ fotoKey: string | null }>, version: string) =>
  items.find(({ fotoKey }) => fotoKey && photoVersion(fotoKey) === version)?.fotoKey ?? null;
