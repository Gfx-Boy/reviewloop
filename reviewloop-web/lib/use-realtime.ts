import { useEffect, useRef } from "react"
import { supabase } from "@/lib/supabase"
import type { RealtimeChannel } from "@supabase/supabase-js"

type SubscriptionTable = "books" | "reviewers" | "assignments" | "payments" | "generated_reviews"

/**
 * Subscribe to Supabase Realtime changes on one or more tables.
 * Calls `onUpdate` whenever any row is inserted, updated, or deleted.
 *
 * Usage:
 *   useRealtimeRefresh(["assignments", "books"], loadData)
 */
export function useRealtimeRefresh(tables: SubscriptionTable[], onUpdate: () => void): void {
  const onUpdateRef = useRef(onUpdate)
  onUpdateRef.current = onUpdate

  useEffect(() => {
    const channels: RealtimeChannel[] = []

    for (const table of tables) {
      const channel = supabase
        .channel(`realtime-${table}-${Math.random().toString(36).slice(2)}`)
        .on(
          "postgres_changes" as any,
          { event: "*", schema: "public", table },
          () => {
            // Debounce slightly to batch rapid changes
            setTimeout(() => onUpdateRef.current(), 300)
          }
        )
        .subscribe()

      channels.push(channel)
    }

    return () => {
      for (const ch of channels) {
        supabase.removeChannel(ch)
      }
    }
  }, [tables.join(",")])   // eslint-disable-line react-hooks/exhaustive-deps
}
