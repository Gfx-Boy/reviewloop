// -- Database Types --

export type BookLanguage = "English" | "Italian" | "French" | "German" | "Spanish"
export type BookAction = "awaiting_instructions" | "generate_reviews" | "notify_reviewers" | "completed"
export type ReviewRating = "5 stars" | "4 stars" | "3 stars" | "2 stars" | "1 stars"
export type ReviewStatus = "Generated" | "Assigned" | "Published"
export type AssignmentStatus = "Generated" | "Notified" | "Waiting" | "Ready to Post" | "Submitted" | "Verified" | "Declined"
export type PaymentType = "refund" | "batch" | "manual"
export type PaymentStatus = "Pending" | "Processing" | "Completed" | "Failed"
export type ReviewerStatus = "active" | "inactive"
export type PaymentMethod = "SEPA" | "ACH"
export type Country = "France" | "Germany" | "Spain" | "USA" | "Italy" | "UK"

export interface Book {
  id: string
  asin: string
  title: string
  subtitle: string
  description: string
  product_url: string
  price: number
  language: BookLanguage
  country: Country
  nb_reviewers_needed: number
  actions: BookAction
  reviews_generated: boolean
  reviewers_notified: boolean
  all_reviews_verified: boolean
  all_payment_sent: boolean
  created_at: string
  updated_at: string
}

export interface Reviewer {
  id: string
  reviewer_id: string
  name: string
  surname: string
  email: string
  telegram_user_id: string
  amazon_user_id: string
  language: BookLanguage
  country: Country
  phone_number: string
  notes: string
  payment_method: PaymentMethod
  payment_details: string
  airwallex_beneficiary_id: string | null
  sepa_iban: string
  sepa_bic_swift: string
  sepa_bank_name: string
  sepa_bank_country: string
  ach_account_number: string
  ach_routing_number: string
  ach_account_type: string
  ach_bank_name: string
  full_address: string
  batch_size: number
  batch_amount: number
  status: ReviewerStatus
  created_at: string
  updated_at: string
}

export interface Assignment {
  id: string
  assignment_id: string
  book_id: string
  reviewer_id: string | null
  generation_id: string
  notified_at: string | null
  confirmed: boolean
  book_price: number
  send_refund: boolean
  refund_sent: boolean
  purchased_at: string | null
  purchase_screenshot_url: string | null
  purchase_screenshot_verified: boolean
  wait_until: string | null
  proof_screenshot_url: string | null
  human_verified_screenshot: boolean
  payment_sent: boolean
  reminder_sent: boolean
  reminder_count: number
  status: AssignmentStatus
  created_at: string
  updated_at: string
}

export interface Payment {
  id: string
  payment_id: string
  reviewer_id: string
  assignment_id: string | null
  type_payment: PaymentType
  total_amount: number
  currency: string
  payment_status: PaymentStatus
  transaction_id: string | null
  airwallex_transfer_id: string | null
  recipient_payment_info: string | null
  paid_at: string | null
  error_message: string | null
  created_at: string
  updated_at: string
}

export interface GeneratedReview {
  id: string
  generation_id: string
  asin: string
  reviewer_id: string
  rating: ReviewRating
  status: ReviewStatus
  review_title: string
  review_text: string
  created_at: string
  updated_at: string
}

// -- Derived / UI types --

export interface AssignmentWithReviewer extends Assignment {
  reviewer?: Reviewer
  generated_review?: GeneratedReview
  book?: Book
}

export interface BookWithStats extends Book {
  assignment_count: number
  pending_purchase_count: number
  pending_review_count: number
  completed_count: number
}

export const COUNTRIES: Country[] = ["France", "Germany", "Spain", "USA", "Italy", "UK"]

export const COUNTRY_FLAG: Record<Country, string> = {
  France: "🇫🇷",
  Germany: "🇩🇪",
  Spain: "🇪🇸",
  USA: "🇺🇸",
  Italy: "🇮🇹",
  UK: "🇬🇧",
}

export const COUNTRY_CURRENCY: Record<Country, string> = {
  France: "EUR",
  Germany: "EUR",
  Spain: "EUR",
  Italy: "EUR",
  UK: "GBP",
  USA: "USD",
}

export const COUNTRY_AMAZON_DOMAIN: Record<Country, string> = {
  France: "amazon.fr",
  Germany: "amazon.de",
  Spain: "amazon.es",
  Italy: "amazon.it",
  UK: "amazon.co.uk",
  USA: "amazon.com",
}

export function buildProductUrl(country: Country, asin: string): string {
  const domain = COUNTRY_AMAZON_DOMAIN[country] || "amazon.com"
  return `https://www.${domain}/dp/${asin}`
}

export const COUNTRY_LANGUAGE: Record<Country, BookLanguage> = {
  France: "French",
  Germany: "German",
  Spain: "Spanish",
  Italy: "Italian",
  UK: "English",
  USA: "English",
}

export const LANGUAGES: BookLanguage[] = ["English", "French", "German", "Italian", "Spanish"]

/** Check if a reviewer has all required fields to be set as Active */
export function isReviewerActivatable(form: {
  name: string; surname: string; telegram_user_id: string;
  country: string; language: string;
  phone_number: string; email: string;
  payment_method: string;
  sepa_iban: string; sepa_bic_swift: string; sepa_bank_name: string; sepa_bank_country: string;
  ach_account_number: string; ach_routing_number: string; ach_bank_name: string;
  batch_size: string; batch_amount: string;
}): { ok: boolean; missing: string[] } {
  const missing: string[] = []
  if (!form.name?.trim()) missing.push("First name")
  if (!form.surname?.trim()) missing.push("Last name")
  if (!String(form.telegram_user_id ?? "").trim()) missing.push("Telegram User ID")
  if (!form.country?.trim()) missing.push("Country")
  if (!form.language?.trim()) missing.push("Language")
  if (!form.phone_number?.trim() && !form.email?.trim()) missing.push("Phone or Email")
  if (!form.payment_method?.trim()) missing.push("Payment method")
  if (form.payment_method === "SEPA") {
    if (!form.sepa_iban?.trim()) missing.push("IBAN")
    if (!form.sepa_bic_swift?.trim()) missing.push("BIC")
    if (!form.sepa_bank_name?.trim()) missing.push("Bank name")
    if (!form.sepa_bank_country?.trim()) missing.push("Bank country")
  } else {
    if (!form.ach_account_number?.trim()) missing.push("Account number")
    if (!form.ach_routing_number?.trim()) missing.push("Routing number")
    if (!form.ach_bank_name?.trim()) missing.push("Bank name")
  }
  if (!form.batch_size?.trim() || parseInt(form.batch_size) <= 0) missing.push("Batch size")
  if (!form.batch_amount?.trim() || parseFloat(form.batch_amount) <= 0) missing.push("Batch amount")
  return { ok: missing.length === 0, missing }
}

export function deriveAssignmentDisplayStatus(a: Assignment): string {
  if (!a.notified_at) return "GENERATED"
  if (!a.confirmed) return "NOTIFIED"
  if (a.confirmed && !a.purchase_screenshot_url) return "ASSIGNED"
  if (a.purchase_screenshot_url && !a.purchase_screenshot_verified) return "PENDING_PURCHASE"
  if (a.purchase_screenshot_verified && !a.refund_sent) return "REFUND_FAILED"
  if (a.purchase_screenshot_verified && a.refund_sent && !a.proof_screenshot_url) return "PURCHASE_VERIFIED"
  if (a.proof_screenshot_url && !a.human_verified_screenshot) return "PENDING_REVIEW"
  if (a.human_verified_screenshot && a.payment_sent) return "COMPLETED"
  if (a.human_verified_screenshot && !a.payment_sent) return "BATCH_PAY_FAILED"
  return "UNKNOWN"
}

export const STATUS_COLORS: Record<string, string> = {
  GENERATED: "bg-zinc-700 text-zinc-300",
  NOTIFIED: "bg-blue-950 text-blue-300",
  ASSIGNED: "bg-indigo-950 text-indigo-300",
  PENDING_PURCHASE: "bg-yellow-950 text-yellow-300",
  PURCHASE_VERIFIED: "bg-emerald-950 text-emerald-300",
  REFUND_FAILED: "bg-red-950 text-red-300",
  PENDING_REVIEW: "bg-amber-950 text-amber-300",
  COMPLETED: "bg-green-950 text-green-300",
  BATCH_PAY_FAILED: "bg-rose-950 text-rose-300",
  UNKNOWN: "bg-zinc-800 text-zinc-400",
}
