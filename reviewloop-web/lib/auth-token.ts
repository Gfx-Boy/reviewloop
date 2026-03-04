// ============================================================
// Auth Token - HMAC-signed cookie tokens
// Signs and verifies the rl_auth cookie so it cannot be forged.
// Works in both Edge (middleware) and Node (API routes) runtimes.
// ============================================================

const SECRET = process.env.ACCESS_SECRET || process.env.ACCESS_CODE || "ciaociao-secret"
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

async function getKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder()
  return crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  )
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}

/** Create a signed token: `timestamp.hmac` */
export async function createToken(): Promise<string> {
  const ts = Date.now().toString()
  const key = await getKey(SECRET)
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ts))
  return `${ts}.${toHex(sig)}`
}

/** Verify a token from the cookie. Returns true if valid and not expired. */
export async function verifyToken(token: string): Promise<boolean> {
  try {
    if (!token || !token.includes(".")) return false
    const [ts, sig] = token.split(".")
    if (!ts || !sig) return false

    // Check expiry
    const issued = parseInt(ts, 10)
    if (isNaN(issued) || Date.now() - issued > TOKEN_TTL_MS) return false

    // Verify signature
    const key = await getKey(SECRET)
    const sigBytes = Uint8Array.from(sig.match(/.{2}/g)!.map((b) => parseInt(b, 16)))
    const valid = await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(ts))
    return valid
  } catch {
    return false
  }
}
