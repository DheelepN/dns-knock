/**
 * DNS-Knock SDK — React Hook
 *
 * import { useDNSKnock } from '@dnsknock/sdk/react'
 */

import { useState, useEffect, useRef } from 'react';
import { DNSKnock } from './index';
import type { DNSKnockConfig, UseDNSKnockResult } from './types';

export function useDNSKnock(config: DNSKnockConfig): UseDNSKnockResult {
  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const checkedRef = useRef(false);

  useEffect(() => {
    // Prevent double-invocation in React 18 StrictMode
    if (checkedRef.current) return;
    checkedRef.current = true;

    const instance = new DNSKnock({
      ...config,
      onAuthorized: (t) => {
        setAuthorized(true);
        setToken(t);
        setLoading(false);
        config.onAuthorized?.(t);
      },
      onUnauthorized: (r) => {
        setAuthorized(false);
        setReason(r);
        setLoading(false);
        config.onUnauthorized?.(r);
      },
      onError: (err) => {
        setAuthorized(config.failOpen ?? false);
        setLoading(false);
        config.onError?.(err);
      },
    });

    instance.check().catch(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { authorized, loading, token, reason };
}
