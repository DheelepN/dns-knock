/**
 * DNS-Knock SDK — Core
 *
 * Provides:
 *   - DNSKnock class (stateful, event-based)
 *   - checkDNSKnock() (stateless, one-shot)
 *
 * Zero runtime dependencies. Ships as ESM + CJS.
 * Target bundle size: < 3KB minified + gzip
 */

import type { DNSKnockConfig, DNSKnockResult, DNSKnockMode, VerifyResponse } from './types';

export type { DNSKnockConfig, DNSKnockResult, DNSKnockMode };

const CACHE_KEY_PREFIX = '__dns_knock_jwt__';
const SDK_VERSION = '2.0.0';

// ─── Block page HTML (inline, no external deps) ───────────────────────────────

function blockPageHTML(): string {
  return `<div style="
    position:fixed;top:0;left:0;right:0;bottom:0;
    background:#0a0a14;color:#8892b0;
    font-family:'IBM Plex Mono',monospace,sans-serif;
    display:flex;align-items:center;justify-content:center;
    z-index:99999;
  ">
    <div style="max-width:420px;padding:2rem;text-align:center;border:1px solid #1e2240;border-radius:8px;background:#0f0f1e;">
      <div style="font-size:2rem;margin-bottom:1rem;">🔒</div>
      <h2 style="color:#00b4d8;font-size:1rem;text-transform:uppercase;letter-spacing:.05em;margin-bottom:.75rem;">Access Restricted</h2>
      <p style="font-size:.8rem;line-height:1.7;color:#8892b0;">
        This application requires your device to be configured with the authorized DNS resolver.
        Contact the operator to obtain your device configuration.
      </p>
    </div>
  </div>`;
}

function watermarkHTML(): string {
  return `<div id="__dns_knock_watermark__" style="
    position:fixed;bottom:1rem;right:1rem;
    background:rgba(0,180,216,.15);border:1px solid rgba(0,180,216,.3);
    color:#00b4d8;font-size:.7rem;padding:.35rem .75rem;border-radius:4px;
    font-family:'IBM Plex Mono',monospace,sans-serif;z-index:9999;
    pointer-events:none;
  ">⚡ DNS-Knock: Restricted Access</div>`;
}

// ─── JWT cache (sessionStorage) ───────────────────────────────────────────────

interface CachedJWT {
  token: string;
  exp: number; // unix ms
}

function cacheGet(verifyUrl: string): string | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY_PREFIX + verifyUrl);
    if (!raw) return null;
    const cached: CachedJWT = JSON.parse(raw);
    if (Date.now() > cached.exp) {
      sessionStorage.removeItem(CACHE_KEY_PREFIX + verifyUrl);
      return null;
    }
    return cached.token;
  } catch {
    return null;
  }
}

function cacheSet(verifyUrl: string, token: string, ttlSeconds: number): void {
  try {
    const cached: CachedJWT = { token, exp: Date.now() + ttlSeconds * 1000 };
    sessionStorage.setItem(CACHE_KEY_PREFIX + verifyUrl, JSON.stringify(cached));
  } catch {
    // sessionStorage unavailable (SSR, private mode) — skip
  }
}

// ─── Core verify call ─────────────────────────────────────────────────────────

async function callVerify(verifyUrl: string): Promise<VerifyResponse> {
  const response = await fetch(verifyUrl, {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-store',
    headers: {
      'Accept': 'application/json',
      'X-DNS-Knock-Version': SDK_VERSION,
    },
  });

  if (!response.ok) {
    throw new Error(`/verify returned ${response.status}`);
  }

  return response.json() as Promise<VerifyResponse>;
}

function applyMode(mode: DNSKnockMode, redirectUrl?: string): void {
  if (typeof document === 'undefined') return;

  switch (mode) {
    case 'block': {
      const el = document.createElement('div');
      el.innerHTML = blockPageHTML();
      document.body.innerHTML = '';
      document.body.appendChild(el.firstChild as Node);
      break;
    }
    case 'redirect':
      if (redirectUrl) window.location.href = redirectUrl;
      break;
    case 'watermark': {
      const wm = document.createElement('div');
      wm.innerHTML = watermarkHTML();
      document.body.appendChild(wm.firstChild as Node);
      break;
    }
    case 'demo':
    case 'degrade':
    case 'custom':
      // Handled entirely via onUnauthorized callback — no default DOM action
      break;
  }
}

// ─── DNSKnock class ───────────────────────────────────────────────────────────

export class DNSKnock {
  private config: Required<DNSKnockConfig>;
  private _authorized = false;
  private _token: string | null = null;

  constructor(config: DNSKnockConfig) {
    this.config = {
      mode: 'block',
      redirectUrl: '',
      cacheFor: 3600,
      failOpen: false,
      debug: false,
      onAuthorized: () => {},
      onUnauthorized: () => {},
      onError: () => {},
      ...config,
    };
  }

  private log(...args: unknown[]): void {
    if (this.config.debug) console.log('[dns-knock]', ...args);
  }

  /**
   * Run the verification check.
   * Resolves when complete — check isAuthorized() for result.
   */
  async check(): Promise<DNSKnockResult> {
    const { verifyUrl, cacheFor, failOpen, mode, redirectUrl } = this.config;

    // ── Cache hit ──────────────────────────────────────────────────────
    const cached = cacheGet(verifyUrl);
    if (cached) {
      this.log('cache hit');
      this._authorized = true;
      this._token = cached;
      this.config.onAuthorized(cached);
      return { authorized: true, token: cached };
    }

    // ── Fetch /verify ──────────────────────────────────────────────────
    let verifyResult: VerifyResponse;
    try {
      verifyResult = await callVerify(verifyUrl);
      this.log('verify response:', verifyResult);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.log('verify error:', error.message);
      this.config.onError(error);

      if (failOpen) {
        this.log('fail-open: treating as authorized');
        this._authorized = true;
        this._token = null;
        return { authorized: true, token: null };
      }

      this._authorized = false;
      this.config.onUnauthorized('network_error');
      applyMode(mode, redirectUrl);
      return { authorized: false, token: null, reason: 'network_error' };
    }

    // ── Authorized ─────────────────────────────────────────────────────
    if (verifyResult.authorized && verifyResult.token) {
      cacheSet(verifyUrl, verifyResult.token, cacheFor);
      this._authorized = true;
      this._token = verifyResult.token;
      this.config.onAuthorized(verifyResult.token);
      return { authorized: true, token: verifyResult.token };
    }

    // ── Unauthorized ───────────────────────────────────────────────────
    const reason = verifyResult.reason ?? 'unauthorized';
    this._authorized = false;
    this._token = null;
    this.config.onUnauthorized(reason);
    applyMode(mode, redirectUrl);
    return { authorized: false, token: null, reason };
  }

  isAuthorized(): boolean {
    return this._authorized;
  }

  getToken(): string | null {
    return this._token;
  }
}

// ─── Stateless one-shot helper ────────────────────────────────────────────────

export async function checkDNSKnock(config: DNSKnockConfig): Promise<DNSKnockResult> {
  const instance = new DNSKnock(config);
  return instance.check();
}
