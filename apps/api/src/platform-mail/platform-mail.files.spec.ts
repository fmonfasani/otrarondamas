import { forwardHeader, forwardSubject, refusedFile, uploadedName } from './platform-mail.files';

describe('SSD-MAIL-001 v0.6 — files sent with a mail', () => {
  it('reads the name as it was typed, without folders or control characters', () => {
    const latin1 = Buffer.from('café año.pdf', 'utf8').toString('latin1');
    expect(uploadedName(latin1)).toBe('café año.pdf');
    expect(uploadedName('plain.txt')).toBe('plain.txt');
    expect(uploadedName('C:\\Users\\ana\\..\\x.pdf')).toBe('x.pdf');
    expect(uploadedName('../../etc/passwd')).toBe('passwd');
    expect(uploadedName('a\u0000b.pdf')).toBe('ab.pdf');
    expect(uploadedName('   ')).toBe('adjunto');
  });

  it('refuses programs, empty files and files over 10 MB', () => {
    expect(refusedFile('factura.pdf', 100)).toBeNull();
    expect(refusedFile('instalar.EXE', 100)).toMatch(/programas/);
    expect(refusedFile('script.ps1', 100)).toMatch(/programas/);
    expect(refusedFile('vacio.txt', 0)).toMatch(/vacío/);
    expect(refusedFile('grande.zip', 10 * 1024 * 1024 + 1)).toMatch(/10 MB/);
    expect(refusedFile('.exe', 100)).toBeNull();
  });
});

describe('SSD-MAIL-001 v0.6 — forwarding', () => {
  it('starts the subject with RV once', () => {
    expect(forwardSubject('Factura')).toBe('RV: Factura');
    expect(forwardSubject('RV: Factura')).toBe('RV: Factura');
    expect(forwardSubject('Fwd: Factura')).toBe('Fwd: Factura');
    expect(forwardSubject('')).toBe('RV:');
  });

  it('says who sent it, when and to whom, escaped', () => {
    const header = forwardHeader({
      de: 'Ana <ana@cliente.com>',
      para: ['fede@equipo.wapsell.com'],
      cc: ['jefa@cliente.com'],
      asunto: '<script>',
      fecha: 'martes',
    });
    expect(header).toContain('De: Ana &lt;ana@cliente.com&gt;');
    expect(header).toContain('Asunto: &lt;script&gt;');
    expect(header).toContain('CC: jefa@cliente.com');
    expect(header).not.toContain('<script>');
  });
});
