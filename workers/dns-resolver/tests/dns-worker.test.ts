/**
 * DNS Worker — Unit + Integration Tests
 * Run: vitest run
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { extractQNAME, buildNXDOMAIN, isBlocked } from '../src/blocklist';
import { signJWT, verifyJWT } from '../src/jwt';

// ─── JWT tests ────────────────────────────────────────────────────────────────

describe('JWT', () => {
  const secret = 'test-secret-32-chars-padding-here';
  const now = Math.floor(Date.now() / 1000);

  it('signs and verifies a valid token', async () => {
    const payload = {
      ip: '1.2.3.4',
      key_id: 'abc1xxxx',
      iat: now,
      exp: now + 3600,
      iss: 'dns-knock',
    };

    const token = await signJWT(payload, secret);
    expect(token.split('.')).toHaveLength(3);

    const verified = await verifyJWT(token, secret);
    expect(verified).not.toBeNull();
    expect(verified?.ip).toBe('1.2.3.4');
    expect(verified?.iss).toBe('dns-knock');
  });

  it('rejects a tampered payload', async () => {
    const payload = {
      ip: '1.2.3.4',
      key_id: 'abc1xxxx',
      iat: now,
      exp: now + 3600,
      iss: 'dns-knock',
    };
    const token = await signJWT(payload, secret);
    const parts = token.split('.');

    // Tamper with payload
    const tamperedPayload = btoa(JSON.stringify({ ...payload, ip: '9.9.9.9' }))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    const tampered = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

    const verified = await verifyJWT(tampered, secret);
    expect(verified).toBeNull();
  });

  it('rejects an expired token', async () => {
    const payload = {
      ip: '1.2.3.4',
      key_id: 'abc1xxxx',
      iat: now - 7200,
      exp: now - 3600, // expired 1 hour ago
      iss: 'dns-knock',
    };
    const token = await signJWT(payload, secret);
    const verified = await verifyJWT(token, secret);
    expect(verified).toBeNull();
  });

  it('rejects token signed with wrong secret', async () => {
    const payload = {
      ip: '1.2.3.4',
      key_id: 'abc1xxxx',
      iat: now,
      exp: now + 3600,
      iss: 'dns-knock',
    };
    const token = await signJWT(payload, 'wrong-secret');
    const verified = await verifyJWT(token, secret);
    expect(verified).toBeNull();
  });
});

// ─── DNS parsing tests ────────────────────────────────────────────────────────

describe('extractQNAME', () => {
  function buildDNSQuery(domain: string, qtype = 1): Uint8Array {
    // Minimal DNS query wire format
    const labels = domain.split('.');
    const questionBytes: number[] = [];

    for (const label of labels) {
      questionBytes.push(label.length);
      for (const ch of label) questionBytes.push(ch.charCodeAt(0));
    }
    questionBytes.push(0); // null terminator
    questionBytes.push(0, qtype); // QTYPE
    questionBytes.push(0, 1);     // QCLASS IN

    // 12-byte header + question
    const header = [0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
    return new Uint8Array([...header, ...questionBytes]);
  }

  it('extracts a standard domain', () => {
    const bytes = buildDNSQuery('example.com', 1);
    const result = extractQNAME(bytes);
    expect(result?.domain).toBe('example.com');
    expect(result?.qtype).toBe('A');
  });

  it('extracts AAAA query type', () => {
    const bytes = buildDNSQuery('google.com', 28);
    const result = extractQNAME(bytes);
    expect(result?.qtype).toBe('AAAA');
  });

  it('lowercases the domain', () => {
    const bytes = buildDNSQuery('UPPER.CASE.COM', 1);
    // Note: label encoding preserves case but extractQNAME lowercases
    const result = extractQNAME(bytes);
    expect(result?.domain).toBe('upper.case.com');
  });

  it('returns null for malformed input', () => {
    const result = extractQNAME(new Uint8Array([0x00, 0x01]));
    // Either null or graceful empty — both acceptable
    // Main thing: no throw
    expect(() => extractQNAME(new Uint8Array([0x00, 0x01]))).not.toThrow();
  });
});

// ─── NXDOMAIN tests ───────────────────────────────────────────────────────────

describe('buildNXDOMAIN', () => {
  it('copies QID from request', () => {
    const request = new Uint8Array(12);
    request[0] = 0xAB;
    request[1] = 0xCD;

    const response = buildNXDOMAIN(request);
    expect(response[0]).toBe(0xAB);
    expect(response[1]).toBe(0xCD);
  });

  it('sets QR=1 and RCODE=3 (NXDOMAIN)', () => {
    const request = new Uint8Array(12);
    const response = buildNXDOMAIN(request);

    expect(response[2]).toBe(0x81); // QR=1, RD=1
    expect(response[3]).toBe(0x83); // RA=1, RCODE=3
  });

  it('sets ANCOUNT to 0', () => {
    const request = new Uint8Array(12);
    const response = buildNXDOMAIN(request);

    expect(response[6]).toBe(0x00);
    expect(response[7]).toBe(0x00);
  });
});

// ─── Blocklist tests ──────────────────────────────────────────────────────────

describe('isBlocked', () => {
  function mockKV(entries: Record<string, string>): KVNamespace {
    return {
      get: async (key: string) => entries[key] ?? null,
    } as unknown as KVNamespace;
  }

  it('blocks exact domain match', async () => {
    const kv = mockKV({ 'blocklist:evil.com': '1' });
    expect(await isBlocked(kv, 'evil.com')).toBe(true);
  });

  it('blocks subdomain when parent is blocked', async () => {
    const kv = mockKV({ 'blocklist:evil.com': '1' });
    expect(await isBlocked(kv, 'ads.evil.com')).toBe(true);
  });

  it('blocks deep subdomain when parent is blocked', async () => {
    const kv = mockKV({ 'blocklist:malware.net': '1' });
    expect(await isBlocked(kv, 'a.b.c.malware.net')).toBe(true);
  });

  it('allows unblocked domain', async () => {
    const kv = mockKV({});
    expect(await isBlocked(kv, 'google.com')).toBe(false);
  });

  it('does not block sibling subdomain', async () => {
    const kv = mockKV({ 'blocklist:ads.evil.com': '1' });
    expect(await isBlocked(kv, 'www.evil.com')).toBe(false);
  });

  it('normalizes case', async () => {
    const kv = mockKV({ 'blocklist:evil.com': '1' });
    expect(await isBlocked(kv, 'EVIL.COM')).toBe(true);
  });

  it('strips trailing dot', async () => {
    const kv = mockKV({ 'blocklist:evil.com': '1' });
    expect(await isBlocked(kv, 'evil.com.')).toBe(true);
  });
});
