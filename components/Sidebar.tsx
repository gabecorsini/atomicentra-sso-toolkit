"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import {
  LayoutDashboard,
  Shield,
  Key,
  History,
  Search,
  ScanLine,
  Users,
  Settings,
  LogOut,
  Coffee,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  external?: boolean;
};

const nav: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "SAML Setup", href: "/saml/setup", icon: Shield },
  { label: "SAML Rules", href: "/saml/rules", icon: Shield },
  { label: "OIDC Setup", href: "/oidc/setup", icon: Key },
  { label: "OIDC Rules", href: "/oidc/rules", icon: Key },
  { label: "SSO Laboratory", href: "/lab", icon: Search },
  { label: "Test History", href: "/history", icon: History },
  { label: "Claims Inspector", href: "/inspector", icon: Search },
  {
    label: "Community",
    href: "https://github.com/gabecorsini/atomicentra-sso-toolkit-community",
    icon: Users,
    external: true,
  },
  { label: "Settings", href: "/settings", icon: Settings },
  {
    label: "Support on Ko-fi",
    href: "https://ko-fi.com/gabecorsini",
    icon: Coffee,
    external: true,
  },
];

interface SidebarProps {
  onNavigate?: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps = {}) {
  const path = usePathname();
  return (
    <aside
      className="w-56 shrink-0 h-full flex flex-col"
      style={{
        background: "var(--atomic-panel)",
        borderRight: "1px solid var(--atomic-border)",
      }}
    >
      {/* Logo — links back to home */}
      <Link
        href="/"
        onClick={onNavigate}
        className="px-5 py-4 flex items-center gap-2 hover:bg-[rgba(255,255,255,0.03)] transition-colors"
        style={{ borderBottom: "1px solid var(--atomic-border)" }}
      >
        <span className="grid size-7 shrink-0 place-items-center border border-primary text-primary">
            <ScanLine size={16} strokeWidth={1.5} aria-hidden="true" />
          </span>
        <span className="font-bold text-sm tracking-tight" style={{ color: "var(--atomic-text)" }}>
          Atomic Entra SSO Toolkit
        </span>
      </Link>

      {/* Nav */}
      <nav aria-label="Workspace" className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        {nav.map(({ label, href, icon: Icon, external }) => {
          const active = path === href;
          const className = cn(
            "flex items-center gap-2.5 px-3 py-2 rounded text-xs font-medium tracking-wide transition-colors",
            active
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-primary/5 hover:text-primary"
          );

          if (external) {
            return (
              <a
                key={href}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={className}
                onClick={onNavigate}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
                {label}
              </a>
            );
          }

          return (
            <Link key={href} href={href} className={className} aria-current={active ? "page" : undefined} onClick={onNavigate}>
              <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} />
              {label}
            </Link>
          );
        })}
      </nav>

      {/* Footer — sign out */}
      <div style={{ borderTop: "1px solid var(--atomic-border)" }}>
        <button
          onClick={async () => {
            try {
              const response = await fetch("/workspace/sign-out", {
                method: "POST", headers: { accept: "application/json" },
              });
              if (!response.ok) throw new Error("Sign-out failed");
              const result = await response.json();
              if (result.workspaceSession) {
                window.location.assign(result.path);
                return;
              }
              await signOut({ callbackUrl: "/" });
            } catch {
              window.location.assign(new URL("/workspace", window.location.origin));
            }
          }}
          className="w-full flex items-center gap-2.5 px-5 py-3.5 text-xs font-medium tracking-wide transition-colors hover:bg-[rgba(255,255,255,0.04)]"
          style={{ color: "var(--atomic-dim)" }}
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          Sign out
        </button>
      </div>
    </aside>
  );
}
