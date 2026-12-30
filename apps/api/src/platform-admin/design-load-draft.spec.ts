import { NotFoundException } from '@nestjs/common';
import { PlatformAdminService } from './platform-admin.service';
import { effectiveValues } from '../design-system/design-draft';

/** DSM — loading a version or a preset into the draft (Owner, 2026-12-03). Never publishes. */
describe('PlatformAdminService.designLoadDraft', () => {
  const baseline = effectiveValues(null);
  let rows: Array<Record<string, unknown>>;
  let prisma: Record<string, any>;
  let service: PlatformAdminService;

  beforeEach(() => {
    rows = [
      { id: 'v1', number: 1, status: 'SUPERSEDED', tokens: baseline, isBaseline: true },
      {
        id: 'v2',
        number: 2,
        status: 'PUBLISHED',
        tokens: { ...baseline, '--action-primary': '#c2410c' },
      },
    ];
    const match = (where: Record<string, unknown>) =>
      rows.find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) ?? null;
    prisma = {
      designTokenVersion: {
        findFirst: jest.fn(async ({ where }) => match(where)),
        findUnique: jest.fn(async ({ where }) => match(where)),
        findMany: jest.fn(async () =>
          [...rows].sort((a, b) => (b.number as number) - (a.number as number)),
        ),
        aggregate: jest.fn(async () => ({
          _max: { number: Math.max(...rows.map((r) => r.number as number)) },
        })),
        create: jest.fn(async ({ data }) => {
          const row = { id: `v${data.number}`, ...data };
          rows.push(row);
          return row;
        }),
        update: jest.fn(async ({ where, data }) => Object.assign(match(where)!, data)),
      },
      usuario: { findUnique: jest.fn(async () => ({ businessId: 'wapsell' })) },
      auditLog: { create: jest.fn(async () => ({})) },
    };
    service = new PlatformAdminService(prisma as never, {} as never, {} as never, {} as never);
  });

  const draft = () => rows.find((r) => r.status === 'DRAFT');

  it('opens a draft with the values of an older version, without publishing', async () => {
    const result = await service.designLoadDraft({ version: 1 }, 'admin');
    expect(draft()?.tokens).toEqual(baseline);
    expect(draft()?.note).toBe('Cargado desde la versión 1');
    expect(rows.find((r) => r.number === 2)?.status).toBe('PUBLISHED');
    expect(result.draft?.changed).toEqual(['--action-primary']);
  });

  it('replaces the open draft with a preset over the baseline', async () => {
    await service.designLoadDraft({ version: 1 }, 'admin');
    await service.designLoadDraft({ preset: 'alto-contraste' }, 'admin');
    expect(rows.filter((r) => r.status === 'DRAFT')).toHaveLength(1);
    expect((draft()?.tokens as Record<string, string>)['--action-primary']).toBe('#f68677');
    expect((draft()?.tokens as Record<string, string>)['--button-primary-bg']).toBe('#1f5490');
    expect(draft()?.note).toBe('Cargado desde el preestablecido «Alto contraste»');
  });

  it('lists the presets with the registry', async () => {
    const registry = await service.designRegistry();
    expect(registry.presets.map((p) => p.id)).toEqual(['pastel', 'alto-contraste']);
  });

  it('rejects an unknown preset or version', async () => {
    await expect(service.designLoadDraft({ preset: 'nope' }, 'admin')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.designLoadDraft({ version: 99 }, 'admin')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
