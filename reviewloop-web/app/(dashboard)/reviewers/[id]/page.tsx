"use client"

import React, { useEffect, useState, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useRealtimeRefresh } from "@/lib/use-realtime"
import { friendlyError } from "@/lib/errors"
import { backendPatch } from "@/lib/backend"
import type { Reviewer, Assignment, Book, Country, PaymentMethod } from "@/lib/types"
import { COUNTRIES, COUNTRY_LANGUAGE, COUNTRY_CURRENCY, LANGUAGES, deriveAssignmentDisplayStatus, STATUS_COLORS, isReviewerActivatable } from "@/lib/types"
import type { BookLanguage } from "@/lib/types"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ArrowLeft, Edit } from "lucide-react"

interface AssignmentRow extends Assignment {
  book?: Book
}

export default function ReviewerDetailPage() {
  const params = useParams()
  const router = useRouter()
  const reviewerId = params.id as string

  const [reviewer, setReviewer] = useState<Reviewer | null>(null)
  const [assignments, setAssignments] = useState<AssignmentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [editOpen, setEditOpen] = useState(false)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const showToast = (msg: string, ok = true) => { setToast({ msg, ok }); setTimeout(() => setToast(null), 4000) }
  const [editForm, setEditForm] = useState({
    name: "", surname: "", email: "", telegram_user_id: "", amazon_user_id: "",
    country: "Germany" as Country, language: "German" as BookLanguage, phone_number: "", notes: "",
    payment_method: "SEPA" as PaymentMethod,
    sepa_iban: "", sepa_bic_swift: "", sepa_bank_name: "", sepa_bank_country: "",
    ach_account_number: "", ach_routing_number: "", ach_account_type: "checking",
    ach_bank_name: "", full_address: "",
    batch_size: "3", batch_amount: "15", status: "active" as "active" | "inactive",
  })

  const loadData = useCallback(async () => {
    const { data: rev } = await supabase.from("reviewers").select("*").eq("id", reviewerId).single()
    if (!rev) { setLoading(false); return }
    setReviewer(rev)
    setEditForm({
      name: rev.name || "", surname: rev.surname || "", email: rev.email || "",
      telegram_user_id: rev.telegram_user_id || "", amazon_user_id: rev.amazon_user_id || "",
      country: (rev.country || "Germany") as Country, language: (rev.language || "German") as BookLanguage, phone_number: rev.phone_number || "",
      notes: rev.notes || "", payment_method: (rev.payment_method || "SEPA") as PaymentMethod,
      sepa_iban: rev.sepa_iban || "", sepa_bic_swift: rev.sepa_bic_swift || "",
      sepa_bank_name: rev.sepa_bank_name || "", sepa_bank_country: rev.sepa_bank_country || "",
      ach_account_number: rev.ach_account_number || "", ach_routing_number: rev.ach_routing_number || "",
      ach_account_type: rev.ach_account_type || "checking", ach_bank_name: rev.ach_bank_name || "",
      full_address: rev.full_address || "", batch_size: String(rev.batch_size || 3),
      batch_amount: String(rev.batch_amount || 15), status: rev.status || "active",
    })

    const { data: assignData } = await supabase
      .from("assignments")
      .select("*")
      .eq("reviewer_id", rev.id)
      .order("created_at", { ascending: false })

    if (assignData && assignData.length > 0) {
      const bookIds = [...new Set(assignData.map((a) => a.book_id))]
      const { data: booksData } = await supabase.from("books").select("*").in("asin", bookIds)
      const bookMap = new Map((booksData || []).map((b) => [b.asin, b]))
      setAssignments(assignData.map((a) => ({ ...a, book: bookMap.get(a.book_id) })))
    } else {
      setAssignments([])
    }

    setLoading(false)
  }, [reviewerId])

  useEffect(() => { loadData() }, [loadData])

  // Live updates: re-fetch when reviewer or assignments change
  useRealtimeRefresh(["reviewers", "assignments", "payments"], loadData)

  // null-or-empty: converts '', null, undefined to null; leaves numbers and non-empty strings as-is
  const noe = (v: any): any => (v !== null && v !== undefined && String(v).trim() !== '') ? v : null

  const handleEdit = async () => {
    try {
      // Validate: cannot set status to active without all required fields
      if (editForm.status === "active") {
        const check = isReviewerActivatable(editForm)
        if (!check.ok) {
          showToast(`Cannot save as Active: missing ${check.missing.join(", ")}`, false)
          return
        }
      }
      const updatePayload: Record<string, any> = {
        name: editForm.name, surname: editForm.surname, email: noe(editForm.email),
        telegram_user_id: noe(editForm.telegram_user_id), amazon_user_id: noe(editForm.amazon_user_id),
        language: editForm.language, country: editForm.country,
        phone_number: editForm.phone_number, notes: editForm.notes,
        payment_method: editForm.payment_method,
        payment_details: editForm.payment_method === "SEPA" ? editForm.sepa_iban : `${editForm.ach_routing_number}:${editForm.ach_account_number}`,
        sepa_iban: editForm.sepa_iban, sepa_bic_swift: editForm.sepa_bic_swift,
        sepa_bank_name: editForm.sepa_bank_name, sepa_bank_country: editForm.sepa_bank_country,
        ach_account_number: editForm.ach_account_number, ach_routing_number: editForm.ach_routing_number,
        ach_account_type: editForm.ach_account_type, ach_bank_name: editForm.ach_bank_name,
        full_address: editForm.full_address,
        batch_size: parseInt(editForm.batch_size) || 3,
        batch_amount: parseFloat(editForm.batch_amount) || 15,
        status: editForm.status,
      }

      const res = await backendPatch(`/api/reviewers/${reviewer!.reviewer_id}`, updatePayload)
      if (!res.success) {
        showToast(res.error || "Update failed", false)
        return
      }
      setEditOpen(false)
      showToast("Reviewer updated successfully")
      loadData()
    } catch (err: any) {
      showToast(friendlyError(err), false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted-foreground border-t-foreground" />
      </div>
    )
  }

  if (!reviewer) return <div className="text-muted-foreground">Reviewer not found</div>

  const currency = COUNTRY_CURRENCY[reviewer.country as keyof typeof COUNTRY_CURRENCY] || "EUR"

  return (
    <div className="space-y-6">
      {toast && (
        <div className={`fixed top-4 right-4 z-50 rounded-lg px-4 py-3 text-sm font-medium shadow-lg ${toast.ok ? "bg-green-950 text-green-200 border border-green-800" : "bg-red-950 text-red-200 border border-red-800"}`}>
          {toast.msg}
        </div>
      )}
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => router.push("/reviewers")}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{reviewer.name} {reviewer.surname || ""}</h1>
          <p className="text-muted-foreground">{reviewer.country || reviewer.language} · {reviewer.email}</p>
        </div>
        <Badge variant={reviewer.status === "active" ? "default" : "secondary"}>{reviewer.status}</Badge>
        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
          <Edit className="mr-1 h-4 w-4" /> Edit
        </Button>
      </div>

      {/* Info cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm">Personal Info</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            <div><p className="text-xs text-muted-foreground">Name</p><p>{reviewer.name} {reviewer.surname}</p></div>
            <div><p className="text-xs text-muted-foreground">Email</p><p>{reviewer.email || "—"}</p></div>
            <div><p className="text-xs text-muted-foreground">Telegram ID</p><p className="font-mono text-xs">{reviewer.telegram_user_id || "—"}</p></div>
            <div><p className="text-xs text-muted-foreground">Amazon ID</p><p className="font-mono text-xs">{reviewer.amazon_user_id || "—"}</p></div>
            <div><p className="text-xs text-muted-foreground">Phone</p><p>{reviewer.phone_number || "—"}</p></div>
            <div><p className="text-xs text-muted-foreground">Batch</p><p>{reviewer.batch_size} reviews / {currency} {reviewer.batch_amount}</p></div>
            {reviewer.notes && (
              <div className="col-span-2"><p className="text-xs text-muted-foreground">Notes</p><p className="text-xs">{reviewer.notes}</p></div>
            )}
            {reviewer.full_address && (
              <div className="col-span-2"><p className="text-xs text-muted-foreground">Address</p><p className="text-xs">{reviewer.full_address}</p></div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">Banking Info ({reviewer.payment_method || "SEPA"})</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 text-sm">
            {(reviewer.payment_method || "SEPA") === "SEPA" ? (
              <>
                <div className="col-span-2"><p className="text-xs text-muted-foreground">IBAN</p><p className="font-mono text-xs">{reviewer.sepa_iban || reviewer.payment_details || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">BIC/SWIFT</p><p className="font-mono text-xs">{reviewer.sepa_bic_swift || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Bank Name</p><p>{reviewer.sepa_bank_name || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Bank Country</p><p>{reviewer.sepa_bank_country || "—"}</p></div>
              </>
            ) : (
              <>
                <div><p className="text-xs text-muted-foreground">Routing Number</p><p className="font-mono text-xs">{reviewer.ach_routing_number || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Account Number</p><p className="font-mono text-xs">{reviewer.ach_account_number || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Bank Name</p><p>{reviewer.ach_bank_name || "—"}</p></div>
                <div><p className="text-xs text-muted-foreground">Account Type</p><p className="capitalize">{reviewer.ach_account_type || "—"}</p></div>
              </>
            )}
            <div><p className="text-xs text-muted-foreground">Airwallex ID</p><p className="font-mono text-xs">{reviewer.airwallex_beneficiary_id || "—"}</p></div>
          </CardContent>
        </Card>
      </div>

      <Separator />

      {/* Assignments */}
      <div>
        <h2 className="text-lg font-semibold mb-4">Assignments ({assignments.length})</h2>
        {assignments.length === 0 ? (
          <Card><CardContent className="py-8 text-center text-muted-foreground">No assignments</CardContent></Card>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Book</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Purchase</TableHead>
                <TableHead>Review</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead>Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assignments.map((a) => {
                const status = deriveAssignmentDisplayStatus(a)
                return (
                  <TableRow key={a.id} className={STATUS_COLORS[status] || ""}>
                    <TableCell>
                      <div className="font-medium cursor-pointer hover:underline" onClick={() => router.push(`/books/${a.book?.id || ""}`)}>
                        {a.book?.title || a.book_id}
                      </div>
                      <div className="text-xs text-muted-foreground font-mono">{a.book?.asin}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={STATUS_COLORS[status]}>{status.replace(/_/g, " ")}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{a.purchase_screenshot_verified ? "Verified" : a.purchase_screenshot_url ? "Pending" : "-"}</TableCell>
                    <TableCell className="text-xs">{a.human_verified_screenshot ? "Verified" : a.proof_screenshot_url ? "Pending" : "-"}</TableCell>
                    <TableCell className="text-xs">{a.payment_sent ? "Sent" : a.refund_sent ? "Refund sent" : "-"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{a.created_at ? new Date(a.created_at).toLocaleDateString() : "-"}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </div>

      {/* Edit Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Reviewer</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Name</Label><Input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} /></div>
              <div className="space-y-2"><Label>Surname</Label><Input value={editForm.surname} onChange={(e) => setEditForm({ ...editForm, surname: e.target.value })} /></div>
            </div>
            <div className="space-y-2"><Label>Email</Label><Input value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Telegram ID</Label><Input value={editForm.telegram_user_id} onChange={(e) => setEditForm({ ...editForm, telegram_user_id: e.target.value })} /></div>
              <div className="space-y-2"><Label>Amazon ID</Label><Input value={editForm.amazon_user_id} onChange={(e) => setEditForm({ ...editForm, amazon_user_id: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Country</Label>
                <Select value={editForm.country} onValueChange={(v) => {
                  const c = v as Country
                  setEditForm({ ...editForm, country: c, language: COUNTRY_LANGUAGE[c] })
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2"><Label>Phone</Label><Input value={editForm.phone_number} onChange={(e) => setEditForm({ ...editForm, phone_number: e.target.value })} /></div>
            </div>
            <div className="space-y-2">
              <Label>Language</Label>
              <Select value={editForm.language} onValueChange={(v) => setEditForm({ ...editForm, language: v as BookLanguage })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              {(() => {
                const activatableCheck = isReviewerActivatable(editForm)
                return (
                  <>
                    <Select value={editForm.status} onValueChange={(v) => setEditForm({ ...editForm, status: v as "active" | "inactive" })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active" disabled={!activatableCheck.ok}>Active</SelectItem>
                        <SelectItem value="inactive">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                    {!activatableCheck.ok && (
                      <p className="text-xs text-amber-400 mt-1">Missing fields to activate: {activatableCheck.missing.join(", ")}</p>
                    )}
                  </>
                )
              })()}
            </div>

            <div className="space-y-2">
              <Label>Payment Method</Label>
              <Select value={editForm.payment_method} onValueChange={(v) => setEditForm({ ...editForm, payment_method: v as PaymentMethod })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="SEPA">SEPA (EUR - Bank Transfer)</SelectItem>
                  <SelectItem value="ACH">ACH (USD - US Bank Transfer)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {editForm.payment_method === "SEPA" ? (
              <div className="space-y-3 rounded-lg border p-4">
                <p className="text-xs font-semibold text-muted-foreground">SEPA DETAILS</p>
                <div className="space-y-2"><Label>IBAN</Label><Input value={editForm.sepa_iban} onChange={(e) => setEditForm({ ...editForm, sepa_iban: e.target.value })} /></div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>BIC/SWIFT</Label><Input value={editForm.sepa_bic_swift} onChange={(e) => setEditForm({ ...editForm, sepa_bic_swift: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Bank Name</Label><Input value={editForm.sepa_bank_name} onChange={(e) => setEditForm({ ...editForm, sepa_bank_name: e.target.value })} /></div>
                </div>
                <div className="space-y-2"><Label>Bank Country</Label><Input value={editForm.sepa_bank_country} onChange={(e) => setEditForm({ ...editForm, sepa_bank_country: e.target.value })} /></div>
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border p-4">
                <p className="text-xs font-semibold text-muted-foreground">ACH DETAILS</p>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>Routing Number</Label><Input value={editForm.ach_routing_number} onChange={(e) => setEditForm({ ...editForm, ach_routing_number: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Account Number</Label><Input value={editForm.ach_account_number} onChange={(e) => setEditForm({ ...editForm, ach_account_number: e.target.value })} /></div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>Bank Name</Label><Input value={editForm.ach_bank_name} onChange={(e) => setEditForm({ ...editForm, ach_bank_name: e.target.value })} /></div>
                  <div className="space-y-2">
                    <Label>Account Type</Label>
                    <Select value={editForm.ach_account_type} onValueChange={(v) => setEditForm({ ...editForm, ach_account_type: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="checking">Checking</SelectItem>
                        <SelectItem value="savings">Savings</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2"><Label>Full Address</Label><Textarea rows={2} value={editForm.full_address} onChange={(e) => setEditForm({ ...editForm, full_address: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Batch Size</Label><Input type="number" min="0" onWheel={(e) => e.currentTarget.blur()} value={editForm.batch_size} onChange={(e) => setEditForm({ ...editForm, batch_size: e.target.value })} /></div>
              <div className="space-y-2"><Label>Batch Amount</Label><Input type="number" min="0" step="0.01" onWheel={(e) => e.currentTarget.blur()} value={editForm.batch_amount} onChange={(e) => setEditForm({ ...editForm, batch_amount: e.target.value })} /></div>
            </div>
            <div className="space-y-2"><Label>Notes</Label><Textarea rows={2} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button onClick={handleEdit}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
