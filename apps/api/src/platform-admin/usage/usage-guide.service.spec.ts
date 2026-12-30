import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { UsageGuideService, guideMail } from './usage-guide.service';

type Owner = { nombre: string; email: string } | null;
type Options = { sinUsar?: string[]; owner?: Owner; mailboxes?: string[]; business?: boolean };
type ComposeCall = [string, string, { para: string; asunto: string; cuerpo: string; modo: string }];

/** PLAN-PLT-USO-002 fase 5 — the Owner's fixed guide, prepared as a draft, never sent here. */
describe('UsageGuideService', () => {
  const now = new Date('2026-12-30T15:00:00Z');
  const ana = { nombre: 'Ana', email: 'ana@kiosco.test' };

  function setup(options: Options = {}) {
    const owner = options.owner === undefined ? ana : options.owner;
    const business = options.business === false ? null : { nombre: 'Kiosco Dos' };
    const mailboxes = (options.mailboxes ?? ['buzon-1']).map((id) => ({ id }));
    const sinUsar = (options.sinUsar ?? ['reportes']).map((clave) => ({ clave }));
    const prisma = {
      empresa: { findFirst: jest.fn(async () => business) },
      membership: { findFirst: jest.fn(async () => (owner ? { User: owner } : null)) },
      correoPlataformaBuzon: { findMany: jest.fn(async () => mailboxes) },
      auditLog: { create: jest.fn(async () => ({})) },
    };
    const usage = { businessProfile: jest.fn(async () => ({ sinUsar })) };
    const mail = { compose: jest.fn(async () => ({ id: 'mensaje-1', estado: 'BORRADOR' })) };
    const guides = new UsageGuideService(prisma as never, usage as never, mail as never);
    return { guides, prisma, mail };
  }

  it("leaves the fixed guide as a draft for the Owner and writes it to the Business's log", async () => {
    const { guides, prisma, mail } = setup();
    const result = await guides.prepare('admin-1', 'b2', 'reportes', undefined, now);
    expect(result).toEqual({ mensajeId: 'mensaje-1', para: 'ana@kiosco.test' });
    const [[admin, buzon, input]] = mail.compose.mock.calls as unknown as ComposeCall[];
    expect([admin, buzon]).toEqual(['admin-1', 'buzon-1']);
    // A draft: nothing goes out until the administrator sends it from Correo.
    expect(input.modo).toBe('borrador');
    expect(input.para).toBe('ana@kiosco.test');
    expect(input.asunto).toBe('Cómo usar Reportes en Wapsell');
    expect(input.cuerpo).toContain('Hola Ana:');
    expect(input.cuerpo).toContain('Kiosco Dos no usó Reportes');
    expect(input.cuerpo).toMatch(/\/panel\/reportes$/m);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'b2',
        usuarioId: 'admin-1',
        accion: 'PLATFORM_GUIA_PREPARADA',
        entidadId: 'mensaje-1',
      }),
    });
  });

  it('prepares nothing for a función the Business uses or its plan lacks', async () => {
    const { guides, mail, prisma } = setup({ sinUsar: ['caja'] });
    const prepared = guides.prepare('admin-1', 'b2', 'reportes', undefined, now);
    await expect(prepared).rejects.toBeInstanceOf(ConflictException);
    expect(mail.compose).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('refuses an unknown función, one without a screen, and an unknown Business', async () => {
    const unknown = setup().guides.prepare('a', 'b2', 'no-existe');
    await expect(unknown).rejects.toBeInstanceOf(NotFoundException);
    const noScreen = setup().guides.prepare('a', 'b2', 'sesion');
    await expect(noScreen).rejects.toBeInstanceOf(BadRequestException);
    const noBusiness = setup({ business: false }).guides.prepare('a', 'b2', 'reportes');
    await expect(noBusiness).rejects.toBeInstanceOf(NotFoundException);
  });

  it('needs an Owner with an address and one mailbox to write from', async () => {
    const noOwner = setup({ owner: null }).guides.prepare('a', 'b2', 'reportes');
    await expect(noOwner).rejects.toBeInstanceOf(ConflictException);
    const noMailbox = setup({ mailboxes: [] }).guides.prepare('a', 'b2', 'reportes');
    await expect(noMailbox).rejects.toBeInstanceOf(ConflictException);
    const two = setup({ mailboxes: ['b-1', 'b-2'] });
    await expect(two.guides.prepare('a', 'b2', 'reportes')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await two.guides.prepare('a', 'b2', 'reportes', 'b-2');
    expect(two.mail.compose.mock.calls[0]).toEqual(['a', 'b-2', expect.anything()]);
  });

  it('greets without a name when the Owner has none', () => {
    const text = guideMail({ owner: ' ', negocio: 'N', modulo: 'M', funcion: 'F', url: 'u' });
    expect(text.cuerpo.startsWith('Hola:\n')).toBe(true);
  });
});
