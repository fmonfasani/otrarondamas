/**
 * Chat composer, stage 1 (Owner, 2026-12-10): text formatting the WhatsApp way. The message stays
 * plain text with markers, so nothing changes in the database and an older app still reads it:
 *
 *   *negrita*   _cursiva_   __subrayado__   ~tachado~   `código`
 *   - viñeta    1. numerada        (at the start of a line)
 *
 * A marker opens only after a space or punctuation and closes only before one, so `snake_case`,
 * `2*3*4` and an email stay as they are.
 */
export type ChatStyle = 'b' | 'i' | 'u' | 's' | 'code';
export type ChatSegment = { text: string; styles: ChatStyle[] };
export type ChatLine = { list: 'ul' | 'ol' | null; number?: number; segments: ChatSegment[] };

const MARKERS: { mark: string; style: ChatStyle }[] = [
  { mark: '`', style: 'code' },
  { mark: '__', style: 'u' },
  { mark: '*', style: 'b' },
  { mark: '_', style: 'i' },
  { mark: '~', style: 's' },
];

const isWord = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
const isSpace = (ch: string | undefined) => ch === undefined || /\s/.test(ch);

function closing(text: string, mark: string, from: number): number {
  for (let j = text.indexOf(mark, from); j !== -1; j = text.indexOf(mark, j + 1)) {
    if (j > from && !isSpace(text[j - 1]) && !isWord(text[j + mark.length])) return j;
  }
  return -1;
}

function push(out: ChatSegment[], text: string, styles: ChatStyle[]) {
  if (!text) return;
  const last = out.at(-1);
  if (last && last.styles.join() === styles.join()) last.text += text;
  else out.push({ text, styles });
}

/** The inline segments of one line, with their styles (nested markers add up). */
export function parseInline(text: string, styles: ChatStyle[] = []): ChatSegment[] {
  const out: ChatSegment[] = [];
  let plain = '';
  let i = 0;
  while (i < text.length) {
    const found = MARKERS.find(({ mark, style }) => {
      if (!text.startsWith(mark, i) || styles.includes(style)) return false;
      const start = i + mark.length;
      return !isWord(text[i - 1]) && !isSpace(text[start]) && closing(text, mark, start) !== -1;
    });
    if (!found) {
      plain += text[i];
      i += 1;
      continue;
    }
    const start = i + found.mark.length;
    const end = closing(text, found.mark, start);
    push(out, plain, styles);
    plain = '';
    const inner = text.slice(start, end);
    const nested = [...styles, found.style];
    if (found.style === 'code') push(out, inner, nested);
    else for (const s of parseInline(inner, nested)) push(out, s.text, s.styles);
    i = end + found.mark.length;
  }
  push(out, plain, styles);
  return out;
}

const BULLET = /^\s*[-•]\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,3})[.)]\s+(.*)$/;

/** The message, line by line: lists and inline styles. */
export function parseChatText(text: string): ChatLine[] {
  return text.split('\n').map((line) => {
    const bullet = BULLET.exec(line);
    if (bullet) return { list: 'ul', segments: parseInline(bullet[1]) };
    const numbered = NUMBERED.exec(line);
    if (numbered)
      return { list: 'ol', number: Number(numbered[1]), segments: parseInline(numbered[2]) };
    return { list: null, segments: parseInline(line) };
  });
}

/** The text without markers, for previews and notifications. */
export function plainChatText(text: string): string {
  return parseChatText(text)
    .map((line) => {
      const body = line.segments.map((s) => s.text).join('');
      if (line.list === 'ul') return `• ${body}`;
      if (line.list === 'ol') return `${line.number}. ${body}`;
      return body;
    })
    .join('\n');
}

export type Edit = { value: string; start: number; end: number };

const STYLE_MARK: Record<ChatStyle, string> = { b: '*', i: '_', u: '__', s: '~', code: '`' };

/**
 * The toolbar's B / I / U / S / code: wraps the selection in the marker, or takes it away when the
 * selection is already wrapped. With nothing selected it leaves the cursor between two markers.
 */
export function toggleStyle(value: string, start: number, end: number, style: ChatStyle): Edit {
  const mark = STYLE_MARK[style];
  const n = mark.length;
  const before = value.slice(start - n, start);
  const after = value.slice(end, end + n);
  if (before === mark && after === mark) {
    return {
      value: value.slice(0, start - n) + value.slice(start, end) + value.slice(end + n),
      start: start - n,
      end: end - n,
    };
  }
  // Trailing spaces stay outside, or the marker would not close.
  let stop = end;
  while (stop > start && /\s/.test(value[stop - 1])) stop -= 1;
  const selected = value.slice(start, stop);
  return {
    value: value.slice(0, start) + mark + selected + mark + value.slice(stop),
    start: start + n,
    end: start + n + selected.length,
  };
}

/** The toolbar's bullets and numbers: every selected line becomes (or stops being) a list item. */
export function toggleList(value: string, start: number, end: number, list: 'ul' | 'ol'): Edit {
  const from = value.lastIndexOf('\n', start - 1) + 1;
  const toBreak = value.indexOf('\n', end);
  const to = toBreak === -1 ? value.length : toBreak;
  const lines = value.slice(from, to).split('\n');
  const pattern = list === 'ul' ? BULLET : NUMBERED;
  const all = lines.every((line) => pattern.test(line));
  const changed = lines.map((line, index) => {
    const bare = line.replace(BULLET, '$1').replace(NUMBERED, '$2');
    if (all) return bare;
    return list === 'ul' ? `- ${bare}` : `${index + 1}. ${bare}`;
  });
  const block = changed.join('\n');
  return {
    value: value.slice(0, from) + block + value.slice(to),
    start: from,
    end: from + block.length,
  };
}

/** A contact as text in the box (the customer reviews it before sending). */
export function contactText(name: string, phone: string): string {
  return [`👤 *${name.trim() || 'Contacto'}*`, phone.trim() ? `📞 ${phone.trim()}` : '']
    .filter(Boolean)
    .join('\n');
}

/** Composer stage 2 — a date for `<input type="datetime-local">`, in the viewer's own time. */
export function inputDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** «mié 10/12 18:30» — when a programmed message goes out. */
export function scheduledLabel(iso: string): string {
  return new Date(iso).toLocaleString('es-AR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}
