# Integration Guide: Securing Future Apps with DNS-Knock

This reference guide provides code templates and best practices to integrate your deployed **DNS-Knock** licensing/access-control system directly into any future web, desktop, mobile, or backend application.

---

## 🌎 Active Endpoints & Resources

- **Admin Dashboard**: [https://main.dns-knock-dashboard.pages.dev](https://main.dns-knock-dashboard.pages.dev)
- **DNS Resolver Worker**: `https://dns-knock-resolver.dheelepn.workers.dev`
- **GitHub Codebase**: [https://github.com/DheelepN/dns-knock.git](https://github.com/DheelepN/dns-knock.git)

---

## 🛠️ Code Setup Templates

### 1. Frontend Client-Side Verification (React / Vanilla JS)
Add this logic at application startup or inside a router middleware to check if the user is authenticated.

```typescript
interface VerifyResponse {
  status: 'authenticated' | 'unauthorized';
  jwt?: string;
  error?: string;
}

/**
 * Validates a client's device key against the DNS-Knock resolver.
 * @param deviceKey The 32-character key generated in the Admin Dashboard.
 */
async function verifyAccess(deviceKey: string): Promise<boolean> {
  const RESOLVER_URL = "https://dns-knock-resolver.dheelepn.workers.dev";
  
  if (!deviceKey || deviceKey.length !== 32) {
    console.error("DNS-Knock: Invalid device key format.");
    return false;
  }

  try {
    const response = await fetch(`${RESOLVER_URL}/verify?key=${deviceKey}`, {
      method: "GET",
      headers: { "Accept": "application/json" }
    });

    if (!response.ok) {
      return false; // Key revoked or invalid
    }

    const data: VerifyResponse = await response.json();
    
    // Store JWT securely in localStorage or cookies for subsequent checks
    if (data.status === "authenticated" && data.jwt) {
      localStorage.setItem("dns_knock_token", data.jwt);
      return true;
    }

    return false;
  } catch (error) {
    console.error("DNS-Knock network error:", error);
    return false; // FAIL-SECURE: Reject access if DNS resolver is offline
  }
}
```

---

### 2. Backend Server-Side Middleware (Node.js / Express)
For APIs or secure backends, verify the incoming requests by checking the cryptographic signature of the JWT issued by the resolver.

```typescript
import jwt from 'jsonwebtoken';

const TOKEN_SECRET = "K3yS3cr3tT0k3n2026DnsKn0ckAcc3ss!"; // Match resolver TOKEN_SECRET

/**
 * Express middleware to restrict routes to authorized DNS-Knock sessions.
 */
export function requireDnsKnock(req: any, res: any, next: any) {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing authorization token." });
  }

  const token = authHeader.split(" ")[1];

  try {
    // Verify the JWT signature natively using the shared secret
    const decoded = jwt.verify(token, TOKEN_SECRET);
    req.userSession = decoded;
    next(); // Access granted
  } catch (err) {
    return res.status(403).json({ error: "Session expired or invalid signature." });
  }
}
```

---

## 🔒 Security & Performance Guidelines

### 1. Fail-Secure Behavior (Critical)
Always place your verification routine inside a `try/catch` block. If the HTTP request fails due to a network timeout, firewall restriction, or offline server, **always default to rejecting access (`return false`)**. This prevents attackers from bypassing the check by simply blocking outgoing network requests.

### 2. JWT Caching & TTL
To avoid hammering your DNS-Knock Worker on every single click/render:
- Upon successful authentication, cache the returned `jwt` locally in the client browser (`localStorage` or `sessionStorage`).
- For subsequent visits, check if the cached token is still valid.
- Set the `jwt_ttl` (token expiration length) inside the Admin Dashboard **Settings** to control how frequently clients must re-authenticate (e.g. `3600` seconds / 1 hour).

### 3. Integrated Workspace SDK
Your codebase contains a pre-built TypeScript SDK with full type safety, a React hook context wrapper, and Express server verifiers. You can reference or copy files directly from the [sdk/src/](file:///x:/Projects%20for%20now/dns-knock/sdk/src) folder inside your unified repository.
