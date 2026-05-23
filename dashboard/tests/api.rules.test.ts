/**
 * Dashboard — Blocklist API Tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ─── Mock CF API ───────────────────────────────────────────────────────────────
vi.mock('@/lib/cf-api', () => ({
  isCfConfigured: () => true,
  cfConfigError: () => new Response(JSON.stringify({ error: 'cf_not_configured' }), { status: 503 }),
  kvList: vi.fn(),
  kvGet:  vi.fn(),
  kvPut:  vi.fn(),
  kvDelete: vi.fn(),
  kvBulkDelete: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({
  withAuth: (handler: Function) => handler, // bypass auth
}));

import * as cfApi from '@/lib/cf-api';

function makeNextRequest(url: string, options: RequestInit = {}) {
  return new Request(url, {
    method: options.method ?? 'GET',
    body: options.body,
    headers: new Headers(options.headers as Record<string, string>),
  });
}

describe('GET /api/rules', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns empty blocklist', async () => {
    vi.mocked(cfApi.kvList).mockResolvedValue({ keys: [], cursor: null, list_complete: true });

    const { GET } = await import('@/app/api/rules/route');
    const req = makeNextRequest('http://localhost/api/rules');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rules).toEqual([]);
    expect(body.total).toBe(0);
  });

  it('lists rules with search filter', async () => {
    vi.mocked(cfApi.kvList).mockResolvedValue({
      keys: [
        { name: 'blocklist:evil.com' },
        { name: 'blocklist:malware.org' },
        { name: 'blocklist:google.com' },
      ],
      cursor: null,
      list_complete: true,
    });

    const { GET } = await import('@/app/api/rules/route');
    const req = makeNextRequest('http://localhost/api/rules?search=evil');
    const res = await GET(req as any);

    const body = await res.json();
    expect(body.rules).toHaveLength(1);
    expect(body.rules[0].domain).toBe('evil.com');
    expect(body.total).toBe(1);
  });
});

describe('POST /api/rules', () => {
  beforeEach(() => vi.clearAllMocks());

  it('adds a domain to the blocklist', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(null);
    vi.mocked(cfApi.kvPut).mockResolvedValue(undefined);

    const { POST } = await import('@/app/api/rules/route');
    const req = makeNextRequest('http://localhost/api/rules', {
      method: 'POST',
      body: JSON.stringify({ domain: 'evil-tracker.com' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.domain).toBe('evil-tracker.com');
    expect(body.added).toBe(true);
    expect(cfApi.kvPut).toHaveBeenCalledWith('blocklist:evil-tracker.com', '1');
  });

  it('rejects an invalid domain', async () => {
    const { POST } = await import('@/app/api/rules/route');
    const req = makeNextRequest('http://localhost/api/rules', {
      method: 'POST',
      body: JSON.stringify({ domain: 'invalid_domain_here' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);
    expect(res.status).toBe(422);
  });

  it('rejects when domain is already blocked', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue('1');

    const { POST } = await import('@/app/api/rules/route');
    const req = makeNextRequest('http://localhost/api/rules', {
      method: 'POST',
      body: JSON.stringify({ domain: 'already-blocked.com' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);
    expect(res.status).toBe(409);
  });
});

describe('DELETE /api/rules', () => {
  beforeEach(() => vi.clearAllMocks());

  it('bulk deletes multiple rules', async () => {
    vi.mocked(cfApi.kvBulkDelete).mockResolvedValue(undefined);

    const { DELETE } = await import('@/app/api/rules/route');
    const req = makeNextRequest('http://localhost/api/rules', {
      method: 'DELETE',
      body: JSON.stringify({ domains: ['evil1.com', 'evil2.com'] }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await DELETE(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.deleted).toBe(2);
    expect(cfApi.kvBulkDelete).toHaveBeenCalledWith(['blocklist:evil1.com', 'blocklist:evil2.com']);
  });
});

describe('POST /api/rules/import', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('imports valid domains from text', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(null);
    vi.mocked(cfApi.kvPut).mockResolvedValue(undefined);

    const { POST } = await import('@/app/api/rules/import/route');
    const req = makeNextRequest('http://localhost/api/rules/import', {
      method: 'POST',
      body: JSON.stringify({ text: 'evil3.com\n# a comment\nevil4.com' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added).toBe(2);
    expect(body.skipped).toBe(0);
    expect(body.total_parsed).toBe(2);
  });

  it('imports valid domains from URL', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(null);
    vi.mocked(cfApi.kvPut).mockResolvedValue(undefined);

    // Mock global fetch for downloading blocklist URL
    vi.mocked(globalThis.fetch).mockResolvedValue({
      ok: true,
      text: async () => 'downloaded1.com\ndownloaded2.com',
    } as any);

    const { POST } = await import('@/app/api/rules/import/route');
    const req = makeNextRequest('http://localhost/api/rules/import', {
      method: 'POST',
      body: JSON.stringify({ url: 'https://example.com/blocklist.txt' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.added).toBe(2);
    expect(body.total_parsed).toBe(2);
  });
});
