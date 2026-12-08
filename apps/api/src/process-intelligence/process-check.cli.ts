/**
 * Read-only process check over every Business (audit addendum 2, A2.5 #1).
 *
 *   node --loader ./apps/api/esm-loader.mjs apps/api/dist/src/process-intelligence/process-check.cli.js [--log events.csv]
 *
 * Prints one JSON report per Business: orders, events and invariant violations (INV-1..INV-7).
 * With --log, also writes the Order to Cash event log as CSV. It never writes to the database:
 * every query is a read through the RLS-scoped client. Exit code 1 when any invariant fails.
 */
import { writeFileSync } from 'node:fs';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrderIntegrityService } from './order-integrity.service';
import { businessReport, eventLogCsv } from './process-report';

async function main() {
  const logIndex = process.argv.indexOf('--log');
  const logPath = logIndex > -1 ? process.argv[logIndex + 1] : undefined;
  const prisma = new PrismaService();
  await prisma.$connect();
  try {
    const integrity = new OrderIntegrityService(new CompanyScopedPrismaService(prisma));
    const businesses = await prisma.empresa.findMany({
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const logs = [];
    let failed = false;
    for (const { id } of businesses) {
      const { report, log } = await businessReport(integrity, id);
      failed ||= report.detalle.length > 0;
      console.log(JSON.stringify(report));
      logs.push({ empresaId: id, log });
    }
    if (logPath) {
      writeFileSync(logPath, eventLogCsv(logs));
      console.error(`Event log: ${logPath}`);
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
