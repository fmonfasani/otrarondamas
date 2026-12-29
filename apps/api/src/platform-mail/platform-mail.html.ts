import { isTag, isText, type ChildNode, type Element } from 'domhandler';
import { parseDocument } from 'htmlparser2';

/**
 * SSD-MAIL-001 v0.4 — the HTML the administrator writes in the editor (format, fonts, signature).
 * Whatever the browser sends is parsed and written again from a closed list: only these tags,
 * these attributes and these style values. No scripts, forms, frames, images, event handlers or
 * other styles; links only to the web or to an address. Everything else is dropped or unwrapped.
 */

/** Longest HTML body (the text limit is 50 000; markup adds to it). */
export const HTML_MAX = 200_000;

/** Longest signature. */
export const SIGNATURE_MAX = 20_000;

/** Tags that are kept, with the attributes each may carry. */
const STYLED = new Set(['p', 'div', 'h1', 'h2', 'h3', 'blockquote', 'li', 'span']);
const PLAIN = ['strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol'];
const VOID = new Set(['br', 'hr']);
const KEPT = new Set([...STYLED, ...PLAIN, ...VOID, 'a']);

/** Tags dropped with everything inside them: their content is not text for the reader. */
const DROPPED = new Set([
  'script',
  'style',
  'template',
  'noscript',
  'noembed',
  'noframes',
  'iframe',
  'object',
  'embed',
  'textarea',
  'select',
  'option',
  'title',
  'head',
  'svg',
  'math',
  'xmp',
]);

/** A font list, a size, a color, an alignment: what the editor's toolbar sets, nothing else. */
const HEX_COLOR = /^#[\da-f]{3,8}$/i;
const RGB_COLOR = /^rgba?\([\d.%,\s]{5,40}\)$/i;
const COLOR = { test: (value: string) => HEX_COLOR.test(value) || RGB_COLOR.test(value) };
const STYLES = new Map<string, { test: (value: string) => boolean }>(
  Object.entries({
    'font-family': /^[\w\s,'"-]{1,120}$/,
    'font-size': /^\d{1,2}(?:\.\d)?(?:px|pt|em|rem)$/,
    color: COLOR,
    'background-color': COLOR,
    'text-align': /^(?:left|right|center|justify)$/,
  }),
);

/** Deeper than this, the rest of a branch is dropped. */
const MAX_DEPTH = 64;

const escapeText = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', '&quot;');

function cleanStyle(style: string | undefined): string {
  if (!style) return '';
  const kept: string[] = [];
  for (const declaration of style.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 0) continue;
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (STYLES.get(property)?.test(value)) {
      kept.push(`${property}:${value}`);
    }
  }
  return kept.join(';');
}

/** Only http, https and mailto; nothing relative, nothing with hidden characters. */
function cleanHref(href: string | undefined): string | null {
  const value = href?.trim() ?? '';
  // eslint-disable-next-line no-control-regex
  if (!value || /\p{Cc}|\s/u.test(value)) return null;
  return /^(?:https?:\/\/|mailto:)/i.test(value) ? value : null;
}

function writeElement(node: Element, depth: number): string {
  const tag = node.name.toLowerCase();
  if (DROPPED.has(tag)) return '';
  const inner = () => writeNodes(node.children, depth + 1);
  if (!KEPT.has(tag)) return inner();
  if (VOID.has(tag)) return `<${tag} />`;
  let attributes = '';
  if (tag === 'a') {
    const href = cleanHref(node.attribs.href);
    attributes =
      (href ? ` href="${escapeAttribute(href)}"` : '') +
      ' target="_blank" rel="noopener noreferrer"';
  } else if (STYLED.has(tag)) {
    const style = cleanStyle(node.attribs.style);
    if (style) attributes = ` style="${escapeAttribute(style)}"`;
  }
  return `<${tag}${attributes}>${inner()}</${tag}>`;
}

function writeNodes(nodes: ChildNode[], depth: number): string {
  if (depth > MAX_DEPTH) return '';
  let out = '';
  for (const node of nodes) {
    if (isText(node)) out += escapeText(node.data);
    else if (isTag(node)) out += writeElement(node, depth);
    // Comments, directives and CDATA are dropped.
  }
  return out;
}

/** The editor's HTML, written again from the allowed list. */
export function cleanMailHtml(html: string): string {
  return writeNodes(parseDocument(html).children, 0).trim();
}

const BLOCK_END = new Set(['p', 'div', 'h1', 'h2', 'h3', 'blockquote', 'li']);

function nodeText(node: ChildNode, depth: number): string {
  if (isText(node)) return node.data.replaceAll('\u00a0', ' ');
  if (!isTag(node)) return '';
  const tag = node.name.toLowerCase();
  if (DROPPED.has(tag)) return '';
  if (tag === 'br') return '\n';
  const inner = textOf(node.children, depth + 1);
  if (tag === 'li') return `• ${inner}\n`;
  return BLOCK_END.has(tag) ? `${inner}\n` : inner;
}

function textOf(nodes: ChildNode[], depth: number): string {
  if (depth > MAX_DEPTH) return '';
  return nodes.map((node) => nodeText(node, depth)).join('');
}

/** Lines without trailing blanks and at most one empty line in a row. */
export function tidyLines(text: string): string {
  const out: string[] = [];
  for (const line of text.split('\n').map((l) => l.trimEnd())) {
    if (line === '' && out[out.length - 1] === '') continue;
    out.push(line);
  }
  return out.join('\n').trim();
}

/** The plain-text version of a body: what text-only clients and the search read. */
export function mailHtmlToText(html: string): string {
  return tidyLines(textOf(parseDocument(html).children, 0));
}

/** Whether a body has something to read once the markup is gone. */
export function hasMailContent(html: string): boolean {
  return mailHtmlToText(html).length > 0;
}

/**
 * The body as it goes out: a wrapper with a readable default font, so a mail without a chosen font
 * looks the same in every client.
 */
export function mailDocumentHtml(body: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1f2937">${body}</div>`;
}
