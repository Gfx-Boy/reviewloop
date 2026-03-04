"use client"

import React, { useEffect, useState, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useRealtimeRefresh } from "@/lib/use-realtime"
import { backendPost } from "@/lib/backend"
import { friendlyError, friendlyBackendError } from "@/lib/errors"
import type { Book, Assignment, Reviewer, GeneratedReview } from "@/lib/types"
import { deriveAssignmentDisplayStatus, STATUS_COLORS, COUNTRY_CURRENCY, COUNTRIES, LANGUAGES } from "@/lib/types"
import type { BookLanguage, Country } from "@/lib/types"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ArrowLeft, Edit, CheckCircle, ExternalLink, ChevronDown, ChevronUp, Sparkles, Bell, RefreshCw, DollarSign, RotateCcw, UserX } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

interface AssignmentRow extends Assignment {
  reviewer?: Reviewer
  review?: GeneratedReview
}

export default function BookDetailPage() {
  const params = useParams()
  const router = useRouter()
  const bookId = params.id as string

  const [book, setBook] = useState<Book | null>(null)
  const [assignments, setAssignments] = useState<AssignmentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState({ title: "", subtitle: "", description: "", product_url: "", price: "", nb_reviewers_needed: "", asin: "", country: "", language: "" })
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set())
  const [editReviewOpen, setEditReviewOpen] = useState(false)
  const [editReviewForm, setEditReviewForm] = useState({ id: "", review_title: "", review_text: "" })

  const showToast = (msg: string, ok = true) => {
    setToast({ msg, ok })
    setTimeout(() => setToast(null), 4000)
  }

  const loadData = useCallback(async () => {
    const { data: bookData } = await supabase.from("books").select("*").eq("id", bookId).single()
    if (!bookData) { setLoading(false); return }
    setBook(bookData)
    setEditForm({
      title: bookData.title, subtitle: bookData.subtitle || "",
      description: bookData.description || "", product_url: bookData.product_url || "",
      price: String(bookData.price || ""), nb_reviewers_needed: String(bookData.nb_reviewers_needed || ""),
      asin: bookData.asin || "", country: bookData.country || "", language: bookData.language || "",
    })

    const { data: assignData } = await supabase
      .from("assignments").select("*").eq("book_id", bookData.asin).order("created_at", { ascending: true })

    if (!assignData) { setLoading(false); return }

    const reviewerIds = [...new Set(assignData.map((a) => a.reviewer_id).filter(Boolean))]
    const generationIds = [...new Set(assignData.map((a) => a.generation_id).filter(Boolean))]

    const [revRes, genRes] = await Promise.all([
      reviewerIds.length > 0 ? supabase.from("reviewers").select("*").in("id", reviewerIds) : { data: [] },
      generationIds.length > 0 ? supabase.from("generated_reviews").select("*").in("generation_id", generationIds) : { data: [] },
    ])

    const reviewerMap = new Map((revRes.data || []).map((r: any) => [r.id, r]))
    const reviewMap = new Map((genRes.data || []).map((g: any) => [g.generation_id, g]))
    setAssignments(assignData.map((a) => ({ ...a, reviewer: reviewerMap.get(a.reviewer_id), review: reviewMap.get(a.generation_id) })))
    setLoading(false)
  }, [bookId])

  useEffect(() => { loadData() }, [loadData])

  // Live updates: re-fetch when book, assignments, or reviews change
  useRealtimeRefresh(["books", "assignments", "generated_reviews"], loadData)

  const handleGenerateReviews = async () => {
    if (!book) return
    setActionLoading("generate")
    const res = await backendPost(`/api/books/${book.asin}/generate-reviews`)
    setActionLoading(null)
    if (res.success) { showToast("Review generation started - this may take a minute"); loadData() }
    else showToast(friendlyBackendError(res), false)
  }

  const handleReGenerateReviews = async () => {
    if (!book) return
    setActionLoading("regenerate")
    await supabase.from("books").update({ reviews_generated: false }).eq("id", bookId)
    const res = await backendPost(`/api/books/${book.asin}/generate-reviews`)
    setActionLoading(null)
    if (res.success) { showToast("Re-generating reviews - this may take a minute"); loadData() }
    else showToast(friendlyBackendError(res), false)
  }

  const handleNotifyReviewers = async () => {
    if (!book) return
    setActionLoading("notify")
    const res = await backendPost(`/api/books/${book.asin}/notify`)
    setActionLoading(null)
    if (res.success) { showToast("Reviewers are being notified via Telegram"); loadData() }
    else showToast(friendlyBackendError(res), false)
  }

  const handleReNotifyReviewers = async () => {
    if (!book) return
    setActionLoading("renotify")
    await supabase.from("books").update({ reviewers_notified: false }).eq("id", bookId)
    const res = await backendPost(`/api/books/${book.asin}/notify`)
    setActionLoading(null)
    if (res.success) { showToast("Re-notifying reviewers via Telegram"); loadData() }
    else showToast(friendlyBackendError(res), false)
  }

  const handleApprovePurchase = async (assignment: AssignmentRow) => {
    setActionLoading(`purchase-${assignment.id}`)
    // Mark purchase verified in DB first
    await supabase.from("assignments").update({ purchase_screenshot_verified: true, send_refund: true }).eq("id", assignment.id)
    // Call backend to trigger refund + create payment record
    const res = await backendPost(`/api/assignments/${assignment.assignment_id}/send-refund`)
    setActionLoading(null)
    if (res.success) { showToast("Purchase approved - refund queued"); loadData() }
    else { showToast("Purchase approved (refund: " + friendlyBackendError(res) + ")", false); loadData() }
  }

  const handleApproveReview = async (assignment: AssignmentRow) => {
    setActionLoading(`review-${assignment.id}`)
    const res = await backendPost(`/api/assignments/${assignment.assignment_id}/verify`)
    setActionLoading(null)
    if (res.success) { showToast("Review approved - payment check queued"); loadData() }
    else {
      await supabase.from("assignments").update({ human_verified_screenshot: true, status: "Verified" }).eq("id", assignment.id)
      showToast("Review approved")
      loadData()
    }
  }

  const handleSendRefund = async (assignment: AssignmentRow) => {
    setActionLoading(`refund-${assignment.id}`)
    const res = await backendPost(`/api/assignments/${assignment.assignment_id}/send-refund`)
    setActionLoading(null)
    if (res.success) { showToast("Refund payment queued"); loadData() }
    else showToast(friendlyBackendError(res), false)
  }

  const handleEditBook = async () => {
    const updates: Record<string, any> = {
      title: editForm.title, subtitle: editForm.subtitle, description: editForm.description,
      product_url: editForm.product_url, price: parseFloat(editForm.price) || 0,
      nb_reviewers_needed: parseInt(editForm.nb_reviewers_needed) || 5,
    }
    if (editForm.asin && editForm.asin !== book?.asin) updates.asin = editForm.asin
    if (editForm.country) updates.country = editForm.country
    if (editForm.language) updates.language = editForm.language
    const { error } = await supabase.from("books").update(updates).eq("id", bookId)
    if (error) { showToast(friendlyError(error), false); return }
    setEditOpen(false)
    showToast("Book updated successfully")
    loadData()
  }

  const handleEditReview = async () => {
    await supabase.from("generated_reviews").update({
      review_title: editReviewForm.review_title, review_text: editReviewForm.review_text,
    }).eq("id", editReviewForm.id)
    setEditReviewOpen(false)
    loadData()
  }

  const toggleExpand = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setExpandedRows((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
  }

  const handleUnassign = async (a: AssignmentRow) => {
    if (!confirm(`Unassign ${a.reviewer?.name || "this reviewer"} from this assignment? The review slot will be freed.`)) return
    setActionLoading(`unassign-${a.id}`)
    // Delete the assignment row entirely (avoids DB constraint issues with null reviewer_id)
    await supabase.from("assignments").delete().eq("id", a.id)
    // Also mark the generated review as unassigned so it can be re-assigned
    if (a.generation_id) {
      await supabase.from("generated_reviews").update({ status: "Generated", reviewer_id: null }).eq("generation_id", a.generation_id)
    }
    setActionLoading(null)
    showToast("Reviewer unassigned — slot is now free")
    loadData()
  }

  if (loading) return (
    <div className="flex h-[50vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted-foreground border-t-foreground" />
    </div>
  )

  if (!book) return <div className="text-muted-foreground">Book not found</div>

  const currency = COUNTRY_CURRENCY[book.country as keyof typeof COUNTRY_CURRENCY] || "EUR"
  const canEdit = !book.reviewers_notified

  return (
    <div className="space-y-6">
      {toast && (
        <div className={`fixed top-4 right-4 z-50 rounded-lg px-4 py-3 text-sm font-medium shadow-lg ${toast.ok ? "bg-green-950 text-green-200 border border-green-800" : "bg-red-950 text-red-200 border border-red-800"}`}>
          {toast.msg}
        </div>
      )}

      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => router.push("/books")}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{book.title}</h1>
          {book.subtitle && <p className="text-muted-foreground">{book.subtitle}</p>}
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditOpen(true)} disabled={!canEdit}>
          <Edit className="mr-1 h-4 w-4" /> Edit
        </Button>
      </div>

      <Card>
        <CardContent className="grid grid-cols-2 gap-4 pt-6 md:grid-cols-4">
          <div><p className="text-xs text-muted-foreground">ASIN</p><p className="font-mono text-sm">{book.asin}</p></div>
          <div><p className="text-xs text-muted-foreground">Country</p><p className="text-sm">{book.country || book.language}</p></div>
          <div><p className="text-xs text-muted-foreground">Price</p><p className="text-sm">{currency} {book.price}</p></div>
          <div><p className="text-xs text-muted-foreground">Reviewers needed</p><p className="text-sm">{book.nb_reviewers_needed}</p></div>
          <div><p className="text-xs text-muted-foreground">Status</p><Badge variant="outline" className="mt-1">{book.actions}</Badge></div>
          <div>
            <p className="text-xs text-muted-foreground">Reviews generated</p>
            <Badge variant={book.reviews_generated ? "default" : "secondary"} className="mt-1">{book.reviews_generated ? "Yes" : "No"}</Badge>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Reviewers notified</p>
            <Badge variant={book.reviewers_notified ? "default" : "secondary"} className="mt-1">{book.reviewers_notified ? "Yes" : "No"}</Badge>
          </div>
          {book.product_url && (
            <div>
              <p className="text-xs text-muted-foreground">Product URL</p>
              <a href={book.product_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-sm hover:underline">
                Amazon <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Admin Actions</p>
          <div className="flex flex-wrap gap-2">
            {!book.reviews_generated ? (
              <Button size="sm" disabled={actionLoading === "generate"} onClick={handleGenerateReviews}>
                {actionLoading === "generate" ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <Sparkles className="mr-1 h-3 w-3" />}
                Generate Reviews
              </Button>
            ) : (
              <Button size="sm" variant="outline" disabled={actionLoading === "regenerate"} onClick={handleReGenerateReviews}>
                {actionLoading === "regenerate" ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <RotateCcw className="mr-1 h-3 w-3" />}
                Re-Generate Reviews
              </Button>
            )}
            {!book.reviewers_notified ? (
              <Button size="sm" disabled={!book.reviews_generated || actionLoading === "notify"} onClick={handleNotifyReviewers}>
                {actionLoading === "notify" ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <Bell className="mr-1 h-3 w-3" />}
                Notify Reviewers
              </Button>
            ) : (
              <Button size="sm" variant="outline" disabled={actionLoading === "renotify"} onClick={handleReNotifyReviewers}>
                {actionLoading === "renotify" ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <RotateCcw className="mr-1 h-3 w-3" />}
                Re-Notify Reviewers
              </Button>
            )}
          </div>
          {!book.reviews_generated && (
            <p className="mt-2 text-xs text-muted-foreground">Generate reviews first, then notify reviewers.</p>
          )}
          {book.reviews_generated && !book.reviewers_notified && (
            <p className="mt-2 text-xs text-muted-foreground">Reviews ready - click Notify to send Telegram messages to all active reviewers.</p>
          )}
          {book.reviews_generated && book.reviewers_notified && (
            <p className="mt-2 text-xs text-muted-foreground">All done. Use Re-Generate or Re-Notify to run them again if needed.</p>
          )}
        </CardContent>
      </Card>

      <Separator />

      <div>
        <h2 className="text-lg font-semibold mb-4">Assignments ({assignments.length})</h2>
        {assignments.length === 0 ? (
          <Card><CardContent className="py-8 text-center text-muted-foreground">No assignments yet</CardContent></Card>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reviewer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Purchase</TableHead>
                <TableHead>Refund</TableHead>
                <TableHead>Review</TableHead>
                <TableHead>Payment</TableHead>
                <TableHead className="w-10"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assignments.map((a) => {
                const status = deriveAssignmentDisplayStatus(a)
                const expanded = expandedRows.has(a.id)
                return (
                  <React.Fragment key={a.id}>
                    <TableRow
                      className={`cursor-pointer ${STATUS_COLORS[status] ? `${STATUS_COLORS[status]} border-b` : ""}`}
                      onClick={() => toggleExpand(a.id)}
                    >
                      <TableCell>
                        {a.reviewer_id ? (
                          <>
                            <div className="font-medium">{a.reviewer?.name || "-"} {a.reviewer?.surname || ""}</div>
                            <div className="text-xs text-muted-foreground">{a.reviewer_id.slice(0, 8)}</div>
                          </>
                        ) : (
                          <div className="text-sm italic text-muted-foreground">Unassigned</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={STATUS_COLORS[status]}>{status.replace(/_/g, " ")}</Badge>
                      </TableCell>
                      <TableCell>
                        {a.purchase_screenshot_url && !a.purchase_screenshot_verified && (
                          <Button variant="outline" size="sm" disabled={actionLoading === `purchase-${a.id}`} onClick={() => handleApprovePurchase(a)}>
                            {actionLoading === `purchase-${a.id}` ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <CheckCircle className="mr-1 h-3 w-3" />}
                            Approve
                          </Button>
                        )}
                        {a.purchase_screenshot_verified && <span className="text-xs text-green-400">Verified</span>}
                        {!a.purchase_screenshot_url && <span className="text-xs text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell>
                        {a.purchase_screenshot_verified && !a.refund_sent && (
                          <Button variant="outline" size="sm" disabled={actionLoading === `refund-${a.id}`} onClick={() => handleSendRefund(a)}>
                            {actionLoading === `refund-${a.id}` ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <DollarSign className="mr-1 h-3 w-3" />}
                            Send Refund
                          </Button>
                        )}
                        {a.refund_sent && <span className="text-xs text-blue-400">Sent</span>}
                        {!a.purchase_screenshot_verified && <span className="text-xs text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell>
                        {a.proof_screenshot_url && !a.human_verified_screenshot && (
                          <Button variant="outline" size="sm" disabled={actionLoading === `review-${a.id}`} onClick={() => handleApproveReview(a)}>
                            {actionLoading === `review-${a.id}` ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <CheckCircle className="mr-1 h-3 w-3" />}
                            Approve
                          </Button>
                        )}
                        {a.human_verified_screenshot && <span className="text-xs text-green-400">Verified</span>}
                        {!a.proof_screenshot_url && <span className="text-xs text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell>
                        {a.payment_sent ? <span className="text-xs text-green-400">Paid</span>
                          : a.refund_sent ? <span className="text-xs text-blue-400">Refund sent</span>
                            : <span className="text-xs text-muted-foreground">-</span>}
                      </TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" onClick={(e) => { e.stopPropagation(); toggleExpand(a.id) }}>
                          {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </Button>
                      </TableCell>
                    </TableRow>
                    {expanded && (
                      <TableRow>
                        <TableCell colSpan={7} className="bg-muted/30 p-4">
                          <div className="grid gap-4 md:grid-cols-2">
                            <div className="space-y-2">
                              <p className="text-xs font-medium text-muted-foreground">PURCHASE SCREENSHOT</p>
                              {a.purchase_screenshot_url
                                ? <a href={a.purchase_screenshot_url} target="_blank" rel="noopener noreferrer"><img src={a.purchase_screenshot_url} alt="Purchase" className="max-h-48 rounded border" /></a>
                                : <p className="text-xs text-muted-foreground">Not uploaded</p>}
                              <p className="text-xs font-medium text-muted-foreground mt-4">REVIEW SCREENSHOT</p>
                              {a.proof_screenshot_url
                                ? <a href={a.proof_screenshot_url} target="_blank" rel="noopener noreferrer"><img src={a.proof_screenshot_url} alt="Review" className="max-h-48 rounded border" /></a>
                                : <p className="text-xs text-muted-foreground">Not uploaded</p>}
                            </div>
                            <div className="space-y-2">
                              <div className="flex items-center justify-between">
                                <p className="text-xs font-medium text-muted-foreground">GENERATED REVIEW</p>
                                {a.review && (
                                  <Button variant="ghost" size="sm" onClick={() => { setEditReviewForm({ id: a.review!.id, review_title: a.review!.review_title, review_text: a.review!.review_text }); setEditReviewOpen(true) }}>
                                    <Edit className="h-3 w-3 mr-1" /> Edit
                                  </Button>
                                )}
                              </div>
                              {a.review
                                ? <div className="rounded border p-3 text-sm space-y-1"><p className="font-semibold">{a.review.review_title}</p><p className="text-xs text-muted-foreground">Rating: {a.review.rating}</p><p className="text-sm whitespace-pre-wrap">{a.review.review_text}</p></div>
                                : <p className="text-xs text-muted-foreground">No review generated</p>}
                              <Separator className="my-2" />
                              <div className="grid grid-cols-2 gap-2 text-xs">
                                <div><span className="text-muted-foreground">Confirmed: </span>{a.confirmed ? "Yes" : "No"}</div>
                                <div><span className="text-muted-foreground">Refund sent: </span>{a.refund_sent ? "Yes" : "No"}</div>
                                <div><span className="text-muted-foreground">Reminders: </span>{a.reminder_count}</div>
                                <div><span className="text-muted-foreground">Price: </span>{currency} {a.book_price}</div>
                              </div>
                              {a.reviewer_id && (
                                <div className="mt-3 pt-3 border-t">
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={actionLoading === `unassign-${a.id}`}
                                    onClick={(e) => { e.stopPropagation(); handleUnassign(a) }}
                                  >
                                    {actionLoading === `unassign-${a.id}` ? <RefreshCw className="h-3 w-3 mr-1 animate-spin" /> : <UserX className="h-3 w-3 mr-1" />}
                                    Unassign Reviewer
                                  </Button>
                                  <p className="text-xs text-muted-foreground mt-1">This will free the review slot and reset the assignment.</p>
                                </div>
                              )}
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </React.Fragment>
                )
              })}
            </TableBody>
          </Table>
        )}
      </div>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Book</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>ASIN</Label><Input value={editForm.asin} onChange={(e) => setEditForm({ ...editForm, asin: e.target.value })} placeholder="B0XXXXXXXXX" /></div>
              <div className="space-y-2">
                <Label>Country</Label>
                <Select value={editForm.country} onValueChange={(v) => setEditForm({ ...editForm, country: v })}>
                  <SelectTrigger><SelectValue placeholder="Select country" /></SelectTrigger>
                  <SelectContent>{COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2"><Label>Title</Label><Input value={editForm.title} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} /></div>
            <div className="space-y-2"><Label>Subtitle</Label><Input value={editForm.subtitle} onChange={(e) => setEditForm({ ...editForm, subtitle: e.target.value })} /></div>
            <div className="space-y-2"><Label>Product URL</Label><Input value={editForm.product_url} onChange={(e) => setEditForm({ ...editForm, product_url: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Price</Label><Input type="number" step="0.01" min="0" onWheel={(e) => e.currentTarget.blur()} value={editForm.price} onChange={(e) => setEditForm({ ...editForm, price: e.target.value })} /></div>
              <div className="space-y-2"><Label>Reviewers needed</Label><Input type="number" min="1" onWheel={(e) => e.currentTarget.blur()} value={editForm.nb_reviewers_needed} onChange={(e) => setEditForm({ ...editForm, nb_reviewers_needed: e.target.value })} /></div>
            </div>
            <div className="space-y-2"><Label>Description</Label><Textarea rows={3} value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button onClick={handleEditBook}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editReviewOpen} onOpenChange={setEditReviewOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Review</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label>Review Title</Label><Input value={editReviewForm.review_title} onChange={(e) => setEditReviewForm({ ...editReviewForm, review_title: e.target.value })} /></div>
            <div className="space-y-2"><Label>Review Text</Label><Textarea rows={6} value={editReviewForm.review_text} onChange={(e) => setEditReviewForm({ ...editReviewForm, review_text: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditReviewOpen(false)}>Cancel</Button>
            <Button onClick={handleEditReview}>Save Review</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

