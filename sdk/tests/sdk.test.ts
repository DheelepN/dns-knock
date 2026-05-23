/**
 * DNS-Knock SDK — Unit Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DNSKnock, checkDNSKnock } from '../src/index';

// ─── Mock fetch ───────────────────────────────────────────────────────────────

function mockFetch(response: object, ok = true) {
  return vi.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    json: async () => response,
  });
}

function mockFetchNetworkError() {
  return vi.fn().mockRejectedValue(new Error('Network error'));
}

// ─── Mock sessionStorage ──────────────────────────────────────────────────────

const sessionStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();

Object.defineProperty(globalThis, 'sessionStorage', { value: sessionStorageMock, writable: true });
Object.defineProperty(globalThis, 'document', {
  value: { body: { innerHTML: '', appendChild: vi.fn() }, createElement: vi.fn(() => ({ innerHTML: '', firstChild: {} })) },
  writable: true,
});

beforeEach(() => sessionStorageMock.clear());

const VERIFY_URL = 'https://dns.example.com/verify';

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('DNSKnock', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns authorized when /verify returns valid response', async () => {
    globalThis.fetch = mockFetch({ authorized: true, token: 'test.jwt.token', expires_in: 3600 });

    const sdk = new DNSKnock({ verifyUrl: VERIFY_URL });
    const result = await sdk.check();

    expect(result.authorized).toBe(true);
    expect(result.token).toBe('test.jwt.token');
    expect(sdk.isAuthorized()).toBe(true);
    expect(sdk.getToken()).toBe('test.jwt.token');
  });

  it('returns unauthorized when /verify returns authorized:false', async () => {
    globalThis.fetch = mockFetch({ authorized: false, reason: 'no_session' });

    const onUnauthorized = vi.fn();
    const sdk = new DNSKnock({ verifyUrl: VERIFY_URL, mode: 'custom', onUnauthorized });
    const result = await sdk.check();

    expect(result.authorized).toBe(false);
    expect(result.reason).toBe('no_session');
    expect(onUnauthorized).toHaveBeenCalledWith('no_session');
    expect(sdk.isAuthorized()).toBe(false);
  });

  it('calls onAuthorized callback when authorized', async () => {
    globalThis.fetch = mockFetch({ authorized: true, token: 'my-token', expires_in: 3600 });

    const onAuthorized = vi.fn();
    const sdk = new DNSKnock({ verifyUrl: VERIFY_URL, onAuthorized });
    await sdk.check();

    expect(onAuthorized).toHaveBeenCalledWith('my-token');
  });

  it('uses cache on second call (no fetch)', async () => {
    const fetchMock = mockFetch({ authorized: true, token: 'cached-token', expires_in: 3600 });
    globalThis.fetch = fetchMock;

    const sdk = new DNSKnock({ verifyUrl: VERIFY_URL, cacheFor: 3600 });
    await sdk.check();
    await sdk.check(); // second call

    // fetch should only have been called once
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails closed on network error by default', async () => {
    globalThis.fetch = mockFetchNetworkError();

    const onError = vi.fn();
    const onUnauthorized = vi.fn();
    const sdk = new DNSKnock({ verifyUrl: VERIFY_URL, mode: 'custom', onError, onUnauthorized });
    const result = await sdk.check();

    expect(result.authorized).toBe(false);
    expect(result.reason).toBe('network_error');
    expect(onError).toHaveBeenCalled();
    expect(onUnauthorized).toHaveBeenCalledWith('network_error');
  });

  it('fails open on network error when failOpen:true', async () => {
    globalThis.fetch = mockFetchNetworkError();

    const sdk = new DNSKnock({ verifyUrl: VERIFY_URL, failOpen: true });
    const result = await sdk.check();

    expect(result.authorized).toBe(true);
  });

  it('handles /verify returning non-ok status', async () => {
    globalThis.fetch = mockFetch({}, false);

    const sdk = new DNSKnock({ verifyUrl: VERIFY_URL, mode: 'custom' });
    const result = await sdk.check();

    expect(result.authorized).toBe(false);
  });
});

describe('checkDNSKnock (stateless helper)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('works as a one-shot check', async () => {
    globalThis.fetch = mockFetch({ authorized: true, token: 'tok', expires_in: 3600 });
    const result = await checkDNSKnock({ verifyUrl: VERIFY_URL });
    expect(result.authorized).toBe(true);
  });
});
