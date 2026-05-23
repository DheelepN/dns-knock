'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Key, CheckCircle, AlertCircle } from 'lucide-react';
import Link from 'next/link';
import CopyButton from '@/components/CopyButton';

const ADMIN = () => process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? '';
const DNS_URL = () => process.env.NEXT_PUBLIC_DNS_WORKER_URL ?? 'https://dns.yourdomain.com';

export default function NewKeyPage() {
  const router = useRouter();
  const [label, setLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: string; label: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/keys', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ADMIN()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: label.trim(), notes: notes.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? data.error);
      setCreated({ id: data.id, label: data.label });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create key');
    } finally {
      setLoading(false);
    }
  };

  const dohUrl = created ? `${DNS_URL()}/dns-query?k=${created.id}` : '';

  if (created) {
    return (
      <div>
        <Link href="/keys" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
          <ArrowLeft size={14} /> Back to Keys
        </Link>
        <div className="card fade-in" style={{ maxWidth: 560 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <CheckCircle size={24} style={{ color: 'var(--success)' }} />
            <div>
              <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Key Created: {created.label}</h2>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)' }}>Save this DoH URL — the full key will not be shown again</p>
            </div>
          </div>

          <div style={{ background: 'var(--bg)', borderRadius: 8, padding: '1rem', marginBottom: '1rem' }}>
            <p style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-faint)', marginBottom: '0.5rem' }}>DoH URL (configure device DNS to this)</p>
            <code style={{ fontFamily: 'var(--mono)', fontSize: '0.78rem', color: 'var(--primary)', wordBreak: 'break-all', display: 'block', lineHeight: 1.6 }}>{dohUrl}</code>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <CopyButton text={dohUrl} label="Copy DoH URL" />
            <button className="btn btn-ghost" onClick={() => router.push('/keys')}>Back to Keys</button>
            <Link href="/devices" className="btn btn-primary" style={{ marginLeft: 'auto' }}>Setup Guide →</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Link href="/keys" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-muted)', textDecoration: 'none', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
        <ArrowLeft size={14} /> Back to Keys
      </Link>
      <div style={{ maxWidth: 520 }}>
        <div className="page-header" style={{ marginBottom: '1.25rem' }}>
          <div>
            <h1 className="page-title">New Device Key</h1>
            <p className="page-subtitle">Creates a 32-character cryptographic resolver credential</p>
          </div>
          <Key size={24} style={{ color: 'var(--primary)' }} />
        </div>

        {error && (
          <div style={{ background: 'var(--danger-dim)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.5rem', color: 'var(--danger)', alignItems: 'center', fontSize: '0.85rem' }}>
            <AlertCircle size={15} /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="card">
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Device Label *</label>
            <input
              id="key-label"
              className="input"
              type="text"
              placeholder="e.g. MacBook Pro — Work"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={64}
              required
            />
            <p style={{ fontSize: '0.72rem', color: 'var(--text-faint)', marginTop: '0.3rem' }}>A friendly name to identify this device in the dashboard</p>
          </div>

          <div style={{ marginBottom: '1.5rem' }}>
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Notes (optional)</label>
            <textarea
              id="key-notes"
              className="input"
              rows={2}
              placeholder="Owner, department, location..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              style={{ resize: 'vertical' }}
            />
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button type="submit" className="btn btn-primary" disabled={loading || !label.trim()}>
              {loading ? <span className="spinner" /> : <Key size={14} />}
              {loading ? 'Generating...' : 'Generate Key'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => router.push('/keys')}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
