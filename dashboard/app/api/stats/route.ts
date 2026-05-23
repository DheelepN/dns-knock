/**
 * GET /api/stats — aggregated dashboard stats
 */
import { withAuth } from '@/lib/auth';
import { kvList, kvGet, r2GetObject, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import { parseJSONL, todayString } from '@/lib/utils';
import type { LogEntry, DashboardStats } from '@/lib/types';

export const GET = withAuth(async () => {
  if (!isCfConfigured()) return cfConfigError();

  try {
    // Parallel fetch: key count, site count, rule count, today's logs
    const [keysResult, sitesResult, rulesResult, todayLogs] = await Promise.allSettled([
      kvList('keys:'),
      kvList('sites:'),
      kvList('blocklist:'),
      r2GetObject(`logs/${todayString()}.jsonl`),
    ]);

    const keys = keysResult.status === 'fulfilled' ? keysResult.value.keys : [];
    const sites = sitesResult.status === 'fulfilled' ? sitesResult.value.keys : [];
    const rules = rulesResult.status === 'fulfilled' ? rulesResult.value.keys : [];
    const logText = todayLogs.status === 'fulfilled' ? todayLogs.value ?? '' : '';

    const entries = parseJSONL<LogEntry>(logText);
    const queriesTotal = entries.length;
    const blockedEntries = entries.filter((e) => e.action === 'BLOCKED' || e.action === 'NXDOMAIN');
    const blockedToday = blockedEntries.length;
    const blockRate = queriesTotal > 0 ? Math.round((blockedToday / queriesTotal) * 100) : 0;

    // Top blocked domain
    const domainCount: Record<string, number> = {};
    for (const e of blockedEntries) {
      domainCount[e.domain] = (domainCount[e.domain] ?? 0) + 1;
    }
    const topBlockedDomain =
      Object.entries(domainCount).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    // Count active keys
    const keyDetails = await Promise.allSettled(
      keys.slice(0, 100).map(({ name }) => kvGet(name).catch(() => null)),
    );
    const activeKeys = keyDetails.filter((r) => {
      if (r.status !== 'fulfilled' || !r.value) return false;
      try {
        return JSON.parse(r.value).active === true;
      } catch {
        return false;
      }
    }).length;

    const stats: DashboardStats = {
      total_keys: keys.length,
      active_keys: activeKeys,
      total_sites: sites.length,
      total_rules: rules.length,
      queries_today: queriesTotal,
      blocked_today: blockedToday,
      block_rate_today: blockRate,
      top_blocked_domain: topBlockedDomain,
    };

    return Response.json(stats);
  } catch (err) {
    console.error('GET /api/stats error:', err);
    return Response.json({ error: 'stats_failed', message: String(err) }, { status: 500 });
  }
});
