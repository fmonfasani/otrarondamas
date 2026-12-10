import { describe, expect, it } from 'vitest';
import {
  parseChatText,
  parseInline,
  plainChatText,
  toggleList,
  toggleStyle,
} from '~/utils/chat-format';

describe('chat text formatting', () => {
  it('reads the WhatsApp markers', () => {
    expect(parseInline('hola *mundo* y _vos_')).toEqual([
      { text: 'hola ', styles: [] },
      { text: 'mundo', styles: ['b'] },
      { text: ' y ', styles: [] },
      { text: 'vos', styles: ['i'] },
    ]);
    expect(parseInline('__sub__ ~no~ `a*b*c`')).toEqual([
      { text: 'sub', styles: ['u'] },
      { text: ' ', styles: [] },
      { text: 'no', styles: ['s'] },
      { text: ' ', styles: [] },
      { text: 'a*b*c', styles: ['code'] },
    ]);
  });

  it('nests styles', () => {
    expect(parseInline('*muy _importante_*')).toEqual([
      { text: 'muy ', styles: ['b'] },
      { text: 'importante', styles: ['b', 'i'] },
    ]);
  });

  it('leaves alone what is not formatting', () => {
    for (const text of [
      'snake_case_name',
      '2*3*4',
      'ana_perez@mail.com',
      '* suelto',
      'a * b *',
      '*sin cerrar',
    ]) {
      expect(parseInline(text)).toEqual([{ text, styles: [] }]);
    }
  });

  it('reads bullets and numbered lines', () => {
    const lines = parseChatText('Pedido:\n- 2 yerbas\n• *1* azúcar\n3. pagar');
    expect(lines.map((l) => [l.list, l.number ?? null])).toEqual([
      [null, null],
      ['ul', null],
      ['ul', null],
      ['ol', 3],
    ]);
    expect(lines[2].segments).toEqual([
      { text: '1', styles: ['b'] },
      { text: ' azúcar', styles: [] },
    ]);
    expect(plainChatText('*hola*\n- uno\n2) dos')).toBe('hola\n• uno\n2. dos');
  });

  it('the toolbar wraps and unwraps the selection', () => {
    const on = toggleStyle('hola mundo ', 5, 11, 'b');
    expect(on).toEqual({ value: 'hola *mundo* ', start: 6, end: 11 });
    expect(toggleStyle(on.value, on.start, on.end, 'b')).toEqual({
      value: 'hola mundo ',
      start: 5,
      end: 10,
    });
    expect(toggleStyle('', 0, 0, 'u')).toEqual({ value: '____', start: 2, end: 2 });
  });

  it('the toolbar turns lines into a list and back', () => {
    const on = toggleList('uno\ndos\ntres', 1, 6, 'ol');
    expect(on.value).toBe('1. uno\n2. dos\ntres');
    expect(toggleList(on.value, 0, on.end, 'ol').value).toBe('uno\ndos\ntres');
    expect(toggleList('a', 0, 0, 'ul').value).toBe('- a');
  });
});

describe('programming a message', () => {
  it('gives the datetime-local value in the viewer time and a short label', async () => {
    const { inputDateTime, scheduledLabel } = await import('~/utils/chat-format');
    expect(inputDateTime(new Date(2026, 11, 10, 9, 5))).toBe('2026-12-10T09:05');
    expect(scheduledLabel(new Date(2026, 11, 10, 18, 30).toISOString())).toContain('18:30');
  });
});
