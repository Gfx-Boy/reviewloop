"use client"

import { useEffect, useState, useCallback } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useRealtimeRefresh } from "@/lib/use-realtime"
import { friendlyError } from "@/lib/errors"
import type { Book, Country } from "@/lib/types"
import { COUNTRIES, COUNTRY_LANGUAGE, COUNTRY_CURRENCY, COUNTRY_FLAG, buildProductUrl } from "@/lib/types"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Plus, Trash2, Circle } from "lucide-react"

const toastStyle = (ok: boolean) => `fixed top-4 right-4 z-50 rounded-lg px-4 py-3 text-sm font-medium shadow-lg ${ok ? "bg-green-950 text-green-200 border border-green-800" : "bg-red-950 text-red-200 border border-red-800"}`

interface BookWithCounts extends Book {
  pendingPurchase: number
  pendingReview: number
  completedCount: number
  totalAssignments: number
}

export default function BooksPage() {
  const router = useRouter()
  const [books, setBooks] = useState<BookWithCounts[]>([])
  const [loading, setLoading] = useState(true)
  const [addOpen, setAddOpen] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [form, setForm] = useState({
    asin: "", title: "", subtitle: "", description: "", price: "",
    country: "Germany" as Country, nb_reviewers_needed: "5",
  })
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null)
  const showToast = (msg: string, ok = true) => { setToast({ msg, ok }); setTimeout(() => setToast(null), 4000) }

  const loadBooks = useCallback(async () => {
    const { data: booksData, error: booksError } = await supabase
      .from("books")
      .select("*")
      .order("created_at", { ascending: false })

    if (booksError) {
      console.error("Failed to load books:", booksError)
      showToast("Failed to load books: " + booksError.message, false)
      setLoading(false)
      return
    }

    const books = booksData || []

    const { data: assignments } = await supabase
      .from("assignments")
      .select("book_id, purchase_screenshot_url, purchase_screenshot_verified, proof_screenshot_url, human_verified_screenshot, payment_sent")

    const assignMap = new Map<string, { pendingPurchase: number; pendingReview: number; completedCount: number; totalAssignments: number }>()
    for (const a of assignments || []) {
      if (!assignMap.has(a.book_id)) assignMap.set(a.book_id, { pendingPurchase: 0, pendingReview: 0, completedCount: 0, totalAssignments: 0 })
      const m = assignMap.get(a.book_id)!
      m.totalAssignments++
      if (a.purchase_screenshot_url && !a.purchase_screenshot_verified) m.pendingPurchase++
      if (a.proof_screenshot_url && !a.human_verified_screenshot) m.pendingReview++
      if (a.human_verified_screenshot && a.payment_sent) m.completedCount++
    }

    const enriched: BookWithCounts[] = books.map((b) => ({
      ...b,
      ...assignMap.get(b.asin) || { pendingPurchase: 0, pendingReview: 0, completedCount: 0, totalAssignments: 0 },
    }))

    setBooks(enriched)
    setLoading(false)
  }, [])

  useEffect(() => { loadBooks() }, [loadBooks])

  // Live updates: re-fetch when books or assignments change
  useRealtimeRefresh(["books", "assignments"], loadBooks)

  const wipBooks = books.filter((b) => b.actions !== "completed")
  const completedBooksArr = books.filter((b) => b.actions === "completed")

  const groupByCountry = (list: BookWithCounts[]) => {
    const groups: Record<string, BookWithCounts[]> = {}
    for (const b of list) {
      const c = b.country || b.language || "Other"
      if (!groups[c]) groups[c] = []
      groups[c].push(b)
    }
    return groups
  }

  const autoUrl = form.asin ? buildProductUrl(form.country, form.asin) : ""
  const formCurrency = COUNTRY_CURRENCY[form.country] || "EUR"

  const handleAdd = async () => {
    const country = form.country as Country
    const { error } = await supabase.from("books").insert({
      asin: form.asin,
      title: form.title,
      subtitle: form.subtitle,
      description: form.description,
      product_url: buildProductUrl(country, form.asin),
      price: parseFloat(form.price) || 0,
      language: COUNTRY_LANGUAGE[country],
      country: country,
      nb_reviewers_needed: parseInt(form.nb_reviewers_needed) || 5,
      actions: "awaiting_instructions",
      reviews_generated: false,
      reviewers_notified: false,
      all_reviews_verified: false,
      all_payment_sent: false,
    })
    if (error) {
      showToast(friendlyError(error), false)
      return
    }
    setAddOpen(false)
    setForm({ asin: "", title: "", subtitle: "", description: "", price: "", country: "Germany", nb_reviewers_needed: "5" })
    showToast("Book added successfully")
    loadBooks()
  }

  const handleDeleteSelected = async () => {
    if (selected.size === 0) return
    if (!confirm(`Delete ${selected.size} book(s)? This cannot be undone.`)) return
    const ids = Array.from(selected)
    const { error } = await supabase.from("books").delete().in("id", ids)
    if (error) { showToast("Failed to delete: " + error.message, false); return }
    setSelected(new Set())
    showToast(`${ids.length} book(s) deleted`)
    loadBooks()
  }

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const renderBookTable = (list: BookWithCounts[]) => {
    const groups = groupByCountry(list)
    return Object.entries(groups).map(([country, bks]) => (
      <div key={country} className="space-y-2">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">{COUNTRY_FLAG[country as keyof typeof COUNTRY_FLAG] || ""} {country}</h3>
        <Table className="table-fixed w-full">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10"></TableHead>
              <TableHead className="w-[38%]">Title</TableHead>
              <TableHead className="w-[12%]">ASIN</TableHead>
              <TableHead className="w-[8%] text-center">Generated</TableHead>
              <TableHead className="w-[8%] text-center">Notified</TableHead>
              <TableHead className="w-[8%] text-center">Purchases</TableHead>
              <TableHead className="w-[8%] text-center">Reviews</TableHead>
              <TableHead className="w-[8%] text-center">Completed</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bks.map((book) => (
              <TableRow
                key={book.id}
                className="cursor-pointer"
                onClick={() => router.push(`/books/${book.id}`)}
              >
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={selected.has(book.id)}
                    onCheckedChange={() => toggleSelect(book.id)}
                  />
                </TableCell>
                <TableCell>
                  <div>
                    <div className="font-medium">{book.title}</div>
                    {book.subtitle && <div className="text-xs text-muted-foreground">{book.subtitle}</div>}
                  </div>
                </TableCell>
                <TableCell className="font-mono text-xs">{book.asin}</TableCell>
                <TableCell className="text-center">
                  <Circle className={`inline h-3 w-3 ${book.reviews_generated ? "fill-green-400 text-green-400" : "fill-zinc-600 text-zinc-600"}`} />
                </TableCell>
                <TableCell className="text-center">
                  <Circle className={`inline h-3 w-3 ${book.reviewers_notified ? "fill-green-400 text-green-400" : "fill-zinc-600 text-zinc-600"}`} />
                </TableCell>
                <TableCell className="text-center">
                  {book.pendingPurchase > 0 ? (
                    <Badge variant="secondary" className="bg-yellow-950 text-yellow-300">{book.pendingPurchase}</Badge>
                  ) : <span className="text-muted-foreground">0</span>}
                </TableCell>
                <TableCell className="text-center">
                  {book.pendingReview > 0 ? (
                    <Badge variant="secondary" className="bg-amber-950 text-amber-300">{book.pendingReview}</Badge>
                  ) : <span className="text-muted-foreground">0</span>}
                </TableCell>
                <TableCell className="text-center">
                  <span className="text-sm">{book.completedCount}/{book.nb_reviewers_needed || 0}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    ))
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
      {toast && <div className={toastStyle(toast.ok)}>{toast.msg}</div>}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Books</h1>
          <p className="mt-1 text-muted-foreground">{books.length} total books</p>
        </div>
        <div className="flex gap-2">
          {selected.size > 0 && (
            <Button variant="destructive" size="sm" onClick={handleDeleteSelected}>
              <Trash2 className="mr-1 h-4 w-4" /> Remove ({selected.size})
            </Button>
          )}
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="mr-1 h-4 w-4" /> Add Book
          </Button>
        </div>
      </div>

      <Tabs defaultValue="wip">
        <TabsList>
          <TabsTrigger value="wip">Work in Progress ({wipBooks.length})</TabsTrigger>
          <TabsTrigger value="completed">Completed ({completedBooksArr.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="wip" className="space-y-6 mt-4">
          {wipBooks.length === 0 ? (
            <Card><CardContent className="py-8 text-center text-muted-foreground">No books in progress</CardContent></Card>
          ) : renderBookTable(wipBooks)}
        </TabsContent>

        <TabsContent value="completed" className="space-y-6 mt-4">
          {completedBooksArr.length === 0 ? (
            <Card><CardContent className="py-8 text-center text-muted-foreground">No completed books</CardContent></Card>
          ) : renderBookTable(completedBooksArr)}
        </TabsContent>
      </Tabs>

      {/* Add Book Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add New Book</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Country</Label>
              <Select value={form.country} onValueChange={(v) => setForm({ ...form, country: v as Country })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>ASIN</Label>
                <Input value={form.asin} onChange={(e) => setForm({ ...form, asin: e.target.value })} placeholder="B0XXXXXXXX" />
              </div>
              <div className="space-y-2">
                <Label>Price ({formCurrency})</Label>
                <Input type="number" step="0.01" min="0" onWheel={(e) => e.currentTarget.blur()} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="12.99" />
              </div>
            </div>
            {autoUrl && (
              <div className="rounded border border-dashed border-muted-foreground/30 px-3 py-2 text-xs text-muted-foreground">
                Auto URL: <span className="font-mono">{autoUrl}</span>
              </div>
            )}
            <div className="space-y-2">
              <Label>Title</Label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Subtitle</Label>
              <Input value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Number of reviewers needed</Label>
              <Input type="number" min="1" onWheel={(e) => e.currentTarget.blur()} value={form.nb_reviewers_needed} onChange={(e) => setForm({ ...form, nb_reviewers_needed: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button onClick={handleAdd} disabled={!form.asin || !form.title || !form.price || parseFloat(form.price) <= 0 || !form.nb_reviewers_needed || parseInt(form.nb_reviewers_needed) <= 0 || (!form.subtitle.trim() && !form.description.trim())}>Add Book</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
