/**
 * Dashboard — API Key Routes Tests
 *
 * Tests for GET /api/keys and POST /api/keys logic.
 * Mocks the Cloudflare API client to avoid real HTTP calls.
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
  withAuth: (handler: Function) => handler, // bypass auth in tests
  requireAuth: () => null,
}));

import * as cfApi from '@/lib/cf-api';

// ─── Helpers ───────────────────────────────────────────────────────────────────
function makeKeyRecord(overrides = {}) {
  return JSON.stringify({
    label: 'Test Device',
    notes: '',
    created_at: '2026-05-01T00:00:00Z',
    active: true,
    last_used: null,
    query_count: 0,
    ...overrides,
  });
}

function makeNextRequest(url: string, options: RequestInit = {}) {
  return new Request(url, { method: options.method ?? 'GET', body: options.body, headers: new Headers(options.headers as Record<string, string>) });
}

// ─── Tests ────────────────────────────────────────────────────────────────────
describe('GET /api/keys', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns empty array when no keys exist', async () => {
    vi.mocked(cfApi.kvList).mockResolvedValue({ keys: [], cursor: null, list_complete: true });

    // Import after mocking
    const { GET } = await import('@/app/api/keys/route');
    const req = makeNextRequest('http://localhost/api/keys');
    const res = await GET(req as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual([]);
  });

  it('returns masked keys with all fields', async () => {
    const key = 'A'.repeat(32);
    vi.mocked(cfApi.kvList).mockResolvedValue({ keys: [{ name: `keys:${key}` }], cursor: null, list_complete: true });
    vi.mocked(cfApi.kvGet).mockResolvedValue(makeKeyRecord({ label: 'My Laptop', query_count: 5 }));

    const { GET } = await import('@/app/api/keys/route');
    const req = makeNextRequest('http://localhost/api/keys');
    const res = await GET(req as any);

    const body = await res.json();
    expect(body).toHaveLength(1);
    expect(body[0].label).toBe('My Laptop');
    expect(body[0].active).toBe(true);
    expect(body[0].query_count).toBe(5);
    expect(body[0].masked).toMatch(/^AAAA\*+AAAA$/);
    // Full key must NOT appear in masked field
    expect(body[0].masked).not.toBe(key);
  });

  it('skips corrupt KV records gracefully', async () => {
    vi.mocked(cfApi.kvList).mockResolvedValue({ keys: [{ name: 'keys:corrupt' }], cursor: null, list_complete: true });
    vi.mocked(cfApi.kvGet).mockResolvedValue('not-json{{{');

    const { GET } = await import('@/app/api/keys/route');
    const req = makeNextRequest('http://localhost/api/keys');
    const res = await GET(req as any);

    const body = await res.json();
    expect(body).toEqual([]); // corrupt record filtered out
  });
});

describe('POST /api/keys', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates a key and returns 201 with masked id', async () => {
    vi.mocked(cfApi.kvPut).mockResolvedValue(undefined);

    const { POST } = await import('@/app/api/keys/route');
    const req = makeNextRequest('http://localhost/api/keys', {
      method: 'POST',
      body: JSON.stringify({ label: 'Test Laptop' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.label).toBe('Test Laptop');
    expect(body.active).toBe(true);
    expect(body.id).toHaveLength(32);
    expect(typeof body.masked).toBe('string');
    expect(body.masked).not.toBe(body.id);
    expect(cfApi.kvPut).toHaveBeenCalled();
  });

  it('rejects missing label with 422', async () => {
    const { POST } = await import('@/app/api/keys/route');
    const req = makeNextRequest('http://localhost/api/keys', {
      method: 'POST',
      body: JSON.stringify({}),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);
    expect(res.status).toBe(422);
  });

  it('rejects empty label with 422', async () => {
    const { POST } = await import('@/app/api/keys/route');
    const req = makeNextRequest('http://localhost/api/keys', {
      method: 'POST',
      body: JSON.stringify({ label: '   ' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);
    expect(res.status).toBe(422);
  });

  it('rejects label > 64 chars with 422', async () => {
    const { POST } = await import('@/app/api/keys/route');
    const req = makeNextRequest('http://localhost/api/keys', {
      method: 'POST',
      body: JSON.stringify({ label: 'A'.repeat(65) }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);
    expect(res.status).toBe(422);
  });

  it('rejects invalid JSON with 400', async () => {
    const { POST } = await import('@/app/api/keys/route');
    const req = makeNextRequest('http://localhost/api/keys', {
      method: 'POST',
      body: 'not-json',
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await POST(req as any);
    expect(res.status).toBe(400);
  });
});

describe('PATCH /api/keys/[id]', () => {
  beforeEach(() => vi.clearAllMocks());

  it('revokes an active key', async () => {
    const key = 'B'.repeat(32);
    vi.mocked(cfApi.kvGet).mockResolvedValue(makeKeyRecord({ active: true }));
    vi.mocked(cfApi.kvPut).mockResolvedValue(undefined);

    const { PATCH } = await import('@/app/api/keys/[id]/route');
    const req = makeNextRequest(`http://localhost/api/keys/${key}`, {
      method: 'PATCH',
      body: JSON.stringify({ active: false }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(req as any, { params: { id: key } } as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.active).toBe(false);
    expect(cfApi.kvPut).toHaveBeenCalled();
  });

  it('returns 404 for nonexistent key', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(null);
    const { PATCH } = await import('@/app/api/keys/[id]/route');
    const key = 'C'.repeat(32);
    const req = makeNextRequest(`http://localhost/api/keys/${key}`, {
      method: 'PATCH',
      body: JSON.stringify({ label: 'New' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(req as any, { params: { id: key } } as any);
    expect(res.status).toBe(404);
  });

  it('returns 400 for invalid key ID format', async () => {
    const { PATCH } = await import('@/app/api/keys/[id]/route');
    const req = makeNextRequest('http://localhost/api/keys/bad-id', {
      method: 'PATCH',
      body: JSON.stringify({ label: 'x' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await PATCH(req as any, { params: { id: 'bad-id' } } as any);
    expect(res.status).toBe(400);
  });
});

describe('DELETE /api/keys/[id]', () => {
  beforeEach(() => vi.clearAllMocks());

  it('deletes a revoked key', async () => {
    const key = 'D'.repeat(32);
    vi.mocked(cfApi.kvGet).mockResolvedValue(makeKeyRecord({ active: false }));
    vi.mocked(cfApi.kvDelete).mockResolvedValue(undefined);

    const { DELETE } = await import('@/app/api/keys/[id]/route');
    const req = makeNextRequest(`http://localhost/api/keys/${key}`, { method: 'DELETE' });
    const res = await DELETE(req as any, { params: { id: key } } as any);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.deleted).toBe(true);
  });

  it('rejects deleting an active key with 409', async () => {
    const key = 'E'.repeat(32);
    vi.mocked(cfApi.kvGet).mockResolvedValue(makeKeyRecord({ active: true }));

    const { DELETE } = await import('@/app/api/keys/[id]/route');
    const req = makeNextRequest(`http://localhost/api/keys/${key}`, { method: 'DELETE' });
    const res = await DELETE(req as any, { params: { id: key } } as any);

    expect(res.status).toBe(409);
  });

  it('returns 404 for nonexistent key', async () => {
    vi.mocked(cfApi.kvGet).mockResolvedValue(null);
    const key = 'F'.repeat(32);
    const { DELETE } = await import('@/app/api/keys/[id]/route');
    const req = makeNextRequest(`http://localhost/api/keys/${key}`, { method: 'DELETE' });
    const res = await DELETE(req as any, { params: { id: key } } as any);
    expect(res.status).toBe(404);
  });
});
