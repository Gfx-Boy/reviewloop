// ============================================================
// Friendly error messages for all possible failures
// ============================================================

const UNIQUE_CONSTRAINT_MESSAGES: Record<string, string> = {
  reviewers_telegram_user_id_key: "That Telegram ID is already assigned to another reviewer. Each reviewer must have a unique Telegram ID.",
  reviewers_email_key: "That email address is already used by another reviewer.",
  reviewers_amazon_user_id_key: "That Amazon User ID is already used by another reviewer.",
  reviewers_reviewer_id_key: "An internal ID collision occurred — please try again.",
  books_asin_key: "A book with that ASIN already exists. ASINs must be unique.",
  payments_payment_id_key: "A payment with that ID already exists.",
}

/**
 * Convert any error (Supabase DB error, backend response error, JS Error, network error)
 * into a clear human-readable message with an explanation of the cause.
 */
export function friendlyError(err: unknown): string {
  if (!err) return "An unknown error occurred."

  // Plain JS Error (network failure, TypeError, etc.)
  if (err instanceof Error) {
    const msg = err.message || ""

    if (msg.toLowerCase().includes("failed to fetch") || msg.toLowerCase().includes("networkerror")) {
      return "Network error — could not reach the server. Check your internet connection and try again."
    }
    if (msg.toLowerCase().includes("jwt") || msg.toLowerCase().includes("session")) {
      return "Your session has expired. Please refresh the page and log in again."
    }
    if (msg.toLowerCase().includes(".trim is not a function") || msg.toLowerCase().includes("is not a function")) {
      return "Internal form error — please reload the page and try again."
    }
    return `Unexpected error: ${msg}`
  }

  // Supabase PostgrestError (has .code, .message, .details, .hint)
  if (typeof err === "object" && err !== null) {
    const e = err as any
    const msg: string = e.message || ""
    const code: string = e.code || ""
    const details: string = e.details || ""

    // Unique constraint violation
    if (code === "23505" || msg.includes("duplicate key value")) {
      // Extract constraint name from message e.g. Key (telegram_user_id)=(123) already exists.
      const constraintMatch = msg.match(/unique constraint "([^"]+)"/)
      const constraintName = constraintMatch?.[1] || ""
      if (UNIQUE_CONSTRAINT_MESSAGES[constraintName]) {
        return UNIQUE_CONSTRAINT_MESSAGES[constraintName]
      }
      // Generic duplicate — try to extract the field from the details
      const fieldMatch = details.match(/Key \(([^)]+)\)=\(([^)]+)\) already exists/)
      if (fieldMatch) {
        return `"${fieldMatch[2]}" is already used by another record (field: ${fieldMatch[1]}). Please use a different value.`
      }
      return "This record already exists. One or more fields must be unique across all records."
    }

    // Not-null constraint
    if (code === "23502" || msg.includes("null value in column")) {
      const colMatch = msg.match(/column "([^"]+)"/)
      const col = colMatch?.[1] || "a required field"
      return `"${col.replace(/_/g, " ")}" is required and cannot be empty.`
    }

    // Invalid data type (e.g. text in bigint column)
    if (code === "22P02" || msg.includes("invalid input syntax")) {
      if (msg.includes("bigint")) return "Telegram ID must be a number only — no spaces, letters, or special characters."
      if (msg.includes("uuid")) return "Invalid ID format — please reload the page and try again."
      return `Invalid value format: ${msg}`
    }

    // Foreign key violation
    if (code === "23503" || msg.includes("violates foreign key constraint")) {
      return "This record references another item that no longer exists. Please refresh and try again."
    }

    // Missing column (schema cache) — PGRST204
    if (code === "PGRST204" || msg.includes("schema cache")) {
      const colMatch = msg.match(/column '([^']+)'/)
      return `Database schema is missing column "${colMatch?.[1] || "unknown"}". The SQL migration may not have been run yet — go to Supabase SQL Editor and run supabase-migration.sql.`
    }

    // Row-level security / permission denied
    if (code === "42501" || msg.includes("permission denied") || msg.includes("row-level security")) {
      return "Permission denied — the database rejected this operation. Check the Supabase Row Level Security policies."
    }

    // Generic Supabase/Postgres error with a message
    if (msg) return `Database error: ${msg}${e.hint ? ` — Hint: ${e.hint}` : ""}`
  }

  // String error
  if (typeof err === "string") {
    if (err.toLowerCase().includes("failed to fetch")) return "Network error — could not reach the server."
    return err
  }

  return "An unexpected error occurred. Please try again."
}

/**
 * Extract error from a backendPost/backendPatch response object.
 */
export function friendlyBackendError(res: { success: boolean; error?: string; message?: string }): string {
  if (res.success) return ""
  const raw = res.error || res.message || "The backend returned an error."

  if (raw.toLowerCase().includes("not found")) return "The requested item was not found."
  if (raw.toLowerCase().includes("airwallex")) return `Payment gateway error: ${raw}`
  if (raw.toLowerCase().includes("unauthorized") || raw.toLowerCase().includes("jwt")) return "Authentication failed — please refresh the page."
  if (raw.toLowerCase().includes("timeout")) return "The request timed out. The server may be starting up — please try again in a moment."
  if (raw.toLowerCase().includes("failed to fetch") || raw.toLowerCase().includes("econnrefused")) return "Could not reach the backend server. It may be starting up — try again in 30 seconds."

  return raw
}
