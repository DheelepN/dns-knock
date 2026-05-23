'use client';

import { useState } from 'react';
import { CheckCircle, Copy } from 'lucide-react';

interface CopyButtonProps {
  text: string;
  label?: string;
  size?: number;
}

export default function CopyButton({ text, label, size = 14 }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for environments without clipboard API
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <button
      onClick={handleCopy}
      className="btn btn-ghost"
      style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', gap: '0.3rem' }}
      data-tooltip={copied ? 'Copied!' : 'Copy to clipboard'}
      title={copied ? 'Copied!' : 'Copy'}
    >
      {copied ? (
        <CheckCircle size={size} style={{ color: 'var(--success)' }} />
      ) : (
        <Copy size={size} />
      )}
      {label && <span>{copied ? 'Copied!' : label}</span>}
    </button>
  );
}
