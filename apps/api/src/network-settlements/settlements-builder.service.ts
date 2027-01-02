import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { serializable, type Tx } from '../collaborations/collaboration-tx';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { addLine, audit, closeMonth, type NewLine, type Pair } from './settlement-ledger';
import { SettlementNoticeService } from './settlement-notice.service';
import { closingDay, dayOf, monthOf, shareOf, takenBack } from './settlement-rules';
import { BATCH, SettlementReader } from './settlement.reader';

const EVERY_MS = 60_000;
/** At most this many batches of each kind in a pass: the rest waits for the next. */
const ROUNDS = 10;

/**
 * SSD-STL-001 P-STL-01 and P-STL-02 — writes the lines that are missing and closes the months that
 * ended. Each one is written inside its business, once per origin (BR-STL-006): doing it twice
 * changes nothing, and a pass that was missed is made up for by the next.
 */
@Injectable()
export class SettlementsBuilderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SettlementsBuilderService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly reader: SettlementReader,
    private readonly notices: SettlementNoticeService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** In this order: a sale has its line before its return, and a month all of them before it closes. */
  async tick(now = new Date()) {
    if (this.running) return;
    this.running = true;
    const today = dayOf(now);
    try {
      await this.each(
        () => this.reader.fees(),
        (fee) =>
          this.write(fee, today, {
            tipo: 'FIJO',
            origenClave: `AGREEMENT:${fee.agreementId}`,
            agreementId: fee.agreementId,
            fecha: dayOf(fee.cuando),
            // «A convenir»: the business fills it in (CU-STL-01).
            monto: fee.tipo === 'A_CONVENIR' ? null : fee.monto,
          }),
      );
      await this.each(
        () => this.reader.sales(),
        (sale) =>
          this.write(sale, today, {
            tipo: 'PORCENTAJE',
            origenClave: `ATTR:${sale.recordId}`,
            agreementId: sale.agreementId,
            fecha: dayOf(sale.cuando),
            monto: shareOf(sale.monto, sale.porcentaje),
          }),
      );
      await this.each(
        () => this.reader.returns(),
        (r) =>
          this.write(
            r,
            today,
            {
              tipo: 'REVERSION',
              origenClave: `REV:${r.eventId}`,
              agreementId: r.agreementId,
              fecha: dayOf(r.cuando),
              monto: takenBack(r.antes, r.despues, r.porcentaje),
            },
            // §21.2: nothing of the sale is left.
            async (tx) => {
              if (r.despues.gt(0)) return;
              await tx.settlementLine.updateMany({
                where: { origenClave: `ATTR:${r.recordId}` },
                data: { estado: 'COMPENSADA' },
              });
            },
          ),
      );
      await this.each(
        () => this.reader.toClose(monthOf(closingDay(now))),
        (due) => this.close(due, today),
      );
      await this.notices.tellDue(now);
    } catch (error) {
      this.warn(error);
    } finally {
      this.running = false;
    }
  }

  /** One that fails does not stop the rest; a batch where nothing went through does stop its kind. */
  private async each<T extends { businessId: string }>(
    find: () => Promise<T[]>,
    run: (due: T) => Promise<unknown>,
  ) {
    for (let round = 0; round < ROUNDS; round += 1) {
      const list = await find();
      let done = 0;
      for (const due of list) {
        try {
          await run(due);
          done += 1;
        } catch (error) {
          this.warn(error, due.businessId);
        }
      }
      if (list.length < BATCH || !done) return;
    }
  }

  private write(
    { businessId, creadorUserId }: Pair,
    today: string,
    line: NewLine,
    also?: (tx: Tx) => Promise<void>,
  ) {
    return serializable(this.prismaFactory.forCompany(businessId), async (tx) => {
      if (await addLine(tx, { businessId, creadorUserId }, line, today)) await also?.(tx);
    });
  }

  private close({ businessId, id }: { businessId: string; id: string }, today: string) {
    return serializable(this.prismaFactory.forCompany(businessId), async (tx) => {
      const account = await tx.settlement.findFirst({ where: { id, estado: 'ABIERTA' } });
      if (!account) return;
      const estado = await closeMonth(tx, account, today);
      await audit(tx, businessId, null, id, 'LIQUIDACION_CERRADA', {
        estado,
        total: account.total.toFixed(2),
      });
    });
  }

  private warn(error: unknown, businessId?: string) {
    this.logger.warn(
      JSON.stringify({
        event: 'settlements.builder.failed',
        businessId,
        error: error instanceof Error ? error.message.slice(0, 200) : 'desconocido',
      }),
    );
  }
}
