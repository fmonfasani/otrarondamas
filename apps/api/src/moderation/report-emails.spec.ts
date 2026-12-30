import { liftedEmail, newReportEmail, subjectName, suspendedEmail } from './report-emails';

const report = {
  sobre: 'PRODUCTO',
  nombre: 'Zapatillas <b>Nike</b>',
  tienda: 'Kiosco Sol',
  chat: false,
  motivo: 'ESTAFA',
  detalle: 'Son <script>truchas</script>',
  link: 'https://app.wapsell.test/es/platform-admin/reportes',
} as const;

describe('the emails of a report (OR-B4-065)', () => {
  it('names what was reported as people do', () => {
    expect(subjectName('TIENDA', 'Kiosco Sol', null)).toBe('la tienda Kiosco Sol');
    expect(subjectName('CREADOR', '@lucia', null)).toBe('el perfil de @lucia');
    expect(subjectName('PRODUCTO', 'Yerba', 'Kiosco Sol')).toBe('el producto Yerba (Kiosco Sol)');
  });

  it('tells Wapsell what and why, with everything people wrote as plain text', () => {
    const { subject, html } = newReportEmail(report);
    expect(subject).toBe('Reportaron el producto Zapatillas <b>Nike</b> (Kiosco Sol)');
    expect(html).toContain('Motivo: Estafa o engaño');
    expect(html).toContain('/es/platform-admin/reportes');
    expect(html).not.toContain('<b>Nike</b>');
    expect(html).not.toContain('<script>');
    expect(newReportEmail({ ...report, chat: true }).html).toContain('desde el chat');
  });

  it('keeps the subject in one line', () => {
    const { subject } = newReportEmail({ ...report, nombre: 'Uno\r\nBcc: otro@example.test' });
    expect(subject).not.toMatch(/[\r\n]/);
    expect(subject.length).toBeLessThan(120);
  });

  it('gives the suspended one the reason and where to answer', () => {
    const { subject, html } = suspendedEmail('TIENDA', 'Kiosco Sol', null, 'Vende <i>réplicas</i>');
    expect(subject).toBe('Wapsell suspendió la tienda Kiosco Sol');
    expect(html).toContain('Motivo: Vende &lt;i&gt;réplicas&lt;/i&gt;');
    expect(html).toContain('admin@wapsell.com');
    expect(html).toContain('terminá los pedidos en curso');
  });

  it('tells a customer that only the chats close (OR-B4-067)', () => {
    const { subject, html } = suspendedEmail('CLIENTE', 'Ana', null, 'Insultó a un vendedor');
    expect(subject).toBe('Wapsell suspendió la cuenta de Ana');
    expect(html).toContain('podés seguir comprando');
  });

  it('tells who wrote a comment that the stars stay (OR-B4-076)', () => {
    const { subject, html } = suspendedEmail(
      'OPINION',
      'Ana G.',
      'Kiosco Sol',
      'Insulta a alguien',
    );
    expect(subject).toBe('Wapsell suspendió la opinión de Ana G. en Kiosco Sol');
    expect(html).toContain('Las estrellas que pusiste siguen contando');
  });

  it('says what comes back when the suspension is lifted', () => {
    expect(liftedEmail('PRODUCTO', 'Yerba', 'Kiosco Sol').html).toContain('volver a publicarlo');
    expect(liftedEmail('CREADOR', '@lucia', null).html).toContain('Tu perfil quedó privado');
  });
});
