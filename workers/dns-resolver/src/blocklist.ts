/**
 * Blocklist — checks a domain and all its parent domains against KV
 * Returns true if the domain should be blocked (NXDOMAIN)
 */

export async function isBlocked(kv: KVNamespace, domain: string): Promise<boolean> {
  const normalized = domain.toLowerCase().replace(/\.$/, '');
  const labels = normalized.split('.');

  // Check exact match + all parent domains
  // e.g., ads.evil.com → check ads.evil.com, evil.com, com
  for (let i = 0; i < labels.length - 1; i++) {
    const candidate = labels.slice(i).join('.');
    const entry = await kv.get(`blocklist:${candidate}`);
    if (entry !== null) return true;
  }

  return false;
}

export function buildNXDOMAIN(requestBytes: Uint8Array): Uint8Array {
  // DNS response header: 12 bytes
  // QID: bytes 0-1 (copied from request)
  // Flags: QR=1 AA=0 TC=0 RD=1 RA=1 RCODE=3 (NXDOMAIN)
  //   = 0x8183
  // QDCOUNT: 0x0001 (one question, echoed)
  // ANCOUNT: 0x0000
  // NSCOUNT: 0x0000
  // ARCOUNT: 0x0000
  const response = new Uint8Array(requestBytes.length);
  response.set(requestBytes); // copy full request (includes question section)

  // Override header
  response[0] = requestBytes[0]; // QID high
  response[1] = requestBytes[1]; // QID low
  response[2] = 0x81;            // QR=1, Opcode=0, AA=0, TC=0, RD=1
  response[3] = 0x83;            // RA=1, Z=0, RCODE=3 (NXDOMAIN)
  response[4] = 0x00;            // QDCOUNT high
  response[5] = 0x01;            // QDCOUNT low
  response[6] = 0x00;            // ANCOUNT high
  response[7] = 0x00;            // ANCOUNT low
  response[8] = 0x00;            // NSCOUNT high
  response[9] = 0x00;            // NSCOUNT low
  response[10] = 0x00;           // ARCOUNT high
  response[11] = 0x00;           // ARCOUNT low

  return response;
}

/**
 * Extract QNAME from DNS wire format message
 * Returns lowercase domain string or null if malformed
 */
export function extractQNAME(bytes: Uint8Array): { domain: string; qtype: string } | null {
  try {
    // Question section starts at byte 12
    let offset = 12;
    const labels: string[] = [];

    while (offset < bytes.length) {
      const len = bytes[offset];
      if (len === 0) {
        offset++; // consume null terminator
        break;
      }
      if ((len & 0xc0) === 0xc0) {
        // Compression pointer — not typical in queries but handle gracefully
        return null;
      }
      offset++;
      labels.push(new TextDecoder().decode(bytes.slice(offset, offset + len)));
      offset += len;
    }

    if (labels.length === 0) return null;

    // QTYPE is next 2 bytes
    const qtypeNum = (bytes[offset] << 8) | bytes[offset + 1];
    const qtypeMap: Record<number, string> = {
      1: 'A', 28: 'AAAA', 5: 'CNAME', 15: 'MX',
      16: 'TXT', 2: 'NS', 6: 'SOA', 33: 'SRV', 255: 'ANY',
    };

    return {
      domain: labels.join('.').toLowerCase(),
      qtype: qtypeMap[qtypeNum] ?? `TYPE${qtypeNum}`,
    };
  } catch {
    return null;
  }
}
