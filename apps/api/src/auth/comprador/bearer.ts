import { UnauthorizedException } from '@nestjs/common';

/** The buyer's session of a request, or 401. */
export const bearer = (header: string | undefined) => {
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new UnauthorizedException('Ingresá con tu cuenta.');
  return token;
};
