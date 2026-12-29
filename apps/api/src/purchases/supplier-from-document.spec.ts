import { DocumentLoadingService } from './document-loading.service';
import type { ArcaLookup } from '../arca/arca-xml';

/** Plan v2 stage B: what ARCA says shapes the supplier made from its first invoice. */
function serviceWith(arca: ArcaLookup) {
  const created: Array<Record<string, unknown>> = [];
  const db = {
    empresa: { findUnique: async () => ({ cuit: '20123456786' }) },
    proveedor: { findFirst: async () => null },
  };
  const service = new DocumentLoadingService(
    { forCompany: () => db } as never,
    {
      createSupplier: async (_company: string, dto: Record<string, unknown>) => {
        created.push(dto);
        return { id: 'prov-1', nombre: dto.nombre, activo: true };
      },
    } as never,
    {} as never,
    {} as never,
    { lookup: async () => arca } as never,
    {} as never,
  );
  return { service, created };
}

describe('plan v2 stage B — supplier from its first invoice', () => {
  it('takes the name, address and IVA condition from ARCA over what was read', async () => {
    const { service, created } = serviceWith({
      kind: 'found',
      active: true,
      state: 'ACTIVO',
      name: 'DELINTER SA',
      warnings: [],
      domicilio: 'RUTA 8 KM 600, RIO CUARTO, CORDOBA',
      condicionIva: 'RESPONSABLE_INSCRIPTO',
    });
    const answer = await service.supplierFromDocument(
      'co-1',
      { cuit: '30-71234567-1', nombre: 'Delinter (logo)' },
      'u-1',
    );
    expect(created).toEqual([
      {
        nombre: 'DELINTER SA',
        cuit: '30712345671',
        direccion: 'RUTA 8 KM 600, RIO CUARTO, CORDOBA',
        condicionIva: 'RESPONSABLE_INSCRIPTO',
      },
    ]);
    expect(answer).toMatchObject({ creado: true, arca: 'found', avisos: [] });
  });

  it('never refuses for what ARCA says: an inactive or unknown CUIT is a warning', async () => {
    const inactive = serviceWith({
      kind: 'found',
      active: false,
      state: 'INACTIVO',
      name: 'VIEJA SRL',
      warnings: [],
    });
    expect(
      (await inactive.service.supplierFromDocument('co-1', { cuit: '30712345671' }, 'u-1')).avisos,
    ).toEqual(['En ARCA el CUIT figura inactivo.']);
    const unknown = serviceWith({ kind: 'missing' });
    const answer = await unknown.service.supplierFromDocument(
      'co-1',
      { cuit: '30712345671', nombre: 'Leída SA' },
      'u-1',
    );
    expect(unknown.created[0]).toEqual({ nombre: 'Leída SA', cuit: '30712345671' });
    expect(answer.avisos).toEqual(['ARCA no tiene ese CUIT: revisá que esté bien leído.']);
  });

  it('refuses a misread CUIT and the Business own', async () => {
    const { service } = serviceWith({ kind: 'missing' });
    await expect(
      service.supplierFromDocument('co-1', { cuit: '30712345670', nombre: 'X' }, 'u-1'),
    ).rejects.toThrow('dígito verificador');
    await expect(
      service.supplierFromDocument('co-1', { cuit: '20123456786', nombre: 'X' }, 'u-1'),
    ).rejects.toThrow('CUIT del negocio');
  });
});
