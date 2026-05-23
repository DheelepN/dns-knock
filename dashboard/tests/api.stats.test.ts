/**
 * Dashboard — Stats & Analytics API Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Mock CF API ───────────────────────────────────────────────────────────────
vi.mock('@/lib/cf-api', () => ({
  isCfConfigured: () => true,
  cfConfigError: () => new Response(JSON.stringify({ error: 'cf_not_configured' }), { status: 503 }),
  kvList: vi.fn(),
  kvGet:  vi.fn(),
  r2GetObject: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  withAuth: (handler: Function) => handler, // bypass auth
}));

import * as cfApi from '@/lib/cf-api';

function makeNextRequest(url: string) {
  return new Request(url);
}

describe('GET /api/stats', () => {
  beforeEach(() => vi.clearAllMocks());

  it('aggregates and computes correct stats', async () => {
    // 1. Mock kvList for keys, sites, and blocklist rules
    vi.mocked(cfApi.kvList).mockImplementation(async (prefix: string) => {
      if (prefix === 'keys:') {
        return { keys: [{ name: 'keys:key1' }], cursor: null, list_complete: true };
      }
      if (prefix === 'sites:') {
        return { keys: [{ name: 'sites:example.com' }], cursor: null, list_complete: true };
      }
      if (prefix === 'blocklist:') {
        return { keys: [{ name: 'blocklist:evil.com' }], cursor: null, list_complete: true };
      }
      return { keys: [], cursor: null, list_complete: true };
    });

    // 2. Mock kvGet for key details (is active)
    vi.mocked(cfApi.kvGet).mockResolvedValue(JSON.stringify({ active: true }));

    // 3. Mock R2 logs for today
    const mockLogsJSONL = `{"ts":"2026-05-01T12:00:00.000Z","key_id":"key1","domain":"evil.com","qtype":"A","action":"BLOCKED","latency_ms":10,"upstream":""}
{"ts":"2026-05-01T12:05:00.000Z","key_id":"key1","domain":"google.com","qtype":"A","action":"ALLOWED","latency_ms":5,"upstream":"1.1.1.1"}`;
    vi.mocked(cfApi.r2GetObject).mockResolvedValue(mockLogsJSONL);

    const { GET } = await import('@/app/api/stats/route');
    const req = makeNextRequest('http://localhost/api/stats');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total_keys).toBe(1);
    expect(body.active_keys).toBe(1);
    expect(body.total_sites).toBe(1);
    expect(body.total_rules).toBe(1);
    expect(body.queries_today).toBe(2);
    expect(body.blocked_today).toBe(1);
    expect(body.block_rate_today).toBe(50);
    expect(body.top_blocked_domain).toBe('evil.com');
  });
});

describe('GET /api/analytics', () => {
  beforeEach(() => vi.clearAllMocks());

  it('generates 7-day analytical trends and distributions', async () => {
    // Mock R2 logs for various days (all settled fetches)
    const mockLogs = `{"ts":"2026-05-01T12:00:00.000Z","key_id":"key-device","domain":"bad.com","qtype":"A","action":"BLOCKED","latency_ms":10}
{"ts":"2026-05-01T12:05:00.000Z","key_id":"key-device","domain":"google.com","qtype":"AAAA","action":"ALLOWED","latency_ms":5}`;
    vi.mocked(cfApi.r2GetObject).mockResolvedValue(mockLogs);

    const { GET } = await import('@/app/api/analytics/route');
    const req = makeNextRequest('http://localhost/api/analytics');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.queriesOverTime).toHaveLength(7);
    expect(body.topBlockedDomains).toHaveLength(1);
    expect(body.topBlockedDomains[0]).toEqual({ domain: 'bad.com', count: 7 }); // Mock returns 7 copies since same value resolved for 7 days
    expect(body.queryTypes).toContainEqual({ qtype: 'A', count: 7 });
    expect(body.queryTypes).toContainEqual({ qtype: 'AAAA', count: 7 });
  });
});
