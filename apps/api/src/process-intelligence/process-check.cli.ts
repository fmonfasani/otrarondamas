/**
 * Read-only process check over every Business (audit addendum 2, A2.5 #1).
 *
 *   node --loader ./apps/api/esm-loader.mjs apps/api/dist/src/process-intelligence/process-check.cli.js [--log events.csv] [--cash-log caja.csv] [--sales-log ventas.csv]
 *
 * Prints one JSON report per Business: orders, events and invariant violations (INV-1..INV-7).
 * With --log, also writes the Order to Cash event log as CSV; with --cash-log, the cash process
 * log (SSD-CASH-001 §28.2), one case per shift; with --sales-log, the sale process log
 * (SSD-SAL-001, D-SAL-11), one case per sale. It never writes to the database:
 * every query is a read through the RLS-scoped client. Exit code 1 when any invariant fails.
 */
import { writeFileSync } from 'node:fs';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrderIntegrityService } from './order-integrity.service';
import { CashProcessService } from './cash-process.service';
import { SalesProcessService } from './sales-process.service';
import {
  businessReport,
  cashEventLogCsv,
  cashReport,
  eventLogCsv,
  salesEventLogCsv,
  salesReport,
} from './process-report';

async function main() {
  const logIndex = process.argv.indexOf('--log');
  const logPath = logIndex > -1 ? process.argv[logIndex + 1] : undefined;
  const cashIndex = process.argv.indexOf('--cash-log');
  const cashPath = cashIndex > -1 ? process.argv[cashIndex + 1] : undefined;
  const salesIndex = process.argv.indexOf('--sales-log');
  const salesPath = salesIndex > -1 ? process.argv[salesIndex + 1] : undefined;
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const scoped = new CompanyScopedPrismaService(prisma);
    const integrity = new OrderIntegrityService(scoped);
    const cash = new CashProcessService(scoped);
    const salesProcess = new SalesProcessService(scoped);
    const businesses = await prisma.empresa.findMany({
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const logs = [];
    const cashLogs = [];
    const salesLogs = [];
    let failed = false;
    for (const { id } of businesses) {
      const { report, log } = await businessReport(integrity, id);
      const caja = await cashReport(cash, id);
      const ventas = await salesReport(salesProcess, id);
      failed ||= report.detalle.length > 0;
      console.log(JSON.stringify({ ...report, ...caja.report, ...ventas.report }));
      logs.push({ businessId: id, log });
      cashLogs.push({ businessId: id, log: caja.log });
      salesLogs.push({ businessId: id, log: ventas.log });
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
    process.exitCode = failed ? 1 : 0;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 2;
});
