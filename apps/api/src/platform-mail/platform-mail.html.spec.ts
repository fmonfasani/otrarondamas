import {
  cleanMailHtml,
  hasMailContent,
  mailDocumentHtml,
  mailHtmlToText,
} from './platform-mail.html';

// SSD-MAIL-001 v0.4 — only the editor's formatting goes out and is kept.
describe('SSD-MAIL-001 — the HTML written in the editor', () => {
  it('keeps format, fonts, sizes, colors, lists, quotes and alignment', () => {
    const html =
      '<p style="text-align:center"><strong>Hola</strong> <em>Ana</em> <u>ya</u> <s>no</s></p>' +
      '<p><span style="font-family:Georgia, serif;font-size:18px;color:#1d4ed8">Texto</span></p>' +
      '<ul><li>uno</li></ul><ol><li>dos</li></ol><blockquote><p>cita</p></blockquote><h2>Título</h2><hr>';
    expect(cleanMailHtml(html)).toBe(
      '<p style="text-align:center"><strong>Hola</strong> <em>Ana</em> <u>ya</u> <s>no</s></p>' +
        '<p><span style="font-family:Georgia, serif;font-size:18px;color:#1d4ed8">Texto</span></p>' +
        '<ul><li>uno</li></ul><ol><li>dos</li></ol><blockquote><p>cita</p></blockquote><h2>Título</h2><hr />',
    );
  });

  it("keeps what the editor writes, with the browser's spacing in styles", () => {
    expect(
      cleanMailHtml(
        '<p style="text-align: center;"><span style="font-family: Georgia, serif; font-size: 18px;"><strong>Hola</strong></span></p><ul><li><p>uno</p></li></ul>',
      ),
    ).toBe(
      '<p style="text-align:center"><span style="font-family:Georgia, serif;font-size:18px"><strong>Hola</strong></span></p><ul><li><p>uno</p></li></ul>',
    );
  });

  it('drops scripts, frames, forms, images, handlers and other styles', () => {
    const html =
      '<p onclick="x()">a<script>alert(1)</script></p><iframe src="https://x.test"></iframe>' +
      '<form><input name="p"></form><img src="https://tracker.test/p.gif">' +
      '<span style="position:fixed;background:url(https://x.test/a.png);color:#b91c1c">b</span>';
    expect(cleanMailHtml(html)).toBe('<p>a</p><span style="color:#b91c1c">b</span>');
  });

  it('only links to the web or to an address, opening apart', () => {
    expect(cleanMailHtml('<a href="javascript:alert(1)">x</a>')).toBe(
      '<a target="_blank" rel="noopener noreferrer">x</a>',
    );
    expect(cleanMailHtml('<a href="https://wapsell.com">w</a>')).toBe(
      '<a href="https://wapsell.com" target="_blank" rel="noopener noreferrer">w</a>',
    );
    expect(cleanMailHtml('<a href="mailto:ana@cliente.com">a</a>')).toContain(
      'href="mailto:ana@cliente.com"',
    );
  });

  it('does not let a quote, a hidden character or a comment open a way in', () => {
    expect(cleanMailHtml('<a href="java&#x09;script:alert(1)">x</a>')).not.toContain('href');
    expect(cleanMailHtml('<a href=" JAVASCRIPT:alert(1)">x</a>')).not.toContain('href');
    expect(cleanMailHtml('<a href="//evil.test">x</a>')).not.toContain('href');
    expect(
      cleanMailHtml('<span style="font-family:a&quot; onmouseover=&quot;alert(1)">x</span>'),
    ).not.toContain('onmouseover="');
    expect(cleanMailHtml('<!-- <script>alert(1)</script> -->ok')).toBe('ok');
    expect(cleanMailHtml('<textarea/><img src=x onerror=alert(1)></textarea/>b')).not.toMatch(
      /<img|onerror=/,
    );
    expect(cleanMailHtml('<svg><a href="javascript:alert(1)">x</a></svg>')).toBe('');
    expect(cleanMailHtml('<p>&lt;script&gt;</p>')).toBe('<p>&lt;script&gt;</p>');
  });

  it('stops at a deep nesting instead of walking it all', () => {
    const deep = '<div>'.repeat(5000) + 'x' + '</div>'.repeat(5000);
    expect(cleanMailHtml(deep)).not.toContain('x');
  });

  it('refuses a style value that is not a font, size, color or alignment', () => {
    expect(cleanMailHtml('<span style="font-size:expression(alert(1))">a</span>')).toBe(
      '<span>a</span>',
    );
    expect(cleanMailHtml('<p style="text-align:inherit">a</p>')).toBe('<p>a</p>');
  });

  it('turns the body into plain text for text-only clients', () => {
    expect(
      mailHtmlToText('<p>Hola &amp; chau</p><ul><li>uno</li><li>dos</li></ul><p>a<br>b</p>'),
    ).toBe('Hola & chau\n• uno\n• dos\na\nb');
  });

  it('knows an empty editor from a written one', () => {
    expect(hasMailContent('<p></p><p> </p>')).toBe(false);
    expect(hasMailContent('<p>ok</p>')).toBe(true);
  });

  it('sends it inside a readable default font', () => {
    expect(mailDocumentHtml('<p>x</p>')).toMatch(
      /^<div style="font-family:Arial[^"]*"><p>x<\/p><\/div>$/,
    );
  });
});
