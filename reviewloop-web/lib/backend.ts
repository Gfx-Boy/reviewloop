// Helper to call the ReviewLoop backend API with auto-JWT auth

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || "").replace(/\/$/, "")
const JWT_PASSWORD = process.env.NEXT_PUBLIC_BACKEND_PASSWORD || ""

let cachedToken: string | null = null
let tokenExpiry = 0

async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken
  const res = await fetch(`${BACKEND_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: JWT_PASSWORD }),
  })
  if (!res.ok) throw new Error("Backend auth failed")
  const data = await res.json()
  cachedToken = data.token
  tokenExpiry = Date.now() + 6 * 60 * 60 * 1000 // cache 6 hours
  return cachedToken!
}

export async function backendPost(
  path: string,
  body?: object
): Promise<{ success: boolean; error?: string; message?: string; note?: string; [key: string]: any }> {
  if (!BACKEND_URL) return { success: false, error: "NEXT_PUBLIC_BACKEND_URL not set" }
  try {
    const token = await getToken()
    const res = await fetch(`${BACKEND_URL}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    return res.json()
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}

export async function backendPatch(
  path: string,
  body?: object
): Promise<{ success: boolean; error?: string; message?: string; [key: string]: any }> {
  if (!BACKEND_URL) return { success: false, error: "NEXT_PUBLIC_BACKEND_URL not set" }
  try {
    const token = await getToken()
    const res = await fetch(`${BACKEND_URL}${path}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    return res.json()
  } catch (err) {
    return { success: false, error: (err as Error).message }
  }
}
