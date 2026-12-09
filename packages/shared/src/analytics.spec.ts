import { describe, expect, it } from 'vitest';
import { analyticsCsv, breakdownGroupStatus, bucketStart, forecastMinor, nextScheduleInstant, rangeBounds, reportPage, validateReportDefinition, zonedLocal, zonedMidnight } from './analytics';

const report = { metrics: ['crm.active_leads'], from: '2026-03-01', to: '2026-03-08', timeZone: 'Asia/Kolkata', grain: 'day' as const, groupBy: null };

describe('analytics definitions', () => {
  it('rejects an unknown metric and an inverted range', () => {
    expect(validateReportDefinition({ ...report, metrics: ['revenue.invented'] })).toBe('UNKNOWN_METRIC');
    expect(validateReportDefinition({ ...report, from: '2026-04-01', to: '2026-03-01' })).toBe('RANGE');
    expect(validateReportDefinition(report)).toBeNull();
  });

  it('keeps date boundaries in the selected time zone', () => {
    const kolkata = zonedMidnight('2026-03-08', 'Asia/Kolkata');
    const newYork = zonedMidnight('2026-03-08', 'America/New_York');
    const london = zonedMidnight('2026-03-29', 'Europe/London');
    expect(kolkata?.toISOString()).toBe('2026-03-07T18:30:00.000Z');
    expect(newYork?.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(london?.toISOString()).toBe('2026-03-29T00:00:00.000Z');
    expect(bucketStart(new Date('2024-03-10T07:30:00.000Z'), 'day', 'America/New_York')).toBe('2024-03-10');
    expect(bucketStart(new Date('2024-02-29T12:00:00.000Z'), 'quarter', 'UTC')).toBe('2024-01-01');
    expect(rangeBounds('2026-03-01', '2026-03-02', 'Asia/Kolkata')?.start.toISOString()).toBe('2026-02-28T18:30:00.000Z');
  });

  it('uses integer arithmetic and blocks spreadsheet formulas', () => {
    expect(forecastMinor(10000, 2500)).toBe(2500);
    expect(forecastMinor(1, 1)).toBe(0);
    const csv = analyticsCsv([{ metric: 'crm.active_leads', status: 'ACTUAL', value: '=1+1', classification: 'ACTUAL', included: '1', excluded: '0', note: 'counted' }]);
    expect(csv).toContain(`"'=1+1"`);
    expect(csv.startsWith('metric,status,value')).toBe(true);
    expect(reportPage(0, 25)).toBeNull();
    expect(reportPage(2, 25)?.skip).toBe(25);
  });

  it('keeps a small cohort suppressed and labels a capped sample PARTIAL', () => {
    expect(breakdownGroupStatus(4, true)).toBe('SMALL_COHORT');
    expect(breakdownGroupStatus(5, true)).toBe('PARTIAL');
    expect(breakdownGroupStatus(5, false)).toBe('ACTUAL');
  });

  it('schedules the next local instant across months and daylight saving', () => {
    const weekly = nextScheduleInstant({ cadence: 'WEEKLY', timeZone: 'Asia/Kolkata', localHour: 9, weekday: 1, monthDay: null, after: new Date('2026-03-01T00:00:00.000Z') });
    expect(weekly?.toISOString()).toBe('2026-03-02T03:30:00.000Z');
    const february = nextScheduleInstant({ cadence: 'MONTHLY', timeZone: 'UTC', localHour: 8, weekday: null, monthDay: 31, after: new Date('2026-01-31T08:00:00.000Z') });
    expect(february?.toISOString()).toBe('2026-02-28T08:00:00.000Z');
    const leap = nextScheduleInstant({ cadence: 'MONTHLY', timeZone: 'UTC', localHour: 8, weekday: null, monthDay: 31, after: new Date('2024-01-31T08:00:00.000Z') });
    expect(leap?.toISOString()).toBe('2024-02-29T08:00:00.000Z');
    expect(zonedLocal('2024-03-10', 2, 'America/New_York')).toBeNull();
    const afterGap = nextScheduleInstant({ cadence: 'DAILY', timeZone: 'America/New_York', localHour: 2, weekday: null, monthDay: null, after: new Date('2024-03-10T06:30:00.000Z') });
    expect(afterGap?.toISOString()).toBe('2024-03-11T06:00:00.000Z');
  });
});
