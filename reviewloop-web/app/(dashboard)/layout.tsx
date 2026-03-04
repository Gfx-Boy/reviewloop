"use client"

import { Sidebar } from "@/components/sidebar"
import { TooltipProvider } from "@/components/ui/tooltip"

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <TooltipProvider>
      <div className="flex min-h-screen">
        <Sidebar />
        <main className="flex-1 ml-60">
          <div className="p-8">
            {children}
          </div>
        </main>
      </div>
    </TooltipProvider>
  )
}
