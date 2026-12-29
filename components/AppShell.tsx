"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Menu, ScanLine } from "lucide-react";
import { Sidebar } from "@/components/Sidebar";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setDrawerOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  return (
    <div className="flex h-dvh flex-col overflow-hidden md:flex-row">
      <div className="hidden md:flex md:h-dvh">
        <Sidebar />
      </div>

      <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-4 md:hidden">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid size-7 shrink-0 place-items-center border border-primary text-primary">
            <ScanLine size={16} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <span className="text-sm font-bold tracking-tight">Atomic Entra</span>
        </Link>
        <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
          <DialogTrigger
            aria-label="Open navigation menu"
            className="grid size-11 place-items-center text-muted-foreground hover:text-foreground"
          >
            <Menu className="size-5" aria-hidden="true" />
          </DialogTrigger>
          <DialogContent className="left-0 top-0 h-dvh w-56 max-w-full translate-x-0 translate-y-0 grid-rows-[3.5rem_minmax(0,1fr)] gap-0 rounded-none border-y-0 border-l-0 p-0 sm:max-w-full md:hidden">
            <DialogTitle className="flex items-center border-b px-4 pr-12">Workspace navigation</DialogTitle>
            <Sidebar onNavigate={() => setDrawerOpen(false)} />
          </DialogContent>
        </Dialog>
      </header>

      <main className="min-w-0 flex-1 overflow-auto p-4 md:p-8">
        {children}
      </main>
    </div>
  );
}
