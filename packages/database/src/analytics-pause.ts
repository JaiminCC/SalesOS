import { writeSync } from 'node:fs';

export async function analyticsPause(point: string): Promise<void> {
  if (process.env.SALESOS_ANALYTICS_PAUSE !== point) return;
  writeSync(1, `${point}\n`);
  const wait = Number(process.env.SALESOS_ANALYTICS_PAUSE_MS || '60000');
  await new Promise((resolve) => setTimeout(resolve, Number.isFinite(wait) ? wait : 60000));
}
