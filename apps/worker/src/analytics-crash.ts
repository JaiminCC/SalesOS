import { aggregateAnalytics, createPrismaClient, executeAnalyticsSchedule, exportAnalyticsReport } from '@salesos/database';

async function main(): Promise<void> {
  const tenantId = process.env.SALESOS_ANALYTICS_TENANT ?? '';
  const userId = process.env.SALESOS_ANALYTICS_USER ?? '';
  const workerUrl = process.env.DATABASE_URL_WORKER ?? '';
  const pause = process.env.SALESOS_ANALYTICS_PAUSE ?? '';
  if (!tenantId || !userId || !workerUrl) process.exit(2);
  const prisma = createPrismaClient(workerUrl);
  const actor = { tenantId, userId };
  const range = { from: '2026-01-01', to: '2026-02-01', timeZone: 'UTC' };
  if (pause === 'report') await executeAnalyticsSchedule(prisma, actor, process.env.SALESOS_ANALYTICS_SCHEDULE ?? '', { leaseMs: 60_000 });
  else if (pause === 'export') await exportAnalyticsReport(prisma, actor, process.env.SALESOS_ANALYTICS_REPORT ?? '', 'crash-export');
  else await aggregateAnalytics(prisma, actor, range, 60_000);
  await prisma.$disconnect();
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'analytics crash failed');
  process.exit(2);
});
