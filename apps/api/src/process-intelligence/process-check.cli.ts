/**
 * Read-only process check over every Business (audit addendum 2, A2.5 #1).
 *
 *   node --loader ./apps/api/esm-loader.mjs apps/api/dist/src/process-intelligence/process-check.cli.js [--log events.csv] [--cash-log caja.csv] [--sales-log ventas.csv] [--payments-log pagos.csv] [--purchases-log compras.csv]
 *
 * Prints one JSON report per Business: orders, events and invariant violations (INV-1..INV-7).
 * With --log, also writes the Order to Cash event log as CSV; with --cash-log, the cash process
 * log (SSD-CASH-001 §28.2), one case per shift; with --sales-log, the sale process log
 * (SSD-SAL-001, D-SAL-11), one case per sale; with --payments-log, the Payments log
 * (SSD-PAY-001, D-PAY-12), one case per payment, checkout or refund; with --purchases-log,
 * the purchase process log (SSD-PROC-001, D-PROC-16), one case per purchase order. It never writes to the database:
 * every query is a read through the RLS-scoped client. Exit code 1 when any invariant fails.
 */
import { writeFileSync } from 'node:fs';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrderIntegrityService } from './order-integrity.service';
import { CashProcessService } from './cash-process.service';
import { SalesProcessService } from './sales-process.service';
import { PaymentsProcessService } from './payments-process.service';
import { PurchasesProcessService } from './purchases-process.service';
import {
  businessReport,
  cashEventLogCsv,
  cashReport,
  eventLogCsv,
  salesEventLogCsv,
  salesReport,
  paymentsEventLogCsv,
  paymentsReport,
  purchasesEventLogCsv,
  purchasesReport,
} from './process-report';

async function main() {
  const logIndex = process.argv.indexOf('--log');
  const logPath = logIndex > -1 ? process.argv[logIndex + 1] : undefined;
  const cashIndex = process.argv.indexOf('--cash-log');
  const cashPath = cashIndex > -1 ? process.argv[cashIndex + 1] : undefined;
  const salesIndex = process.argv.indexOf('--sales-log');
  const salesPath = salesIndex > -1 ? process.argv[salesIndex + 1] : undefined;
  const paymentsIndex = process.argv.indexOf('--payments-log');
  const paymentsPath = paymentsIndex > -1 ? process.argv[paymentsIndex + 1] : undefined;
  const purchasesIndex = process.argv.indexOf('--purchases-log');
  const purchasesPath = purchasesIndex > -1 ? process.argv[purchasesIndex + 1] : undefined;
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const scoped = new CompanyScopedPrismaService(prisma);
    const integrity = new OrderIntegrityService(scoped);
    const cash = new CashProcessService(scoped);
    const salesProcess = new SalesProcessService(scoped);
    const paymentsProcess = new PaymentsProcessService(scoped);
    const purchasesProcess = new PurchasesProcessService(scoped);
    const businesses = await prisma.empresa.findMany({
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const logs = [];
    const cashLogs = [];
    const salesLogs = [];
    const paymentsLogs = [];
    const purchasesLogs = [];
    let failed = false;
    for (const { id } of businesses) {
      const { report, log } = await businessReport(integrity, id);
      const caja = await cashReport(cash, id);
      const ventas = await salesReport(salesProcess, id);
      const pagos = await paymentsReport(paymentsProcess, id);
      const compras = await purchasesReport(purchasesProcess, id);
      failed ||= report.detalle.length > 0;
      console.log(
        JSON.stringify({
          ...report,
          ...caja.report,
          ...ventas.report,
          ...pagos.report,
          ...compras.report,
        }),
      );
      logs.push({ businessId: id, log });
      cashLogs.push({ businessId: id, log: caja.log });
      salesLogs.push({ businessId: id, log: ventas.log });
      paymentsLogs.push({ businessId: id, log: pagos.log });
      purchasesLogs.push({ businessId: id, log: compras.log });
    }
    if (logPath) {
      writeFileSync(logPath, eventLogCsv(logs));
      console.error(`Event log: ${logPath}`);
    }
    if (cashPath) {
      writeFileSync(cashPath, cashEventLogCsv(cashLogs));
      console.error(`Cash event log: ${cashPath}`);
    }
    if (salesPath) {
      writeFileSync(salesPath, salesEventLogCsv(salesLogs));
      console.error(`Sales event log: ${salesPath}`);
    }
    if (paymentsPath) {
      writeFileSync(paymentsPath, paymentsEventLogCsv(paymentsLogs));
      console.error(`Payments event log: ${paymentsPath}`);
    }
    if (purchasesPath) {
      writeFileSync(purchasesPath, purchasesEventLogCsv(purchasesLogs));
      console.error(`Purchases event log: ${purchasesPath}`);
    }
    process.exitCode = failed ? 1 : 0;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 2;
});
