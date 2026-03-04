"use client"

import React, { useEffect, useState, useCallback } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useRealtimeRefresh } from "@/lib/use-realtime"
import { friendlyError } from "@/lib/errors"
import type { Reviewer, Country, PaymentMethod } from "@/lib/types"
import { COUNTRIES, COUNTRY_LANGUAGE, COUNTRY_CURRENCY, LANGUAGES, COUNTRY_FLAG, isReviewerActivatable } from "@/lib/types"
import type { BookLanguage } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Plus, Search, ToggleLeft, ToggleRight } from "lucide-react"

export default function ReviewersPage() {
  const router = useRouter()
  const [reviewers, setReviewers] = useState<Reviewer[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const showToast = (msg: string, ok = true) => { setToast({ msg, ok }); setTimeout(() => setToast(null), ok ? 4000 : 6000) }
  const [form, setForm] = useState({
    name: "", surname: "", email: "", telegram_user_id: "", amazon_user_id: "",
    country: "Germany" as Country, language: "German" as BookLanguage, phone_number: "", notes: "",
    payment_method: "SEPA" as PaymentMethod,
    sepa_iban: "", sepa_bic_swift: "", sepa_bank_name: "", sepa_bank_country: "",
    ach_account_number: "", ach_routing_number: "", ach_account_type: "checking",
    ach_bank_name: "", full_address: "",
    batch_size: "3", batch_amount: "15",
  })

  const loadReviewers = useCallback(async () => {
    const { data } = await supabase
      .from("reviewers")
      .select("*")
      .order("created_at", { ascending: false })
    setReviewers(data || [])
    setLoading(false)
  }, [])

  useEffect(() => { loadReviewers() }, [loadReviewers])

  // Live updates: re-fetch when reviewers change
  useRealtimeRefresh(["reviewers"], loadReviewers)

  // null-or-empty: converts '', null, undefined to null; leaves numbers and non-empty strings as-is
  const noe = (v: any): any => (v !== null && v !== undefined && String(v).trim() !== '') ? v : null

  const handleAdd = async () => {
    try {
      setFormError(null)
      const country = form.country
      const { error } = await supabase.from("reviewers").insert({
        reviewer_id: crypto.randomUUID(),
        name: form.name,
        surname: form.surname,
        email: noe(form.email),
        telegram_user_id: noe(form.telegram_user_id),
        amazon_user_id: noe(form.amazon_user_id),
        language: form.language,
        country: country,
        phone_number: form.phone_number,
        notes: form.notes,
        payment_method: form.payment_method,
        payment_details: form.payment_method === "SEPA" ? form.sepa_iban : `${form.ach_routing_number}:${form.ach_account_number}`,
        sepa_iban: form.sepa_iban,
        sepa_bic_swift: form.sepa_bic_swift,
        sepa_bank_name: form.sepa_bank_name,
        sepa_bank_country: form.sepa_bank_country,
        ach_account_number: form.ach_account_number,
        ach_routing_number: form.ach_routing_number,
        ach_account_type: form.ach_account_type,
        ach_bank_name: form.ach_bank_name,
        full_address: form.full_address,
        batch_size: parseInt(form.batch_size) || 3,
        batch_amount: parseFloat(form.batch_amount) || 15,
        status: "inactive",
      })
      if (error) {
        const errMsg = friendlyError(error)
        setFormError(errMsg)
        showToast(errMsg, false)
        return
      }
      setAddOpen(false)
      setFormError(null)
      resetForm()
      showToast("Reviewer added successfully")
      loadReviewers()
    } catch (err: any) {
      const errMsg = friendlyError(err)
      setFormError(errMsg)
      showToast(errMsg, false)
    }
  }

  const resetForm = () => {
    setForm({
      name: "", surname: "", email: "", telegram_user_id: "", amazon_user_id: "",
      country: "Germany", language: "German", phone_number: "", notes: "",
      payment_method: "SEPA",
      sepa_iban: "", sepa_bic_swift: "", sepa_bank_name: "", sepa_bank_country: "",
      ach_account_number: "", ach_routing_number: "", ach_account_type: "checking",
      ach_bank_name: "", full_address: "",
      batch_size: "3", batch_amount: "15",
    })
  }

  const handleToggleStatus = async (r: Reviewer, e: React.MouseEvent) => {
    e.stopPropagation()
    const newStatus = r.status === "active" ? "inactive" : "active"
    if (newStatus === "active") {
      // Validate all required fields before activating
      const check = isReviewerActivatable({
        name: r.name || "", surname: r.surname || "", telegram_user_id: String(r.telegram_user_id || ""),
        country: r.country || "", language: r.language || "",
        phone_number: r.phone_number || "", email: r.email || "",
        payment_method: r.payment_method || "",
        sepa_iban: r.sepa_iban || "", sepa_bic_swift: r.sepa_bic_swift || "",
        sepa_bank_name: r.sepa_bank_name || "", sepa_bank_country: r.sepa_bank_country || "",
        ach_account_number: r.ach_account_number || "", ach_routing_number: r.ach_routing_number || "",
        ach_bank_name: r.ach_bank_name || "",
        batch_size: String(r.batch_size || ""), batch_amount: String(r.batch_amount || ""),
      })
      if (!check.ok) {
        showToast(`Cannot activate: missing ${check.missing.join(", ")}`, false)
        return
      }
    }
    setTogglingId(r.id)
    await supabase.from("reviewers").update({ status: newStatus }).eq("id", r.id)
    setTogglingId(null)
    loadReviewers()
  }

  const filtered = reviewers.filter((r) => {
    const q = search.toLowerCase()
    return !q || r.name?.toLowerCase().includes(q) || r.surname?.toLowerCase().includes(q) || r.email?.toLowerCase().includes(q)
  })

  const grouped: Record<string, Reviewer[]> = {}
  for (const r of filtered) {
    const c = r.country || r.language || "Other"
    if (!grouped[c]) grouped[c] = []
    grouped[c].push(r)
  }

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
        <div className={`fixed top-4 right-4 z-50 rounded-lg px-5 py-4 text-sm font-semibold shadow-xl max-w-md ${toast.ok ? "bg-green-950 text-green-200 border border-green-800" : "bg-red-900 text-red-100 border-2 border-red-500 animate-pulse"}`}>
          {!toast.ok && <span className="mr-2">⚠️</span>}{toast.msg}
        </div>
      )}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Reviewers</h1>
          <p className="mt-1 text-muted-foreground">{reviewers.length} total reviewers</p>
        </div>
        <Button onClick={() => setAddOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> Add Reviewer
        </Button>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input placeholder="Search by name or email..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
      </div>

      {/* Grouped tables */}
      {Object.entries(grouped).map(([country, revs]) => (
        <div key={country} className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">{COUNTRY_FLAG[country as keyof typeof COUNTRY_FLAG] || ""} {country} ({revs.length})</h3>
          <Table className="table-fixed w-full">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[18%]">Name</TableHead>
                <TableHead className="w-[18%]">Email</TableHead>
                <TableHead className="w-[10%]">Language</TableHead>
                <TableHead className="w-[8%]">Status</TableHead>
                <TableHead className="w-[12%]">Batch</TableHead>
                <TableHead className="w-[18%]">Notes</TableHead>
                <TableHead className="w-[10%]">Added</TableHead>
                <TableHead className="w-10"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {revs.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => router.push(`/reviewers/${r.id}`)}>
                  <TableCell>
                    <div className="font-medium">{r.name} {r.surname || ""}</div>
                  </TableCell>
                  <TableCell className="text-sm">{r.email || "-"}</TableCell>
                  <TableCell className="text-sm">{r.language}</TableCell>
                  <TableCell>
                    <Badge variant={r.status === "active" ? "default" : "secondary"}>
                      {r.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm">{r.batch_size} / {COUNTRY_CURRENCY[r.country as keyof typeof COUNTRY_CURRENCY] || "EUR"} {r.batch_amount}</TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-[150px] truncate">{r.notes || "-"}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {r.created_at ? new Date(r.created_at).toLocaleDateString() : "-"}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost" size="icon"
                      disabled={togglingId === r.id}
                      onClick={(e) => handleToggleStatus(r, e)}
                      title={r.status === "active" ? "Deactivate" : "Activate"}
                    >
                      {r.status === "active"
                        ? <ToggleRight className="h-4 w-4 text-green-400" />
                        : <ToggleLeft className="h-4 w-4 text-muted-foreground" />}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ))}

      {filtered.length === 0 && (
        <Card><CardContent className="py-8 text-center text-muted-foreground">No reviewers found</CardContent></Card>
      )}

      {/* Add Reviewer Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Add Reviewer</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Name</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="space-y-2"><Label>Surname</Label><Input value={form.surname} onChange={(e) => setForm({ ...form, surname: e.target.value })} /></div>
            </div>
            <div className="space-y-2"><Label>Email</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Telegram User ID</Label><Input value={form.telegram_user_id} onChange={(e) => setForm({ ...form, telegram_user_id: e.target.value })} /></div>
              <div className="space-y-2"><Label>Amazon User ID</Label><Input value={form.amazon_user_id} onChange={(e) => setForm({ ...form, amazon_user_id: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Country</Label>
                <Select value={form.country} onValueChange={(v) => {
                  const c = v as Country
                  setForm({ ...form, country: c, language: COUNTRY_LANGUAGE[c] })
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2"><Label>Phone</Label><Input value={form.phone_number} onChange={(e) => setForm({ ...form, phone_number: e.target.value })} /></div>
            </div>

            <div className="space-y-2">
              <Label>Language</Label>
              <Select value={form.language} onValueChange={(v) => setForm({ ...form, language: v as BookLanguage })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LANGUAGES.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Payment Method</Label>
              <Select value={form.payment_method} onValueChange={(v) => setForm({ ...form, payment_method: v as PaymentMethod })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="SEPA">SEPA (EUR - Bank Transfer)</SelectItem>
                  <SelectItem value="ACH">ACH (USD - US Bank Transfer)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Conditional bank fields */}
            {form.payment_method === "SEPA" ? (
              <div className="space-y-3 rounded-lg border p-4">
                <p className="text-xs font-semibold text-muted-foreground">SEPA DETAILS</p>
                <div className="space-y-2"><Label>IBAN</Label><Input value={form.sepa_iban} onChange={(e) => setForm({ ...form, sepa_iban: e.target.value })} placeholder="DE89370400440532013000" /></div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>BIC/SWIFT</Label><Input value={form.sepa_bic_swift} onChange={(e) => setForm({ ...form, sepa_bic_swift: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Bank Name</Label><Input value={form.sepa_bank_name} onChange={(e) => setForm({ ...form, sepa_bank_name: e.target.value })} /></div>
                </div>
                <div className="space-y-2"><Label>Bank Country</Label><Input value={form.sepa_bank_country} onChange={(e) => setForm({ ...form, sepa_bank_country: e.target.value })} /></div>
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border p-4">
                <p className="text-xs font-semibold text-muted-foreground">ACH DETAILS</p>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>Routing Number</Label><Input value={form.ach_routing_number} onChange={(e) => setForm({ ...form, ach_routing_number: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Account Number</Label><Input value={form.ach_account_number} onChange={(e) => setForm({ ...form, ach_account_number: e.target.value })} /></div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>Bank Name</Label><Input value={form.ach_bank_name} onChange={(e) => setForm({ ...form, ach_bank_name: e.target.value })} /></div>
                  <div className="space-y-2">
                    <Label>Account Type</Label>
                    <Select value={form.ach_account_type} onValueChange={(v) => setForm({ ...form, ach_account_type: v })}>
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

            <div className="space-y-2"><Label>Full Address</Label><Textarea rows={2} value={form.full_address} onChange={(e) => setForm({ ...form, full_address: e.target.value })} /></div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>Batch Size</Label><Input type="number" min="0" onWheel={(e) => e.currentTarget.blur()} value={form.batch_size} onChange={(e) => setForm({ ...form, batch_size: e.target.value })} /></div>
              <div className="space-y-2"><Label>Batch Amount</Label><Input type="number" min="0" step="0.01" onWheel={(e) => e.currentTarget.blur()} value={form.batch_amount} onChange={(e) => setForm({ ...form, batch_amount: e.target.value })} /></div>
            </div>

            <div className="space-y-2"><Label>Notes</Label><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>

            {/* Inline error banner */}
            {formError && (
              <div className="rounded-lg border-2 border-red-500 bg-red-900/80 px-4 py-3 text-sm font-semibold text-red-100">
                <span className="mr-2">⚠️</span>{formError}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={handleAdd} disabled={!form.name}>Add Reviewer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
