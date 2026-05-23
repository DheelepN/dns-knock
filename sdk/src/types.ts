/**
 * DNS-Knock SDK — Type Declarations
 */

export type DNSKnockMode = 'block' | 'degrade' | 'demo' | 'redirect' | 'watermark' | 'custom';

export interface DNSKnockConfig {
  /** URL of the /verify endpoint on your DNS Worker */
  verifyUrl: string;

  /** Behavior when visitor is not authorized (default: 'block') */
  mode?: DNSKnockMode;

  /** Redirect URL — used when mode='redirect' */
  redirectUrl?: string;

  /** Seconds to cache the JWT in sessionStorage (default: 3600) */
  cacheFor?: number;

  /** Called when visitor is authorized */
  onAuthorized?: (token: string) => void;

  /** Called when visitor is not authorized */
  onUnauthorized?: (reason: string) => void;

  /** Called on network/fetch error */
  onError?: (error: Error) => void;

  /**
   * Fail-open: treat network errors as authorized (default: false = fail-closed)
   * Use only for apps where availability > security
   */
  failOpen?: boolean;

  /** Enable verbose console logging (default: false) */
  debug?: boolean;
}

export interface DNSKnockResult {
  authorized: boolean;
  token: string | null;
  reason?: string;
}

export interface VerifyResponse {
  authorized: boolean;
  token?: string;
  expires_in?: number;
  reason?: string;
}

// React hook types
export interface UseDNSKnockResult {
  authorized: boolean;
  loading: boolean;
  token: string | null;
  reason: string | null;
}

// Server-side verify config
export interface ServerVerifyConfig {
  verifyUrl: string;
  /** Client IP — pass from request headers (x-forwarded-for or CF-Connecting-IP) */
  ip: string;
  /** Request timeout in ms (default: 5000) */
  timeout?: number;
}
