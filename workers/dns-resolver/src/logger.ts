/**
 * R2 async logger — appends JSONL entries to daily log files
 * Never blocks the DNS response path (called via ctx.waitUntil)
 */

export type LogAction = 'ALLOWED' | 'BLOCKED' | 'KEY_INVALID' | 'KEY_MISSING' | 'KEY_REVOKED' | 'NXDOMAIN' | 'VERIFY';

export interface LogEntry {
  ts: string;
  ip_hash: string;   // SHA-256 of IP — never log raw IPs
  key_id: string;    // first 8 chars of key
  domain: string;
  qtype: string;
  action: LogAction;
  latency_ms: number;
  upstream: string;
}

async function sha256hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function todayKey(): string {
  return `logs/${new Date().toISOString().slice(0, 10)}.jsonl`;
}

export async function appendLog(
  r2: R2Bucket,
  entry: Omit<LogEntry, 'ip_hash'> & { raw_ip: string },
): Promise<void> {
  try {
    const ip_hash = await sha256hex(entry.raw_ip);
    const { raw_ip: _raw, ...rest } = entry;
    const logEntry: LogEntry = { ...rest, ip_hash };
    const line = JSON.stringify(logEntry) + '\n';

    const key = todayKey();

    // R2 append pattern: read-modify-write (R2 has no native append)
    // For high-throughput use, switch to a queue-backed approach
    const existing = await r2.get(key);
    const prev = existing ? await existing.text() : '';

    await r2.put(key, prev + line, {
      httpMetadata: { contentType: 'application/x-ndjson' },
    });
  } catch (err) {
    // Silent failure — never let logging break DNS
    console.error('R2 log error:', err);
  }
}

export { sha256hex };
