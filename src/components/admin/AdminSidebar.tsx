"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useClerk } from "@clerk/nextjs";
import { 
  LayoutDashboard, 
  BarChart4, 
  ShieldCheck, 
  Building2, 
  Users, 
  Layers, 
  Trophy, 
  CalendarDays, 
  Megaphone, 
  FileText, 
  Settings, 
  ClipboardList, 
  BrainCircuit,
  LogOut,
  UserCircle,
  Briefcase,
  Loader2
} from "lucide-react";
import { cn } from "@/lib/utils";

const FULL_NAV = [
  { name: "Dashboard", href: "/admin/dashboard", icon: LayoutDashboard },
  { name: "District Analytics", href: "/admin/analytics", icon: BarChart4 },
  { name: "Clubs", href: "/admin/clubs", icon: Building2 },
  { name: "Users", href: "/admin/users", icon: Users },
  { name: "Access Requests", href: "/admin/access-requests", icon: ShieldCheck },
  { name: "Activities Review", href: "/admin/activities", icon: ClipboardList },
  { name: "Project Moderation", href: "/admin/projects", icon: Layers },
  { name: "Operations Review", href: "/admin/operations", icon: Briefcase },
  { name: "Publications", href: "/admin/publications", icon: FileText },
  { name: "Leaderboard Engine", href: "/admin/leaderboard-engine", icon: Trophy },
  { name: "District Calendar", href: "/admin/calendar", icon: CalendarDays },
  { name: "Announcements", href: "/admin/announcements", icon: Megaphone },
  { name: "Report Center", href: "/admin/reports", icon: FileText },
  { name: "System Settings", href: "/admin/settings", icon: Settings },
  { name: "Audit Logs", href: "/admin/audit-logs", icon: ClipboardList },
  { name: "AI Command", href: "/admin/ai-command", icon: BrainCircuit },
];

const PR_NAV = [
  { name: "Publications", href: "/admin/publications", icon: FileText },
];

interface AdminSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  access?: "full" | "publications";
  user: {
    name: string;
    email: string;
    roleLabel?: string;
  };
}

export default function AdminSidebar({
  isOpen,
  onClose,
  access = "full",
  user,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const { signOut } = useClerk();
  const [signingOut, setSigningOut] = useState(false);
  const navItems = access === "publications" ? PR_NAV : FULL_NAV;
  const homeHref = access === "publications" ? "/admin/publications" : "/admin/dashboard";

  const handleExit = async () => {
    if (signingOut) return;
    setSigningOut(true);
    onClose?.();
    try {
      await signOut({ redirectUrl: "/" });
    } catch (err) {
      console.error("Admin sign-out failed:", err);
      setSigningOut(false);
      window.location.href = "/";
    }
  };

  return (
    <aside 
      className={cn(
        "fixed lg:static inset-y-0 left-0 z-40 w-64 border-r border-slate-800/60 bg-navy-deep/80 backdrop-blur-xl flex flex-col h-screen transition-transform duration-300 ease-in-out lg:translate-x-0",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}
    >
      <div className="h-16 border-b border-slate-800/60 flex items-center px-6">
        <Link 
          href={homeHref} 
          onClick={onClose}
          className="flex items-center gap-2 group"
        >
          <div className="w-12 h-12 rounded-lg flex items-center justify-center">
            <img src="/logo.png" alt="Unleash Exuberance Logo" className="w-full h-full object-contain" />
          </div>
          <div className="flex flex-col">
            <span className="font-headline text-sm font-bold text-white tracking-wider leading-none">
              MISSION CONTROL
            </span>
            <span className="font-metadata text-[8px] text-electric-blue tracking-[0.2em] uppercase font-bold leading-tight mt-0.5">
              {access === "publications" ? "PR Desk · 3192" : "District 3192 Admin"}
            </span>
          </div>
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 custom-scrollbar flex flex-col gap-1">
        {navItems.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
          const Icon = item.icon;
          
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-xl font-metadata text-xs tracking-wide transition-all duration-200 group relative",
                isActive
                  ? "bg-electric-blue/10 text-electric-blue font-bold shadow-[inset_0_0_10px_rgba(0,240,255,0.05)]"
                  : "text-slate-400 hover:bg-slate-800/40 hover:text-slate-200 font-medium"
              )}
            >
              {isActive && (
                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-electric-blue rounded-r-full shadow-[0_0_8px_rgba(0,240,255,0.8)]" />
              )}
              <Icon className={cn("w-4 h-4", isActive ? "text-electric-blue" : "text-slate-500 group-hover:text-slate-300")} />
              {item.name}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/60 flex flex-col gap-2">
        <Link 
          href="/admin/profile"
          onClick={onClose}
          className="flex items-center gap-3 p-2 rounded-xl hover:bg-slate-800/40 transition-colors"
        >
          <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center flex-shrink-0">
            <UserCircle className="w-5 h-5 text-slate-400" />
          </div>
          <div className="flex flex-col min-w-0">
            <p className="text-xs font-bold text-white truncate">{user.name}</p>
            <p className="text-[10px] text-slate-500 font-metadata truncate">{user.email}</p>
            <p className="text-[10px] text-electric-blue font-metadata font-bold mt-0.5 truncate">
              {user.roleLabel || "Administrator"}
            </p>
          </div>
        </Link>
        
        <button
          type="button"
          onClick={handleExit}
          disabled={signingOut}
          className="flex items-center gap-2 px-3 py-2 text-xs text-red-400 font-metadata font-bold hover:bg-red-500/10 rounded-lg transition-colors disabled:opacity-60"
        >
          {signingOut ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
          {signingOut ? "Signing out…" : "Exit Command Center"}
        </button>
      </div>
    </aside>
  );
}
