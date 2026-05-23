/**
 * GET /api/analytics — aggregated chart data for the last 7 days
 */
import { withAuth } from '@/lib/auth';
import { r2GetObject, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import { parseJSONL } from '@/lib/utils';
import type { LogEntry } from '@/lib/types';

function dateRange(days: number): string[] {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (days - 1 - i));
    return d.toISOString().split('T')[0];
  });
}

export const GET = withAuth(async () => {
  if (!isCfConfigured()) return cfConfigError();

  const dates = dateRange(7);

  try {
    const logResults = await Promise.allSettled(
      dates.map((date) => r2GetObject(`logs/${date}.jsonl`)),
    );

    const allEntries: Array<LogEntry & { date: string }> = [];
    for (let i = 0; i < dates.length; i++) {
      const result = logResults[i];
      if (result.status === 'fulfilled' && result.value) {
        const entries = parseJSONL<LogEntry>(result.value);
        allEntries.push(...entries.map((e) => ({ ...e, date: dates[i] })));
      }
    }

    // 1. Queries over time (by date)
    const queriesOverTime = dates.map((date) => {
      const dayEntries = allEntries.filter((e) => e.date === date);
      return { date, total: dayEntries.length, blocked: dayEntries.filter((e) => e.action === 'BLOCKED').length };
    });

    // 2. Blocked vs Allowed (by date)
    const blockedVsAllowed = queriesOverTime;

    // 3. Top blocked domains (last 7 days)
    const domainCount: Record<string, number> = {};
    for (const e of allEntries.filter((e) => e.action === 'BLOCKED')) {
      domainCount[e.domain] = (domainCount[e.domain] ?? 0) + 1;
    }
    const topBlockedDomains = Object.entries(domainCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([domain, count]) => ({ domain, count }));

    // 4. Top active devices (by key_id)
    const deviceCount: Record<string, number> = {};
    for (const e of allEntries) {
      deviceCount[e.key_id] = (deviceCount[e.key_id] ?? 0) + 1;
    }
    const topDevices = Object.entries(deviceCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([key_id, count]) => ({ key_id, count }));

    // 5. Block rate gauge (today)
    const today = dates[dates.length - 1];
    const todayEntries = allEntries.filter((e) => e.date === today);
    const blockRateGauge =
      todayEntries.length > 0
        ? Math.round((todayEntries.filter((e) => e.action === 'BLOCKED').length / todayEntries.length) * 100)
        : 0;

    // 6. Query type distribution (last 7 days)
    const qtypeCount: Record<string, number> = {};
    for (const e of allEntries) {
      qtypeCount[e.qtype] = (qtypeCount[e.qtype] ?? 0) + 1;
    }
    const queryTypes = Object.entries(qtypeCount)
      .sort((a, b) => b[1] - a[1])
      .map(([qtype, count]) => ({ qtype, count }));

    return Response.json({
      queriesOverTime,
      blockedVsAllowed,
      topBlockedDomains,
      topDevices,
      blockRateGauge,
      queryTypes,
    });
  } catch (err) {
    console.error('GET /api/analytics error:', err);
    return Response.json({ error: 'analytics_failed', message: String(err) }, { status: 500 });
  }
});
