/**
 * Dashboard — Protected Sites API Tests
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

function makeSiteRecord(overrides = {}) {
  return JSON.stringify({
    domain: 'example.com',
    guard_enabled: true,
    created_at: '2026-05-01T00:00:00Z',
    notes: 'My secure site',
    pattern: 'B',
    ...overrides,
  });
}

describe('GET /api/sites', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns empty array when no sites exist', async () => {
    vi.mocked(cfApi.kvList).mockResolvedValue({ keys: [], cursor: null, list_complete: true });

    const { GET } = await import('@/app/api/sites/route');
    const req = makeNextRequest('http://localhost/api/sites');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual([]);
  });

  it('lists protected sites with their details', async () => {
    vi.mocked(cfApi.kvList).mockResolvedValue({
      keys: [{ name: 'sites:example.com' }],
      cursor: null,
      list_complete: true,
    });
    vi.mocked(cfApi.kvGet).mockResolvedValue(makeSiteRecord({ domain: 'example.com', pattern: 'AB' }));

    const { GET } = await import('@/app/api/sites/route');
    const req = makeNextRequest('http://localhost/api/sites');
    const res = await GET(req as any);

    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0].domain).toBe('example.com');
    expect(body[0].pattern).toBe('AB');
    expect(body[0].guard_enabled).toBe(true);
  });
});

describe('POST /api/sites', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates a new protected site', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(null);
    vi.mocked(cfApi.kvPut).mockResolvedValue(undefined);

    const { POST } = await import('@/app/api/sites/route');
    const req = makeNextRequest('http://localhost/api/sites', {
      method: 'POST',
      body: JSON.stringify({ domain: 'secure-app.net', notes: 'Internal secure app', pattern: 'A' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.domain).toBe('secure-app.net');
    expect(body.pattern).toBe('A');
    expect(body.guard_enabled).toBe(true);
    expect(cfApi.kvPut).toHaveBeenCalled();
  });

  it('rejects an invalid domain', async () => {
    const { POST } = await import('@/app/api/sites/route');
    const req = makeNextRequest('http://localhost/api/sites', {
      method: 'POST',
      body: JSON.stringify({ domain: 'invalid domain!!!' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);
    expect(res.status).toBe(422);
  });

  it('rejects when site already exists', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(makeSiteRecord());

    const { POST } = await import('@/app/api/sites/route');
    const req = makeNextRequest('http://localhost/api/sites', {
      method: 'POST',
      body: JSON.stringify({ domain: 'example.com' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);
    expect(res.status).toBe(409);
  });
});

describe('PATCH /api/sites/[domain]', () => {
  beforeEach(() => vi.clearAllMocks());

  it('updates site configurations successfully', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(makeSiteRecord({ guard_enabled: true }));
    vi.mocked(cfApi.kvPut).mockResolvedValue(undefined);

    const { PATCH } = await import('@/app/api/sites/[domain]/route');
    const req = makeNextRequest('http://localhost/api/sites/example.com', {
      method: 'PATCH',
      body: JSON.stringify({ guard_enabled: false, pattern: 'AB' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(req as any, { params: { domain: 'example.com' } } as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.guard_enabled).toBe(false);
    expect(body.pattern).toBe('AB');
    expect(cfApi.kvPut).toHaveBeenCalled();
  });

  it('returns 404 for nonexistent site', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(null);

    const { PATCH } = await import('@/app/api/sites/[domain]/route');
    const req = makeNextRequest('http://localhost/api/sites/not-found.com', {
      method: 'PATCH',
      body: JSON.stringify({ guard_enabled: false }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(req as any, { params: { domain: 'not-found.com' } } as any);
    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/sites/[domain]', () => {
  beforeEach(() => vi.clearAllMocks());

  it('deletes a protected site successfully', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(makeSiteRecord());
    vi.mocked(cfApi.kvDelete).mockResolvedValue(undefined);

    const { DELETE } = await import('@/app/api/sites/[domain]/route');
    const req = makeNextRequest('http://localhost/api/sites/example.com', { method: 'DELETE' });
    const res = await DELETE(req as any, { params: { domain: 'example.com' } } as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.deleted).toBe(true);
    expect(body.domain).toBe('example.com');
    expect(cfApi.kvDelete).toHaveBeenCalledWith('sites:example.com');
  });

  it('returns 404 when site to delete does not exist', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(null);

    const { DELETE } = await import('@/app/api/sites/[domain]/route');
    const req = makeNextRequest('http://localhost/api/sites/not-found.com', { method: 'DELETE' });
    const res = await DELETE(req as any, { params: { domain: 'not-found.com' } } as any);
    expect(res.status).toBe(404);
  });
});
