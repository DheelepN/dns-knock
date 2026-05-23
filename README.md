# DNS-Knock

**A DNS-Resolver-Native Authentication Primitive for Web Applications**

> v2.0 — Full Scale with SDK Layer  
> Author: N. Dheelep Sai Gupthaa (Vivid) · May 2026  
> Infrastructure: Cloudflare Workers + KV + R2 + Pages  
> Prior Art: None found — novel pattern confirmed

---

## What Is DNS-Knock?

DNS-Knock uses DNS resolution as an implicit proof-of-configuration signal. When a device resolves any domain through your authorized DoH resolver, the resolver writes a short-lived session token to Cloudflare KV. Your web app's embedded SDK calls a `/verify` endpoint — if the token exists, the app grants full access; if not, it enters a restricted, degraded, or blocked mode.

**No VPN. No login. No agents. Zero hosting cost.**

---

## Architecture

```
DEVICE (OS DNS = https://dns.yourdomain.com/dns-query?k=KEY)
  │
  │  Step 1: Device resolves any domain
  ▼
DNS WORKER
  ├── Validates key → writes KV: session:{IP}  TTL: 60s
  ├── Checks blocklist → NXDOMAIN if blocked
  └── Forwards to 1.1.1.1 → returns real DNS response
  │
  │  Step 2: Browser loads app (hosted anywhere)
  ▼
YOUR APP (React / Next.js / Vue / Vanilla — any host)
  │
  │  Step 3: SDK runs on app load
  ▼
DNS-KNOCK SDK
  ├── GET https://dns.yourdomain.com/verify
  │       ├── session found → returns { authorized: true, token: JWT }
  │       └── no session   → returns { authorized: false }
  │
  ├── Authorized   → full app renders
  └── Unauthorized → your chosen mode: block | degrade | demo | redirect | watermark
```

---

## Project Structure

```
dns-knock/
├── workers/
│   ├── dns-resolver/     # Phase 1 — DoH resolver + session writer + /verify
│   └── site-guard/       # Phase 2 — Reverse-proxy guard (Pattern A)
├── sdk/                  # Phase 3 — @dnsknock/sdk npm package
├── dashboard/            # Phase 4 — Admin dashboard (Next.js 14)
├── scripts/              # Phase 5 — Device onboarding templates
└── .github/workflows/    # CI/CD — auto-deploy Workers + publish SDK
```

---

## Quick Start

### 1. Deploy the DNS Worker

```bash
cd workers/dns-resolver
npm install

# Create KV namespace
wrangler kv:namespace create DNS_KV

# Create R2 bucket
wrangler r2 bucket create dns-knock-logs

# Set secrets
wrangler secret put TOKEN_SECRET    # 256-bit random string
wrangler secret put COOKIE_SECRET   # 256-bit random string

# Edit wrangler.toml: add your KV namespace ID
# Deploy
wrangler deploy
```

### 2. Create a Device Key

Using the Cloudflare KV dashboard or `wrangler kv:key put`:

```bash
wrangler kv:key put --binding DNS_KV "keys:YOUR_32_CHAR_KEY" \
  '{"label":"My Laptop","active":true,"created_at":"2026-05-01T00:00:00Z","query_count":0}'
```

### 3. Configure Your Device

Point your OS DNS to:
```
https://dns.yourdomain.com/dns-query?k=YOUR_32_CHAR_KEY
```

Platform guides in [`/scripts`](./scripts/).

### 4. Add SDK to Your App

```bash
npm install @dnsknock/sdk
```

**React:**
```tsx
import { useDNSKnock } from '@dnsknock/sdk/react';

function App() {
  const { authorized, loading } = useDNSKnock({
    verifyUrl: 'https://dns.yourdomain.com/verify',
    mode: 'block',
  });

  if (loading) return <Spinner />;
  return authorized ? <FullApp /> : <BlockPage />;
}
```

**Vanilla JS:**
```js
import { checkDNSKnock } from '@dnsknock/sdk';

const { authorized } = await checkDNSKnock({
  verifyUrl: 'https://dns.yourdomain.com/verify',
});
if (!authorized) document.body.innerHTML = '<h1>Access Denied</h1>';
```

**Next.js middleware (server-side, JS-tamper-proof):**
```js
// middleware.js
import { dnsKnockMiddleware } from '@dnsknock/sdk/server';

export async function middleware(request) {
  const block = await dnsKnockMiddleware(request, {
    verifyUrl: 'https://dns.yourdomain.com/verify',
  });
  if (block) return NextResponse.rewrite('/blocked');
}
```

---

## SDK Modes

| Mode | Behavior |
|------|----------|
| `block` | Replaces page with access-denied screen |
| `degrade` | App renders, features conditionally hidden |
| `demo` | Read-only sandboxed mode |
| `redirect` | Sends unauthorized visitors to a URL |
| `watermark` | Full app + visible restriction overlay |
| `custom` | Your `onUnauthorized` callback handles everything |

---

## Security Model

- **Proof-of-configuration**: credential is DNS resolver config, not a password
- **JWT binding**: tokens are IP-bound and short-lived (1h TTL)
- **Instant revocation**: set `active:false` in KV → all apps block the device in < 5s
- **Defence in depth**: Pattern A (infrastructure) + Pattern B (SDK) can be combined
- **Fail-closed by default**: network errors → unauthorized

Full attack surface analysis in the PRD (`dns-knock-prd-v2.docx`).

---

## Cost

| Scale | Monthly Cost |
|-------|-------------|
| 1–5 devices, personal use | $0 |
| 5–20 devices, small team | $0 |
| 20–50 devices | $0–$5 |

All on Cloudflare free tier. Workers Paid ($5/mo) removes the 100k req/day limit.

---

## Phases

| Phase | Component | Status |
|-------|-----------|--------|
| 1 | DNS Worker Core | ✅ Complete |
| 2 | Site Guard Worker | ✅ Complete |
| 3 | SDK (`@dnsknock/sdk`) | ✅ Complete |
| 4 | Admin Dashboard | 🔲 Build |
| 5 | Device Onboarding | ✅ Templates ready |
| 6 | Logs & Analytics | 🔲 Build |

---

## Publication

Target: IEEE Access / Computers & Security + SSRN preprint on v1.0 ship.  
Paper: *DNS-Knock: A DNS-Resolver-Native Authentication Primitive for Web Applications*

---

## License

MIT — N. Dheelep Sai Gupthaa (Vivid) · 2026
