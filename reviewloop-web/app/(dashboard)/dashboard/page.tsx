"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useRealtimeRefresh } from "@/lib/use-realtime"
import { COUNTRIES, COUNTRY_CURRENCY, type Country } from "@/lib/types"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import {
  BookOpen, Users, CreditCard, AlertCircle, CheckCircle2, Clock,
  TrendingUp, ArrowUpRight, Activity, Zap,
} from "lucide-react"

interface DashboardStats {
  totalBooks: number
  wipBooks: number
  completedBooks: number
  totalReviewers: number
  activeReviewers: number
  inactiveReviewers: number
  totalPayments: number
  pendingPayments: number
  completedPayments: number
  failedPayments: number
  totalPaid: number
  totalAssignments: number
  pendingPurchaseApprovals: number
  pendingReviewApprovals: number
  booksByCountry: Record<string, number>
  reviewersByCountry: Record<string, number>
  recentPayments: { id: number; reviewer_name: string; amount: number; currency: string; status: string; date: string; type: string }[]
  assignmentFunnel: { generated: number; notified: number; assigned: number; purchased: number; reviewed: number; completed: number }
  paymentsByStatus: Record<string, number>
}

function ProgressRing({ value, max, size = 90, label }: { value: number; max: number; size?: number; label: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0
  const r = (size - 10) / 2
  const circ = 2 * Math.PI * r
  const offset = circ - (pct / 100) * circ

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth="6" />
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none"
            stroke="var(--foreground)" strokeWidth="6" strokeLinecap="round"
            strokeDasharray={circ} strokeDashoffset={offset}
            className="animate-progress"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-lg font-bold">{pct}%</span>
        </div>
      </div>
      <span className="text-xs text-muted-foreground text-center">{label}</span>
    </div>
  )
}

function MiniBar({ data, labels }: { data: number[]; labels: string[] }) {
  const max = Math.max(...data, 1)
  return (
    <div className="flex items-end gap-1.5 h-24">
      {data.map((v, i) => (
        <div key={i} className="flex flex-col items-center gap-1 flex-1">
          <span className="text-[10px] font-medium text-muted-foreground">{v}</span>
          <div
            className="w-full rounded-t bg-foreground/80 animate-bar"
            style={{ height: `${(v / max) * 100}%`, animationDelay: `${i * 80}ms` }}
          />
          <span className="text-[9px] text-muted-foreground truncate w-full text-center">{labels[i]}</span>
        </div>
      ))}
    </div>
  )
}

function FunnelStep({ label, value, maxVal, delay }: { label: string; value: number; maxVal: number; delay: number }) {
  const pct = maxVal > 0 ? (value / maxVal) * 100 : 0
  return (
    <div className="space-y-1 animate-fade-up" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{value}</span>
      </div>
      <div className="h-2 rounded-full bg-muted overflow-hidden">
        <div
          className="h-full rounded-full bg-foreground/70 transition-all duration-1000"
          style={{ width: `${Math.max(pct, 2)}%` }}
        />
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const router = useRouter()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadStats()
  }, [])

  // Live updates: re-fetch whenever any table changes
  useRealtimeRefresh(["books", "reviewers", "assignments", "payments"], loadStats)

  async function loadStats() {
    try {
      const [booksRes, reviewersRes, paymentsRes, assignmentsRes] = await Promise.all([
        supabase.from("books").select("*"),
        supabase.from("reviewers").select("*"),
        supabase.from("payments").select("id, payment_status, total_amount, currency, created_at, type_payment, reviewer_id").order("created_at", { ascending: false }).limit(100),
        supabase.from("assignments").select("id, purchase_screenshot_url, purchase_screenshot_verified, proof_screenshot_url, human_verified_screenshot, payment_sent, confirmed, notified_at"),
      ])

      const books = booksRes.data || []
      const reviewers = reviewersRes.data || []
      const payments = paymentsRes.data || []
      const assignments = assignmentsRes.data || []

      // Books by country
      const booksByCountry: Record<string, number> = {}
      for (const b of books) {
        const c = b.country || b.language || "Other"
        booksByCountry[c] = (booksByCountry[c] || 0) + 1
      }

      // Reviewers by country
      const reviewersByCountry: Record<string, number> = {}
      for (const r of reviewers) {
        const c = r.country || r.language || "Other"
        reviewersByCountry[c] = (reviewersByCountry[c] || 0) + 1
      }

      // Payment stats
      const paymentsByStatus: Record<string, number> = {}
      let totalPaid = 0
      for (const p of payments) {
        paymentsByStatus[p.payment_status] = (paymentsByStatus[p.payment_status] || 0) + 1
        if (p.payment_status === "Completed") totalPaid += p.total_amount || 0
      }

      // Build reviewer name map from the already-loaded reviewers
      const reviewerIdToName = new Map<string, string>()
      for (const r of reviewers) {
        if (r.reviewer_id) reviewerIdToName.set(r.reviewer_id, `${r.name || ""} ${r.surname || r.last_name || ""}`.trim())
        if (r.id) reviewerIdToName.set(r.id, `${r.name || ""} ${r.surname || r.last_name || ""}`.trim())
      }

      const recentPayments = payments.slice(0, 5).map((p) => ({
        id: p.id,
        reviewer_name: reviewerIdToName.get(p.reviewer_id) || "Unknown",
        amount: p.total_amount,
        currency: p.currency,
        status: p.payment_status,
        date: p.created_at,
        type: p.type_payment,
      }))

      // Assignment funnel
      const funnel = {
        generated: assignments.length,
        notified: assignments.filter((a) => a.notified_at).length,
        assigned: assignments.filter((a) => a.confirmed).length,
        purchased: assignments.filter((a) => a.purchase_screenshot_url).length,
        reviewed: assignments.filter((a) => a.proof_screenshot_url).length,
        completed: assignments.filter((a) => a.human_verified_screenshot && a.payment_sent).length,
      }

      setStats({
        totalBooks: books.length,
        wipBooks: books.filter((b) => b.actions !== "completed").length,
        completedBooks: books.filter((b) => b.actions === "completed").length,
        totalReviewers: reviewers.length,
        activeReviewers: reviewers.filter((r) => r.status === "active").length,
        inactiveReviewers: reviewers.filter((r) => r.status === "inactive").length,
        totalPayments: payments.length,
        pendingPayments: payments.filter((p) => p.payment_status === "Pending" || p.payment_status === "Processing").length,
        completedPayments: payments.filter((p) => p.payment_status === "Completed").length,
        failedPayments: payments.filter((p) => p.payment_status === "Failed").length,
        totalPaid,
        totalAssignments: assignments.length,
        pendingPurchaseApprovals: assignments.filter((a) => a.purchase_screenshot_url && !a.purchase_screenshot_verified).length,
        pendingReviewApprovals: assignments.filter((a) => a.proof_screenshot_url && !a.human_verified_screenshot).length,
        booksByCountry,
        reviewersByCountry,
        recentPayments,
        assignmentFunnel: funnel,
        paymentsByStatus,
      })
    } catch (err) {
      console.error("Failed to load stats:", err)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted-foreground border-t-foreground" />
      </div>
    )
  }

  if (!stats) return null

  const completionRate = stats.totalBooks > 0 ? Math.round((stats.completedBooks / stats.totalBooks) * 100) : 0
  const paymentSuccessRate = stats.totalPayments > 0 ? Math.round((stats.completedPayments / stats.totalPayments) * 100) : 0

  const topCards = [
    {
      title: "Total Books", value: stats.totalBooks,
      sub: `${stats.wipBooks} in progress / ${stats.completedBooks} done`,
      icon: BookOpen, trend: `${completionRate}% completion`,
    },
    {
      title: "Active Reviewers", value: stats.activeReviewers,
      sub: `${stats.totalReviewers} total / ${stats.inactiveReviewers} inactive`,
      icon: Users, trend: `${stats.totalReviewers} registered`,
    },
    {
      title: "Payments", value: stats.totalPayments,
      sub: `${stats.pendingPayments} pending / ${stats.failedPayments} failed`,
      icon: CreditCard, trend: `${paymentSuccessRate}% success`,
    },
    {
      title: "Total Paid", value: `EUR ${stats.totalPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      sub: `${stats.completedPayments} completed payments`,
      icon: TrendingUp, trend: "all time",
    },
  ]

  const actionCards = [
    {
      title: "Purchase Approvals", value: stats.pendingPurchaseApprovals,
      sub: "awaiting verification", icon: Clock, urgent: stats.pendingPurchaseApprovals > 0,
      action: () => router.push("/books"),
    },
    {
      title: "Review Approvals", value: stats.pendingReviewApprovals,
      sub: "awaiting verification", icon: AlertCircle, urgent: stats.pendingReviewApprovals > 0,
      action: () => router.push("/books"),
    },
  ]

  const countryLabels = COUNTRIES.filter((c) => (stats.booksByCountry[c] || 0) + (stats.reviewersByCountry[c] || 0) > 0)
  const booksBarData = countryLabels.map((c) => stats.booksByCountry[c] || 0)
  const reviewersBarData = countryLabels.map((c) => stats.reviewersByCountry[c] || 0)

  const statusBadge: Record<string, string> = {
    Pending: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300",
    Processing: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
    Completed: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
    Failed: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-muted-foreground">Overview of your ReviewLoop operations</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Activity className="h-3 w-3" />
          <span>Live data</span>
        </div>
      </div>

      {/* Top stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {topCards.map((card, i) => (
          <Card key={card.title} className="animate-fade-up" style={{ animationDelay: `${i * 80}ms` }}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{card.title}</CardTitle>
              <card.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{card.value}</div>
              <p className="mt-1 text-xs text-muted-foreground">{card.sub}</p>
              <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                <ArrowUpRight className="h-3 w-3" />
                {card.trend}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Action needed + progress rings */}
      <div className="grid gap-4 md:grid-cols-3">
        {/* Action needed */}
        {actionCards.map((card) => (
          <Card
            key={card.title}
            className={`cursor-pointer transition-all hover:shadow-md ${card.urgent ? "border-yellow-500/30 dark:border-yellow-500/20" : ""}`}
            onClick={card.action}
          >
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{card.title}</CardTitle>
              <card.icon className={`h-4 w-4 ${card.urgent ? "text-yellow-500" : "text-muted-foreground"}`} />
            </CardHeader>
            <CardContent>
              <div className={`text-4xl font-bold ${card.urgent ? "text-yellow-500" : ""}`}>
                {card.value}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{card.sub}</p>
              {card.urgent && (
                <Badge className="mt-2 bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300">
                  <Zap className="mr-1 h-3 w-3" /> Action needed
                </Badge>
              )}
            </CardContent>
          </Card>
        ))}

        {/* Progress rings */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Completion Overview</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex justify-around pt-2">
              <ProgressRing value={stats.completedBooks} max={stats.totalBooks} label="Books done" />
              <ProgressRing value={stats.activeReviewers} max={stats.totalReviewers} label="Active rev." />
              <ProgressRing value={stats.completedPayments} max={stats.totalPayments} label="Payments OK" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts row */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Books by country */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Books by Country</CardTitle>
            <CardDescription className="text-xs">Distribution across markets</CardDescription>
          </CardHeader>
          <CardContent>
            {countryLabels.length > 0 ? (
              <MiniBar data={booksBarData} labels={countryLabels} />
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">No data yet</p>
            )}
          </CardContent>
        </Card>

        {/* Reviewers by country */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Reviewers by Country</CardTitle>
            <CardDescription className="text-xs">Team distribution</CardDescription>
          </CardHeader>
          <CardContent>
            {countryLabels.length > 0 ? (
              <MiniBar data={reviewersBarData} labels={countryLabels} />
            ) : (
              <p className="text-sm text-muted-foreground text-center py-8">No data yet</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Assignment funnel + Recent payments */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Funnel */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Assignment Pipeline</CardTitle>
            <CardDescription className="text-xs">Conversion funnel from generation to completion</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <FunnelStep label="Generated" value={stats.assignmentFunnel.generated} maxVal={stats.assignmentFunnel.generated} delay={0} />
            <FunnelStep label="Notified" value={stats.assignmentFunnel.notified} maxVal={stats.assignmentFunnel.generated} delay={60} />
            <FunnelStep label="Assigned" value={stats.assignmentFunnel.assigned} maxVal={stats.assignmentFunnel.generated} delay={120} />
            <FunnelStep label="Purchased" value={stats.assignmentFunnel.purchased} maxVal={stats.assignmentFunnel.generated} delay={180} />
            <FunnelStep label="Reviewed" value={stats.assignmentFunnel.reviewed} maxVal={stats.assignmentFunnel.generated} delay={240} />
            <FunnelStep label="Completed" value={stats.assignmentFunnel.completed} maxVal={stats.assignmentFunnel.generated} delay={300} />
          </CardContent>
        </Card>

        {/* Recent payments */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-medium">Recent Payments</CardTitle>
            <CardDescription className="text-xs">Latest 5 transactions</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.recentPayments.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No payments yet</p>
            ) : (
              <div className="space-y-3">
                {stats.recentPayments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between animate-fade-up">
                    <div className="flex items-center gap-3">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-xs font-bold">
                        {p.reviewer_name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{p.reviewer_name}</p>
                        <p className="text-xs text-muted-foreground capitalize">{p.type}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-mono font-medium">{p.currency} {p.amount?.toFixed(2)}</p>
                      <Badge variant="outline" className={`text-[10px] ${statusBadge[p.status] || ""}`}>
                        {p.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <Separator className="my-3" />
            <button
              onClick={() => router.push("/payments")}
              className="flex w-full items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              View all payments <ArrowUpRight className="h-3 w-3" />
            </button>
          </CardContent>
        </Card>
      </div>

      {/* Payment status breakdown */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">Payment Status Breakdown</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-6 flex-wrap">
            {Object.entries(stats.paymentsByStatus).map(([status, count]) => {
              const pct = stats.totalPayments > 0 ? Math.round((count / stats.totalPayments) * 100) : 0
              return (
                <div key={status} className="flex items-center gap-3 animate-fade-up">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <div className={`h-3 w-3 rounded-full ${
                        status === "Completed" ? "bg-foreground" :
                        status === "Pending" ? "bg-foreground/50" :
                        status === "Processing" ? "bg-foreground/30" :
                        "bg-destructive"
                      }`} />
                      <span className="text-sm font-medium">{status}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">{count} ({pct}%)</p>
                  </div>
                </div>
              )
            })}
            {Object.keys(stats.paymentsByStatus).length === 0 && (
              <p className="text-sm text-muted-foreground">No payment data</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
