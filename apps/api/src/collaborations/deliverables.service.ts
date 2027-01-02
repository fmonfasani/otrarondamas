import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { argentinaToday } from '../payments/payments-query.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { PersonScopedPrismaService } from '../prisma/person-scoped-prisma.service';
import type { AgreementRow } from './agreement-view';
import { AgreementsService } from './agreements.service';
import {
  addDays,
  assertEvidence,
  bad,
  badMove,
  conflict,
  EXTENSION_DAYS,
  toDate,
  toDay,
} from './collaboration-rules';
import { audit, settleCampaign, type Tx } from './collaboration-tx';

type Deliverable = AgreementRow['Deliverable'][number];
const notFound = () =>
  new NotFoundException({
    code: 'ENTREGABLE_NO_ENCONTRADO',
    message: 'Esa publicación no existe.',
  });

/** SSD-COL-001 §21.3 — what the creator delivers and the business reviews, only while it runs. */
@Injectable()
export class DeliverablesService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly persons: PersonScopedPrismaService,
    private readonly agreements: AgreementsService,
  ) {}

  /** UC-COL-04: late is fine, and it shows. Someone else's is a 404. */
  async send(creadorUserId: string, id: string, rawUrl: string) {
    const evidenciaUrl = assertEvidence(rawUrl);
    const found = await this.persons.forPerson(creadorUserId).deliverable.findFirst({
      where: { id, CampaignAgreement: { is: { creadorUserId } } },
      select: { businessId: true, agreementId: true },
    });
    if (!found) throw notFound();
    const change = this.change(
      found,
      id,
      ['PENDIENTE', 'VENCIDO', 'CAMBIOS_PEDIDOS'],
      async (tx, a, d) => {
        await this.move(tx, d, {
          estado: 'ENVIADO',
          evidenciaUrl,
          // Its first sending says whether it was in time, however many changes came after.
          enviadoAt: d.enviadoAt ?? new Date(),
        });
        await audit(tx, a.businessId, null, ['Deliverable', id], 'ENTREGABLE_ENVIADO', {
          orden: d.orden,
        });
      },
    );
    return this.agreements.thenTell(found.businessId, change, 'ENVIADO', 'COMERCIO');
  }

  /** BR-COL-010: with the last one approved, the agreement is fulfilled. */
  async approve(businessId: string, usuarioId: string, id: string) {
    const found = await this.ofBusiness(businessId, id);
    const change = this.change(found, id, ['ENVIADO'], async (tx, a, d) => {
      await this.move(tx, d, { estado: 'APROBADO', revisadoAt: new Date() });
      await audit(tx, businessId, usuarioId, ['Deliverable', id], 'ENTREGABLE_APROBADO', {
        orden: d.orden,
      });
      if (a.Deliverable.every((x) => x.id === id || x.estado === 'APROBADO')) {
        await this.agreements.move(tx, a, { estado: 'CUMPLIDO' });
        await audit(tx, businessId, null, ['CampaignAgreement', a.id], 'ACUERDO_CUMPLIDO', {
          estado: 'CUMPLIDO',
        });
        await settleCampaign(tx, businessId, a.campaignId, false);
      }
    });
    return this.agreements.thenTell(
      businessId,
      change,
      (a) => (a.estado === 'CUMPLIDO' ? 'CUMPLIDO' : 'APROBADO'),
      'CREADOR',
    );
  }

  async askChanges(businessId: string, usuarioId: string, id: string, comentario: string) {
    const found = await this.ofBusiness(businessId, id);
    const change = this.change(found, id, ['ENVIADO'], async (tx, _a, d) => {
      await this.move(tx, d, {
        estado: 'CAMBIOS_PEDIDOS',
        comentarioRevision: comentario,
        revisadoAt: new Date(),
      });
      await audit(tx, businessId, usuarioId, ['Deliverable', id], 'ENTREGABLE_CAMBIOS', {
        orden: d.orden,
      });
    });
    return this.agreements.thenTell(businessId, change, 'CAMBIOS', 'CREADOR');
  }

  /**
   * D-COL-07 A: once, and only what expired. It may go past the agreement's last day (most deadlines
   * are that day); the days whose sales count do not move.
   */
  async extend(businessId: string, usuarioId: string, id: string, nuevaFecha: string) {
    const found = await this.ofBusiness(businessId, id);
    const today = argentinaToday();
    const date = toDate(nuevaFecha);
    if (
      Number.isNaN(date.getTime()) ||
      toDay(date) !== nuevaFecha ||
      nuevaFecha < today ||
      nuevaFecha > addDays(today, EXTENSION_DAYS)
    ) {
      throw bad('FECHA_INVALIDA', `El nuevo plazo va de hoy a ${EXTENSION_DAYS} días.`);
    }
    return this.change(found, id, ['VENCIDO'], async (tx, _a, d) => {
      if (d.extensiones > 0) {
        throw conflict('YA_EXTENDIDO', 'Ya le diste más plazo una vez a esta publicación.');
      }
      await this.move(tx, d, { estado: 'PENDIENTE', fechaLimite: date, extensiones: 1 });
      await audit(tx, businessId, usuarioId, ['Deliverable', id], 'ENTREGABLE_EXTENDIDO', {
        orden: d.orden,
        fechaLimite: nuevaFecha,
      });
    });
  }

  private async ofBusiness(businessId: string, id: string) {
    const found = await this.prismaFactory.forCompany(businessId).deliverable.findFirst({
      where: { id },
      select: { businessId: true, agreementId: true },
    });
    if (!found) throw notFound();
    return found;
  }

  /** With the agreement locked: the last two approved at once cannot miss each other. */
  private change(
    at: { businessId: string; agreementId: string },
    id: string,
    from: string[],
    run: (tx: Tx, a: AgreementRow, d: Deliverable) => Promise<void>,
  ) {
    return this.agreements.act(at.businessId, at.agreementId, async (tx, a) => {
      const d = a.Deliverable.find((x) => x.id === id);
      if (!d) throw notFound();
      if (a.estado !== 'EN_CURSO' || !from.includes(d.estado)) throw badMove();
      await run(tx, a, d);
    });
  }

  private async move(tx: Tx, d: Deliverable, data: Prisma.DeliverableUpdateManyMutationInput) {
    const { count } = await tx.deliverable.updateMany({
      where: { id: d.id, estado: d.estado },
      data,
    });
    if (count !== 1) throw badMove();
  }
}
