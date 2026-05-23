'use client';

import { useEffect, useState } from 'react';
import { Save, RefreshCw, AlertCircle, CheckCircle } from 'lucide-react';

const ADMIN = () => process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? '';

interface Config {
  session_ttl: string;
  cookie_ttl: string;
  jwt_ttl: string;
  upstream_dns: string;
  log_retention: string;
}

export default function SettingsPage() {
  const [config, setConfig] = useState<Config | null>(null);
  const [form, setForm] = useState<Config | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const fetchConfig = () => {
    setLoading(true); setError(null);
    fetch('/api/settings', { headers: { Authorization: `Bearer ${ADMIN()}` } })
      .then((r) => r.json())
      .then((d) => { setConfig(d); setForm(d); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchConfig(); }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault(); if (!form) return;
    setSaving(true); setError(null); setSuccess(false);
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${ADMIN()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? JSON.stringify(data.fields ?? data.error));
      setConfig(data); setForm(data); setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (e) { setError(e instanceof Error ? e.message : 'Save failed'); }
    finally { setSaving(false); }
  };

  const field = (key: keyof Config, label: string, hint: string, type = 'text') => (
    <div style={{ marginBottom: '1.25rem' }}>
      <label htmlFor={`setting-${key}`} style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>{label}</label>
      <input
        id={`setting-${key}`}
        className="input"
        type={type}
        value={form?.[key] ?? ''}
        onChange={(e) => setForm((prev) => prev ? { ...prev, [key]: e.target.value } : prev)}
        style={{ maxWidth: 400 }}
      />
      <p style={{ fontSize: '0.72rem', color: 'var(--text-faint)', marginTop: '0.3rem' }}>{hint}</p>
    </div>
  );

  return (
    <div>
      <div className="page-header">
        <div><h1 className="page-title">Settings</h1><p className="page-subtitle">Runtime configuration — changes take effect immediately via KV</p></div>
        <button className="btn btn-ghost" onClick={fetchConfig} disabled={loading}><RefreshCw size={14} /> Reload</button>
      </div>

      {error && <div style={{ background: 'var(--danger-dim)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', color: 'var(--danger)', alignItems: 'center', fontSize: '0.85rem' }}><AlertCircle size={15} /> {error}</div>}
      {success && <div style={{ background: 'var(--success-dim)', border: '1px solid rgba(34,197,94,.3)', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', color: 'var(--success)', alignItems: 'center', fontSize: '0.85rem' }}><CheckCircle size={15} /> Settings saved successfully</div>}

      {loading ? <div style={{ display: 'flex', justifyContent: 'center', padding: '4rem' }}><div className="spinner" /></div> : (
        <form onSubmit={handleSave}>
          <div className="card" style={{ maxWidth: 560, marginBottom: '1.5rem' }}>
            <h2 style={{ fontSize: '0.9rem', fontWeight: 600, marginBottom: '1.25rem', color: 'var(--text)', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>Session & Auth Timeouts</h2>
            {field('session_ttl', 'Session TTL (seconds)', 'How long a DNS session token is valid after resolving. Default: 60. Range: 10–3600.', 'number')}
            {field('jwt_ttl', 'JWT TTL (seconds)', 'How long a /verify JWT is valid. Default: 3600 (1 hour). Range: 300–86400.', 'number')}
            {field('cookie_ttl', 'Cookie TTL (seconds)', 'How long a Pattern A auth cookie is valid. Default: 86400 (24h). Range: 3600–604800.', 'number')}
          </div>

          <div className="card" style={{ maxWidth: 560, marginBottom: '1.5rem' }}>
            <h2 style={{ fontSize: '0.9rem', fontWeight: 600, marginBottom: '1.25rem', color: 'var(--text)', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>DNS & Logging</h2>
            {field('upstream_dns', 'Upstream DNS (DoH URL)', 'Upstream resolver for DNS queries. Default: Quad9 (https://9.9.9.9/dns-query)')}
            {field('log_retention', 'Log Retention (days)', 'How many days to keep R2 logs. Default: 30. Range: 1–365.', 'number')}
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <span className="spinner" /> : <Save size={14} />} Save Settings
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setForm(config)} disabled={saving}>Reset</button>
          </div>
        </form>
      )}
    </div>
  );
}
