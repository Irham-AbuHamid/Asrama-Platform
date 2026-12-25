"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  Building2,
  CalendarClock,
  ClipboardCheck,
  DatabaseBackup,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  UserCog,
  X,
  Lock,
} from "lucide-react";
import { cn, formatThaiRole } from "@/lib/utils";
import {
  formatThaiDate,
  formatThaiTime,
  getAttendanceWindowLabel,
  getAttendanceWindowState,
} from "@/lib/datetime";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const MAIN_NAV: NavItem[] = [
  { label: "ภาพรวมระบบ", href: "/", icon: LayoutDashboard },
  { label: "เช็คชื่อกลางคืน", href: "/attendance", icon: ClipboardCheck },
  { label: "แจ้งลา / ค้างคืน", href: "/leaves", icon: CalendarClock },
  { label: "ทะเบียนนักเรียน", href: "/students", icon: Users },
  { label: "หอพักและห้องพัก", href: "/rooms", icon: Building2 },
  { label: "รายงานและส่งออก", href: "/reports", icon: FileSpreadsheet },
  { label: "การแจ้งเตือน", href: "/notifications", icon: Bell },
];

const ADMIN_NAV: NavItem[] = [
  { label: "บัญชีครูและสิทธิ์", href: "/admin/users", icon: UserCog, adminOnly: true },
  { label: "ประวัติการใช้งาน", href: "/admin/audit-logs", icon: History, adminOnly: true },
  { label: "สถานะระบบ", href: "/admin/system-health", icon: Activity, adminOnly: true },
  { label: "สำรองข้อมูล", href: "/admin/backups", icon: DatabaseBackup, adminOnly: true },
];

export function AppShell({
  profile,
  unreadNotifications = 0,
  children,
}: {
  profile: Profile;
  unreadNotifications?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const [now, setNow] = React.useState<Date | null>(null);

  React.useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  const isAdmin = profile.role === "admin";
  const windowState = now ? getAttendanceWindowState(now) : null;
  const windowInfo = windowState ? getAttendanceWindowLabel(windowState) : null;

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  const SidebarContent = (
    <div className="flex h-full flex-col border-r border-white/10 bg-[var(--color-sidebar)] text-slate-100 shadow-[var(--shadow-md)]">
      {/* Brand */}
      <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/30">
          <Building2 className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight text-white">
            Asrama Platform
          </p>
          <p className="truncate text-[11px] text-slate-300/80">
            ระบบหอพักนักเรียนชาย
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="ml-auto rounded-lg p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          aria-label="ปิดเมนู"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            เมนูหลัก
          </p>
          <ul className="space-y-1">
            {MAIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={true}
                    onClick={() => setSidebarOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "btn-press relative flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60",
                      active
                        ? "bg-blue-500/20 text-white ring-1 ring-blue-400/30 shadow-[var(--shadow-xs)]"
                        : "text-slate-200/85 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-blue-400"
                      />
                    )}
                    <Icon
                      className={cn(
                        "h-4.5 w-4.5 shrink-0",
                        active ? "text-blue-300" : "text-slate-300/80"
                      )}
                    />
                    <span className="truncate">{item.label}</span>
                    {item.href === "/notifications" && unreadNotifications > 0 && (
                      <span className="ml-auto rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-semibold text-white">
                        {unreadNotifications > 99 ? "99+" : unreadNotifications}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {isAdmin && (
          <div>
            <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              ผู้ดูแลระบบ
            </p>
            <ul className="space-y-1">
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      prefetch={true}
                      onClick={() => setSidebarOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "btn-press relative flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400/60",
                        active
                          ? "bg-blue-500/20 text-white ring-1 ring-blue-400/30 shadow-[var(--shadow-xs)]"
                          : "text-slate-200/85 hover:bg-white/10 hover:text-white"
                      )}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-blue-400"
                        />
                      )}
                      <Icon
                        className={cn(
                          "h-4.5 w-4.5 shrink-0",
                          active ? "text-blue-300" : "text-slate-300/80"
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div>
          <ul className="space-y-1">
            <li>
              <Link
                href="/privacy"
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                  isActive("/privacy")
                    ? "bg-white/15 text-white"
                    : "text-slate-300/80 hover:bg-white/10 hover:text-white"
                )}
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>ความเป็นส่วนตัว (PDPA)</span>
              </Link>
            </li>
            <li>
              <Link
                href="/change-password"
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                  isActive("/change-password")
                    ? "bg-white/15 text-white"
                    : "text-slate-300/80 hover:bg-white/10 hover:text-white"
                )}
              >
                <Lock className="h-4 w-4 shrink-0" />
                <span>เปลี่ยนรหัสผ่าน</span>
              </Link>
            </li>
          </ul>
        </div>
      </nav>

      {/* User Footer */}
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-3 rounded-lg bg-white/5 px-3 py-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-500/30 text-sm font-bold text-blue-100">
            {(profile.full_name || profile.username || "U").slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">
              {profile.full_name || profile.username || "ผู้ใช้งาน"}
            </p>
            <p className="truncate text-[11px] text-slate-300">
              {formatThaiRole(profile.role)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-rose-500/20 hover:text-rose-200"
            title="ออกจากระบบ"
            aria-label="ออกจากระบบ"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--surface-page)]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 lg:fixed lg:inset-y-0 lg:flex lg:flex-col">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative flex w-64 max-w-[80vw] flex-col shadow-2xl">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Top Navbar */}
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-white/95 px-4 shadow-[var(--shadow-xs)] backdrop-blur-sm sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="เปิดเมนูนำทาง"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <p className="text-xs font-semibold text-slate-800">
                โรงเรียนประสานวิทยามูลนิธิ
              </p>
              <p className="text-[11px] text-slate-500">
                {now ? `${formatThaiDate(now, { fullMonth: true })} · ${formatThaiTime(now)}` : "กำลังโหลดเวลา..."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {windowInfo && (
              <span
                className={cn(
                  "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium md:inline-flex",
                  windowInfo.tone === "success" &&
                    "border-emerald-200 bg-emerald-50 text-emerald-700",
                  windowInfo.tone === "warning" &&
                    "border-amber-200 bg-amber-50 text-amber-800",
                  windowInfo.tone === "danger" &&
                    "border-rose-200 bg-rose-50 text-rose-700",
                  windowInfo.tone === "muted" &&
                    "border-slate-200 bg-slate-100 text-slate-600"
                )}
              >
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    windowInfo.tone === "success" && "bg-emerald-500",
                    windowInfo.tone === "warning" && "bg-amber-500",
                    windowInfo.tone === "danger" && "bg-rose-500",
                    windowInfo.tone === "muted" && "bg-slate-400"
                  )}
                />
                {windowInfo.label}
              </span>
            )}
            <Link
              href="/notifications"
              className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="การแจ้งเตือน"
            >
              <Bell className="h-5 w-5" />
              {unreadNotifications > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />
              )}
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ออกจากระบบ</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
          {children}
        </main>
      </div>
    </div>
  );
}
