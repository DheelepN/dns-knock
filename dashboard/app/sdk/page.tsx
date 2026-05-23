'use client';

import { useState } from 'react';
import CopyButton from '@/components/CopyButton';

const DNS_URL = () => process.env.NEXT_PUBLIC_DNS_WORKER_URL ?? 'https://dns.yourdomain.com';

const FRAMEWORKS = ['React', 'Next.js (Server)', 'Vue', 'Vanilla JS'] as const;
type Framework = typeof FRAMEWORKS[number];

const MODES = ['block', 'degrade', 'demo', 'redirect', 'watermark', 'custom'] as const;
type Mode = typeof MODES[number];

function getSnippet(fw: Framework, mode: Mode, verifyUrl: string): string {
  switch (fw) {
    case 'React': return `// npm install @dnsknock/sdk\nimport { useDNSKnock } from '@dnsknock/sdk/react';

function App() {
  const { authorized, loading } = useDNSKnock({
    verifyUrl: '${verifyUrl}',
    mode: '${mode}',
  });

  if (loading) return <Spinner />;
  return authorized ? <FullApp /> : <BlockedView />;
}`;
    case 'Next.js (Server)': return `// middleware.ts — runs server-side, cannot be bypassed by JS
import { dnsKnockMiddleware } from '@dnsknock/sdk/server';

export async function middleware(request) {
  const block = await dnsKnockMiddleware(request, {
    verifyUrl: '${verifyUrl}',
  });
  if (block) return NextResponse.rewrite('/access-denied');
}

export const config = { matcher: ['/((?!_next|api/auth).*)'] };`;
    case 'Vue': return `<!-- npm install @dnsknock/sdk -->
<script setup>
import { ref, onMounted } from 'vue';
import { checkDNSKnock } from '@dnsknock/sdk';

const authorized = ref(false);
const loading = ref(true);

onMounted(async () => {
  const result = await checkDNSKnock({
    verifyUrl: '${verifyUrl}',
    mode: '${mode}',
  });
  authorized.value = result.authorized;
  loading.value = false;
});
</script>

<template>
  <div v-if="loading">Checking access...</div>
  <FullApp v-else-if="authorized" />
  <BlockedView v-else />
</template>`;
    case 'Vanilla JS': return `// npm install @dnsknock/sdk
import { checkDNSKnock } from '@dnsknock/sdk';

const { authorized } = await checkDNSKnock({
  verifyUrl: '${verifyUrl}',
  mode: '${mode}',
});

if (!authorized) {
  document.body.innerHTML = '<h1>Access Denied</h1><p>Configure your DNS resolver to access this app.</p>';
}`;
  }
}

export default function SDKPage() {
  const [framework, setFramework] = useState<Framework>('React');
  const [mode, setMode] = useState<Mode>('block');

  const verifyUrl = `${DNS_URL()}/verify`;
  const snippet = getSnippet(framework, mode, verifyUrl);

  const MODE_DESC: Record<Mode, string> = {
    block: 'Replaces page content with an access-denied screen',
    degrade: 'App renders but premium features are hidden/locked',
    demo: 'App renders in read-only sandboxed mode',
    redirect: 'Unauthorized visitors are sent to a different URL',
    watermark: 'Full app with a visible restricted-access overlay',
    custom: 'Your onUnauthorized callback handles everything',
  };

  return (
    <div>
      <div className="page-header">
        <div><h1 className="page-title">SDK Guide</h1><p className="page-subtitle">Generate copy-paste install code for any framework</p></div>
      </div>

      {/* Install */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <p style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-faint)', marginBottom: '0.75rem' }}>Installation</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <code className="mono" style={{ flex: 1 }}>npm install @dnsknock/sdk</code>
          <CopyButton text="npm install @dnsknock/sdk" />
        </div>
      </div>

      {/* Config */}
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 180 }}>
          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Framework</label>
          <select id="sdk-framework" className="input" value={framework} onChange={(e) => setFramework(e.target.value as Framework)}>
            {FRAMEWORKS.map((f) => <option key={f}>{f}</option>)}
          </select>
        </div>
        <div style={{ flex: 1, minWidth: 180 }}>
          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Behavior Mode</label>
          <select id="sdk-mode" className="input" value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
            {MODES.map((m) => <option key={m}>{m}</option>)}
          </select>
        </div>
      </div>

      {/* Mode description */}
      <div style={{ background: 'var(--primary-dim)', border: '1px solid rgba(0,180,216,.2)', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1.25rem', fontSize: '0.85rem', color: 'var(--primary)' }}>
        <strong>{mode}</strong>: {MODE_DESC[mode]}
      </div>

      {/* Code snippet */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{framework} · {mode} mode</span>
          <CopyButton text={snippet} label="Copy Code" />
        </div>
        <pre style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '1.25rem', fontFamily: 'var(--mono)', fontSize: '0.8rem', color: 'var(--text)', overflowX: 'auto', margin: 0, lineHeight: 1.7, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{snippet}</pre>
      </div>

      {/* Verify URL */}
      <div className="card" style={{ marginTop: '1.5rem' }}>
        <p style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-faint)', marginBottom: '0.5rem' }}>Your /verify URL</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <code className="mono" style={{ flex: 1, color: 'var(--primary)' }}>{verifyUrl}</code>
          <CopyButton text={verifyUrl} />
        </div>
      </div>
    </div>
  );
}
