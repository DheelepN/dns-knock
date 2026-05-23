'use client';

import { useState, useEffect } from 'react';
import { Smartphone, Monitor, Apple, Terminal, Globe } from 'lucide-react';
import CopyButton from '@/components/CopyButton';

const DNS_URL = () => process.env.NEXT_PUBLIC_DNS_WORKER_URL ?? 'https://dns.yourdomain.com';
const ADMIN = () => process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? '';

interface Key { id: string; label: string; active: boolean; }

const PLATFORMS = [
  { id: 'windows', label: 'Windows 10/11', icon: Monitor, method: 'PowerShell (.ps1)' },
  { id: 'macos',   label: 'macOS 12+',     icon: Apple,   method: 'Bash script (.sh)' },
  { id: 'linux',   label: 'Linux (systemd)', icon: Terminal, method: 'Bash script (.sh)' },
  { id: 'ios',     label: 'iOS 14+',       icon: Smartphone, method: 'Configuration Profile (.mobileconfig)' },
  { id: 'firefox', label: 'Firefox',       icon: Globe,  method: 'about:config override' },
  { id: 'chrome',  label: 'Chrome',        icon: Globe,  method: 'Secure DNS setting' },
];

function getInstructions(platform: string, dohUrl: string): { title: string; steps: string[]; code?: string } {
  switch (platform) {
    case 'windows': return {
      title: 'Windows PowerShell Setup',
      steps: ['Run PowerShell as Administrator', 'Paste and run the script below', 'Restart your browser to apply changes'],
      code: `# DNS-Knock Windows Setup\n# Run as Administrator\n\n$dohUrl = "${dohUrl}"\n$dnsServer = "dns.yourdomain.com"\n\n# Register DoH server\nnetsh dns add dohserver dohserveraddress=$dnsServer dohtemplate=$dohUrl\n\n# Set DNS for all active adapters\nGet-NetAdapter | Where-Object { $_.Status -eq "Up" } | ForEach-Object {\n  Set-DnsClientServerAddress -InterfaceAlias $_.Name -ServerAddresses ("1.1.1.1", "8.8.8.8")\n  Set-DnsClientDohServerAddress -ServerAddress $dnsServer -DohTemplate $dohUrl -AllowFallbackToUdp $false -AutoUpgrade $true\n}\n\nWrite-Host "✓ DNS-Knock configured" -ForegroundColor Green`,
    };
    case 'macos': return {
      title: 'macOS Setup',
      steps: ['Open Terminal', 'Paste and run the script below', 'Enter your password when prompted'],
      code: `#!/bin/bash\n# DNS-Knock macOS Setup\n\nDOH_URL="${dohUrl}"\n\n# Get active network service\nSERVICE=$(networksetup -listallnetworkservices | grep -v '\*' | head -2 | tail -1)\n\n# Configure DoH (via mDNSResponder)\nsudo defaults write /Library/Preferences/com.apple.mDNSResponder\nDNSOverHTTPS -array "${dohUrl}"\n\necho "✓ DNS-Knock configured on: $SERVICE"`,
    };
    case 'linux': return {
      title: 'Linux (systemd-resolved) Setup',
      steps: ['Open a terminal', 'Run the script below with sudo', 'Restart systemd-resolved'],
      code: `#!/bin/bash\n# DNS-Knock Linux Setup\nsudo tee /etc/systemd/resolved.conf.d/dns-knock.conf <<EOF\n[Resolve]\nDNS=1.1.1.1\nDNSOverHTTPS=yes\nEOF\n\nsudo systemctl restart systemd-resolved\necho "✓ DNS-Knock configured"`,
    };
    case 'ios': return {
      title: 'iOS Configuration Profile',
      steps: ['Download the .mobileconfig file from your dashboard (generate in the key manager)', 'Open the file on your iPhone — it will open Settings', 'Go to Settings → General → VPN & Device Management → Install Profile', 'Restart Safari to apply'],
      code: `<!-- Mobileconfig template is generated dynamically per-key\n     Download from: Keys → Select Key → Download iOS Profile -->`,
    };
    case 'firefox': return {
      title: 'Firefox DoH Setup',
      steps: [`Open Firefox and go to about:config`, 'Search for network.trr.mode and set it to 3 (DoH only)', 'Search for network.trr.uri and paste your DoH URL'],
      code: `network.trr.mode = 3\nnetwork.trr.uri = ${dohUrl}`,
    };
    case 'chrome': return {
      title: 'Chrome Secure DNS Setup',
      steps: ['Open Chrome Settings → Privacy and Security → Security', 'Enable "Use secure DNS"', 'Select "With Custom" and paste your DoH URL'],
      code: dohUrl,
    };
    default: return { title: '', steps: [] };
  }
}

export default function DevicesPage() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [selectedKey, setSelectedKey] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState('windows');

  useEffect(() => {
    fetch('/api/keys', { headers: { Authorization: `Bearer ${ADMIN()}` } })
      .then((r) => r.json())
      .then((data) => { setKeys(data.filter((k: Key) => k.active)); if (data.length) setSelectedKey(data[0].id); })
      .catch(() => {});
  }, []);

  const dohUrl = selectedKey ? `${DNS_URL()}/dns-query?k=${selectedKey}` : `${DNS_URL()}/dns-query?k=YOUR_DEVICE_KEY`;
  const info = getInstructions(selectedPlatform, dohUrl);

  return (
    <div>
      <div className="page-header">
        <div><h1 className="page-title">Device Onboarding</h1><p className="page-subtitle">Configure any device to use your DNS-Knock resolver</p></div>
      </div>

      {/* Selectors */}
      <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Device Key</label>
          <select id="device-key" className="input" value={selectedKey} onChange={(e) => setSelectedKey(e.target.value)}>
            {!keys.length && <option value="">No active keys — create one first</option>}
            {keys.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>
        <div style={{ flex: 1, minWidth: 240 }}>
          <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 500, color: 'var(--text-muted)', marginBottom: '0.4rem' }}>Platform</label>
          <select id="device-platform" className="input" value={selectedPlatform} onChange={(e) => setSelectedPlatform(e.target.value)}>
            {PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label} — {p.method}</option>)}
          </select>
        </div>
      </div>

      {/* DoH URL */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <p style={{ fontSize: '0.7rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--text-faint)', marginBottom: '0.5rem' }}>DoH URL for this device</p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <code style={{ fontFamily: 'var(--mono)', fontSize: '0.8rem', color: 'var(--primary)', flex: 1, wordBreak: 'break-all' }}>{dohUrl}</code>
          <CopyButton text={dohUrl} label="Copy" />
        </div>
      </div>

      {/* Platform instructions */}
      <div className="card">
        <h2 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '1rem' }}>{info.title}</h2>
        <ol style={{ margin: '0 0 1.25rem 1.25rem', padding: 0 }}>
          {info.steps.map((step, i) => (
            <li key={i} style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: '0.4rem', lineHeight: 1.6 }}>{step}</li>
          ))}
        </ol>
        {info.code && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-faint)', fontFamily: 'var(--mono)' }}>Script</span>
              <CopyButton text={info.code} label="Copy Script" />
            </div>
            <pre style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 8, padding: '1rem', fontFamily: 'var(--mono)', fontSize: '0.78rem', color: 'var(--text)', overflowX: 'auto', margin: 0, lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{info.code}</pre>
          </div>
        )}
      </div>
    </div>
  );
}
