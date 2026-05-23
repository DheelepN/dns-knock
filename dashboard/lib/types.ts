/**
 * DNS-Knock Dashboard — Shared Types
 */

export interface DeviceKey {
  id: string;          // the 32-char key (masked in responses)
  label: string;
  notes?: string;
  created_at: string;
  active: boolean;
  last_used: string | null;
  query_count: number;
}

export interface DeviceKeyRecord {
  label: string;
  notes: string;
  created_at: string;
  active: boolean;
  last_used: string | null;
  query_count: number;
}

export interface ProtectedSite {
  domain: string;
  guard_enabled: boolean;
  created_at: string;
  notes?: string;
  pattern: 'A' | 'B' | 'AB';
}

export interface BlocklistRule {
  domain: string;
  added_at?: string;
}

export interface LogEntry {
  ts: string;
  ip_hash: string;
  key_id: string;
  domain: string;
  qtype: string;
  action: 'ALLOWED' | 'BLOCKED' | 'KEY_INVALID' | 'NXDOMAIN';
  latency_ms: number;
  upstream: string;
}

export interface DashboardStats {
  total_keys: number;
  active_keys: number;
  total_sites: number;
  total_rules: number;
  queries_today: number;
  blocked_today: number;
  block_rate_today: number;
  top_blocked_domain: string | null;
}

export interface Config {
  session_ttl: string;
  cookie_ttl: string;
  jwt_ttl: string;
  upstream_dns: string;
  log_retention: string;
}

export interface ApiError {
  error: string;
  message?: string;
}

export type KVListKey = {
  name: string;
  expiration?: number;
  metadata?: Record<string, unknown>;
};
