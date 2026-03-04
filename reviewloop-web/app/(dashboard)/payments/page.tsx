"use client"

import { useEffect, useState, useCallback } from "react"
import { supabase } from "@/lib/supabase"
import { useRealtimeRefresh } from "@/lib/use-realtime"
import { backendPost, backendPatch } from "@/lib/backend"
import { friendlyError, friendlyBackendError } from "@/lib/errors"
import type { Payment, Reviewer, Country } from "@/lib/types"
import { COUNTRY_CURRENCY } from "@/lib/types"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Plus, Search, CheckCircle, XCircle } from "lucide-react"

interface PaymentRow extends Payment {
  reviewer?: Reviewer
  book_title?: string
}

const STATUS_BADGE: Record<string, string> = {
  Pending: "bg-yellow-950 text-yellow-300",
  Processing: "bg-blue-950 text-blue-300",
  Completed: "bg-green-950 text-green-300",
  Failed: "bg-red-950 text-red-300",
}

export default function PaymentsPage() {
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [reviewers, setReviewers] = useState<Reviewer[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [manualForm, setManualForm] = useState({
    reviewer_id: "",
    amount: "",
  })

  const loadData = useCallback(async () => {
    const [paymentsRes, reviewersRes] = await Promise.all([
      supabase.from("payments").select("*").order("created_at", { ascending: false }),
      supabase.from("reviewers").select("*"),
    ])

    const allReviewers = reviewersRes.data || []
    setReviewers(allReviewers)

    const reviewerMap = new Map(allReviewers.map((r) => [r.reviewer_id, r]))
    const paymentsData = paymentsRes.data || []

    // Get book titles for assignment-linked payments
    const assignmentIds = paymentsData.filter((p) => p.assignment_id).map((p) => p.assignment_id!)
    let bookTitleMap = new Map<string, string>()
    if (assignmentIds.length > 0) {
      const { data: assignments } = await supabase.from("assignments").select("assignment_id, book_id").in("assignment_id", assignmentIds)
      if (assignments) {
        const bookIds = [...new Set(assignments.map((a) => a.book_id))]
        const { data: books } = await supabase.from("books").select("asin, title").in("asin", bookIds)
        const bookMap = new Map((books || []).map((b) => [b.asin, b.title]))
        for (const a of assignments) {
          bookTitleMap.set(a.assignment_id, bookMap.get(a.book_id) || "-")
        }
      }
    }

    const enriched: PaymentRow[] = paymentsData.map((p) => ({
      ...p,
      reviewer: reviewerMap.get(p.reviewer_id),
      book_title: p.assignment_id ? bookTitleMap.get(p.assignment_id) || "-" : undefined,
    }))

    setPayments(enriched)
    setLoading(false)
  }, [])

  useEffect(() => { loadData() }, [loadData])

  // Live updates: re-fetch when payments or assignments change
  useRealtimeRefresh(["payments", "assignments"], loadData)

  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok })
    setTimeout(() => setToast(null), 4000)
  }

  const handleMarkStatus = async (paymentId: string, status: "Completed" | "Failed") => {
    setActionLoading(`${status}-${paymentId}`)
    const res = await backendPatch(`/api/payments/${paymentId}/status`, { status })
    if (!res.success) {
      // Fallback to direct Supabase update
      await supabase.from("payments").update({ payment_status: status }).eq("id", paymentId)
    }
    setActionLoading(null)
    loadData()
  }

  const handleManualPayment = async () => {
    if (!manualForm.reviewer_id || !manualForm.amount) return
    const reviewer = reviewers.find((r) => r.reviewer_id === manualForm.reviewer_id)
    if (!reviewer) return

    const reviewerCountry = reviewer.country || reviewer.language
    const currency = reviewerCountry ? (COUNTRY_CURRENCY[reviewerCountry as Country] || "EUR") : "EUR"
    setActionLoading("manual")

    const res = await backendPost("/api/payments", {
      reviewer_id: manualForm.reviewer_id,
      amount: parseFloat(manualForm.amount),
      currency,
      reference: `ReviewLoop manual payment - ${reviewer.name} ${reviewer.surname || ""}`.trim(),
    })

    setActionLoading(null)

    if (res.success) {
      showToast(res.note || "Payment created and sent via Airwallex")
    } else {
      showToast(friendlyBackendError(res), false)
    }

    setManualOpen(false)
    setManualForm({ reviewer_id: "", amount: "" })
    loadData()
  }

  const activeReviewers = reviewers.filter((r) => r.status === "active")
  const selectedReviewer = reviewers.find((r) => r.reviewer_id === manualForm.reviewer_id)
  const currencySymbol = selectedReviewer
    ? COUNTRY_CURRENCY[(selectedReviewer.country || selectedReviewer.language) as Country] || "EUR"
    : "EUR"

  const getPaymentLabel = (p: PaymentRow) => {
    if (p.type_payment === "manual") return "Manual"
    if (p.type_payment === "batch") return "Batch Payment"
    return p.book_title || p.type_payment
  }

  const filtered = payments.filter((p) => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      p.reviewer?.name?.toLowerCase().includes(q) ||
      p.reviewer?.surname?.toLowerCase().includes(q) ||
      p.payment_id?.toLowerCase().includes(q) ||
      p.book_title?.toLowerCase().includes(q)
    )
  })

  if (loading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted-foreground border-t-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className={`fixed top-4 right-4 z-50 rounded-lg px-4 py-3 text-sm font-medium shadow-lg ${toast.ok ? "bg-green-950 text-green-200 border border-green-800" : "bg-red-950 text-red-200 border border-red-800"}`}>
          {toast.msg}
        </div>
      )}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Payments</h1>
          <p className="mt-1 text-muted-foreground">{payments.length} total payments</p>
        </div>
        <Button onClick={() => setManualOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> Manual Payment
        </Button>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input placeholder="Search by reviewer or ID..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-muted-foreground">No payments found</CardContent></Card>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Reviewer</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>ID</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="text-sm">
                  {p.created_at ? new Date(p.created_at).toLocaleString() : "-"}
                </TableCell>
                <TableCell>
                  <div className="text-sm font-medium">{getPaymentLabel(p)}</div>
                  {p.book_title && p.type_payment !== "manual" && (
                    <div className="text-xs text-muted-foreground">{p.book_title}</div>
                  )}
                </TableCell>
                <TableCell>
                  <div className="text-sm">{p.reviewer?.name} {p.reviewer?.surname || ""}</div>
                </TableCell>
                <TableCell className="text-right font-mono text-sm">
                  {p.currency} {p.total_amount?.toFixed(2)}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={STATUS_BADGE[p.payment_status] || ""}>
                    {p.payment_status}
                  </Badge>
                </TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground max-w-[160px] truncate" title={p.payment_id}>
                  {p.payment_id || "-"}
                </TableCell>
                <TableCell>
                  {(p.payment_status === "Pending" || p.payment_status === "Processing") && (
                    <div className="flex gap-1">
                      <Button
                        variant="outline" size="sm"
                        disabled={actionLoading !== null}
                        onClick={(e) => { e.stopPropagation(); handleMarkStatus(p.id, "Completed") }}
                      >
                        {actionLoading === `Completed-${p.id}` ? <span className="h-3 w-3 animate-spin rounded-full border border-current border-t-transparent" /> : <CheckCircle className="h-3 w-3 text-green-400" />}
                      </Button>
                      <Button
                        variant="outline" size="sm"
                        disabled={actionLoading !== null}
                        onClick={(e) => { e.stopPropagation(); handleMarkStatus(p.id, "Failed") }}
                      >
                        {actionLoading === `Failed-${p.id}` ? <span className="h-3 w-3 animate-spin rounded-full border border-current border-t-transparent" /> : <XCircle className="h-3 w-3 text-red-400" />}
                      </Button>
                    </div>
                  )}
                  {p.payment_status === "Completed" && <span className="text-xs text-green-400">Done</span>}
                  {p.payment_status === "Failed" && <span className="text-xs text-red-400">Failed</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/* Manual Payment Dialog */}
      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Manual Payment</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Reviewer</Label>
              <Select
                value={manualForm.reviewer_id}
                onValueChange={(v) => setManualForm({ ...manualForm, reviewer_id: v })}
              >
                <SelectTrigger><SelectValue placeholder="Select reviewer" /></SelectTrigger>
                <SelectContent>
                  {activeReviewers.map((r) => (
                    <SelectItem key={r.reviewer_id} value={r.reviewer_id}>
                      {r.name} {r.surname || ""}
                      {(r.country || r.language) && <span className="text-muted-foreground"> - {r.country || r.language}</span>}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {manualForm.reviewer_id && (
              <div className="space-y-2">
                <Label>Amount ({currencySymbol}) <span className="text-xs text-muted-foreground">— max {currencySymbol}50 per transaction</span></Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  max="50"
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder={`0.00 ${currencySymbol}`}
                  value={manualForm.amount}
                  onChange={(e) => setManualForm({ ...manualForm, amount: e.target.value })}
                />
                {manualForm.amount && parseFloat(manualForm.amount) > 50 && (
                  <p className="text-xs text-red-400">Amount cannot exceed {currencySymbol}50 per transaction.</p>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualOpen(false)}>Cancel</Button>
            <Button
              onClick={handleManualPayment}
              disabled={!manualForm.reviewer_id || !manualForm.amount || parseFloat(manualForm.amount) <= 0 || parseFloat(manualForm.amount) > 50 || actionLoading === "manual"}
            >
              {actionLoading === "manual" ? "Sending..." : "Create Payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
