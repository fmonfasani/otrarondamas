import { BadRequestException } from '@nestjs/common';
import {
  REASONS,
  REASONS_OF,
  REPORT_KINDS,
  reasonOf,
  reportsAbout,
  subjectOf,
  suspensionReason,
} from './report-rules';

const target = (tipo: string, extra: object = {}) => ({
  tipo,
  comercioId: null,
  productoId: null,
  creadorId: null,
  reportadoId: null,
  opinionId: null,
  Reportado: null,
  ...extra,
});

describe('«Reportar»: the rules (OR-B4-065)', () => {
  it('offers in each case reasons that exist, once each, with «Otro motivo» last', () => {
    for (const kind of REPORT_KINDS) {
      const reasons = REASONS_OF[kind];
      expect(new Set(reasons).size).toBe(reasons.length);
      expect(reasons.every((r) => r in REASONS)).toBe(true);
      expect(reasons[reasons.length - 1]).toBe('OTRO');
    }
  });

  it('keeps the reason and a trimmed text', () => {
    expect(reasonOf('TIENDA', 'ESTAFA', '  No me mandó nada  ')).toEqual({
      motivo: 'ESTAFA',
      detalle: 'No me mandó nada',
    });
    expect(reasonOf('CHAT', 'ACOSO', undefined)).toEqual({ motivo: 'ACOSO', detalle: '' });
  });

  it('refuses a reason that is not one of its kind', () => {
    expect(() => reasonOf('TIENDA', 'SPAM', '')).toThrow(BadRequestException);
    expect(() => reasonOf('TIENDA', 'cualquiera', '')).toThrow('Elegí un motivo.');
  });

  it('«Otro motivo» needs a word', () => {
    expect(() => reasonOf('CREADOR', 'OTRO', '   ')).toThrow('Contanos qué pasó.');
    expect(reasonOf('CREADOR', 'OTRO', 'Usa mis fotos').detalle).toBe('Usa mis fotos');
  });

  it('never cuts a report short of its limit', () => {
    expect(reasonOf('CHAT', 'ACOSO', 'a'.repeat(1200)).detalle).toHaveLength(1000);
  });

  it('puts the reports of a store and of its chats together', () => {
    const store = { sobre: 'TIENDA', id: 'e1' } as const;
    expect(subjectOf(target('TIENDA', { comercioId: 'e1' }))).toEqual(store);
    expect(subjectOf(target('CHAT', { comercioId: 'e1' }))).toEqual(store);
    expect(reportsAbout(store)).toEqual({ tipo: { in: ['TIENDA', 'CHAT'] }, comercioId: 'e1' });
  });

  it('keeps a product and a creator apart from any store', () => {
    const product = subjectOf(target('PRODUCTO', { comercioId: 'e1', productoId: 'p1' }));
    expect(product).toEqual({ sobre: 'PRODUCTO', id: 'p1' });
    expect(reportsAbout(product)).toEqual({ tipo: 'PRODUCTO', productoId: 'p1' });
    const creator = subjectOf(target('CREADOR', { creadorId: 'u1' }));
    expect(reportsAbout(creator)).toEqual({ creadorId: 'u1' });
  });

  it('knows whom a team reported from a chat (OR-B4-067)', () => {
    const inChat = { comercioId: 'e1', conversationId: 'c1' };
    const creator = target('PERSONA', { ...inChat, creadorId: 'u1' });
    expect(subjectOf(creator)).toEqual({ sobre: 'CREADOR', id: 'u1' });
    const customer = (compradorId: string | null) =>
      subjectOf(target('PERSONA', { ...inChat, reportadoId: 'k1', Reportado: { compradorId } }));
    expect(customer(null)).toEqual({ sobre: 'CLIENTE', id: 'k1' });
    // The same buyer in two stores is one person.
    expect(customer('b1')).toEqual({ sobre: 'CLIENTE', id: 'b1' });
    expect(reportsAbout(customer('b1'))).toEqual({
      tipo: 'PERSONA',
      Reportado: { OR: [{ id: 'b1' }, { compradorId: 'b1' }] },
    });
  });

  it('keeps a comment apart from its store (OR-B4-076)', () => {
    const opinion = subjectOf(target('OPINION', { comercioId: 'e1', opinionId: 'v1' }));
    expect(opinion).toEqual({ sobre: 'OPINION', id: 'v1' });
    expect(reportsAbout(opinion)).toEqual({ tipo: 'OPINION', opinionId: 'v1' });
  });

  it('asks Wapsell for a reason that explains the suspension', () => {
    expect(suspensionReason('  Vende réplicas de marcas  ')).toBe('Vende réplicas de marcas');
    expect(() => suspensionReason('          ')).toThrow(BadRequestException);
    expect(() => suspensionReason('porque sí')).toThrow('lo va a leer quien quede suspendido');
  });
});
