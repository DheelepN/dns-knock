/**
 * POST /api/rules/import — import domains from URL or plain text body
 * Body: { url?: string; text?: string }
 * Accepts one domain per line, ignores comments (#) and blank lines
 */
import { NextRequest } from 'next/server';
import { withAuth } from '@/lib/auth';
import { kvGet, kvPut, isCfConfigured, cfConfigError } from '@/lib/cf-api';
import { isValidDomain } from '@/lib/utils';

const MAX_IMPORT = 10000;

function parseDomainList(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*$/, '').trim().toLowerCase())
    .filter((line) => line && isValidDomain(line))
    .filter((_, i) => i < MAX_IMPORT);
}

export const POST = withAuth(async (request: NextRequest) => {
  if (!isCfConfigured()) return cfConfigError();

  let body: { url?: string; text?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'invalid_json' }, { status: 400 });
  }

  let rawText = body.text ?? '';

  if (body.url) {
    try {
      const res = await fetch(body.url, { headers: { Accept: 'text/plain' }, signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      rawText = await res.text();
    } catch (err) {
      return Response.json({ error: 'url_fetch_failed', message: String(err) }, { status: 422 });
    }
  }

  if (!rawText.trim()) {
    return Response.json({ error: 'validation_error', message: 'No domains to import' }, { status: 422 });
  }

  const domains = parseDomainList(rawText);
  if (!domains.length) {
    return Response.json({ error: 'no_valid_domains', message: 'No valid domains found in input' }, { status: 422 });
  }

  let added = 0;
  let skipped = 0;
  const errors: string[] = [];

  // Process in batches to avoid timeout
  for (const domain of domains) {
    try {
      const existing = await kvGet(`blocklist:${domain}`).catch(() => null);
      if (existing) {
        skipped++;
        continue;
      }
      await kvPut(`blocklist:${domain}`, '1');
      added++;
    } catch (err) {
      errors.push(`${domain}: ${String(err)}`);
    }
  }

  return Response.json({ added, skipped, errors: errors.slice(0, 20), total_parsed: domains.length });
});
