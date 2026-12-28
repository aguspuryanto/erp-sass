"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Bell, Building2, ChevronRight, ClipboardList, LogOut, Menu, X } from "lucide-react";
import { findModule, navGroups, navHref } from "./navigation";

const notifications = [
  {
    id: "n1",
    title: "Starter Workspace Aktif",
    detail: "Hubungkan modul transaksi untuk melihat metrik & notifikasi stok real-time.",
    time: "Baru saja",
    unread: true,
  },
  {
    id: "n2",
    title: "Valuasi FIFO Siap",
    detail: "Layer biaya persediaan siap mencatat penerimaan pembelian dan HPP penjualan.",
    time: "Hari ini",
    unread: false,
  },
];

interface ErpShellProps {
  tenantName: string;
  userEmail: string;
  userRole: string;
  signOutAction: () => Promise<void>;
  children: React.ReactNode;
}

interface SidebarContentProps {
  tenantName: string;
  userRole: string;
  activeModule?: string;
  signOutAction: () => Promise<void>;
  /** Hanya diisi untuk drawer mobile. */
  onClose?: () => void;
}

function SidebarContent({
  tenantName,
  userRole,
  activeModule,
  signOutAction,
  onClose,
}: SidebarContentProps) {
  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-200">
      {/* Brand */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800/80 px-5">
        <Link
          href="/dashboard"
          onClick={onClose}
          className="flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-blue-400"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-sm font-bold text-white shadow-sm shadow-blue-600/30">
            eE
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight text-white">e-ERP</p>
            <p className="truncate text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Enterprise Suite
            </p>
          </div>
        </Link>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup menu navigasi"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Tenant Pill */}
      <div className="border-b border-slate-800/80 px-4 py-3">
        <div className="flex items-center gap-2.5 rounded-xl bg-slate-900/90 px-3 py-2.5 ring-1 ring-slate-800">
          <Building2 className="h-4 w-4 shrink-0 text-blue-400" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">{tenantName}</p>
            <p className="truncate text-[11px] capitalize text-slate-400">Role: {userRole}</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Navigasi ERP">
        {navGroups.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {group.title}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = item.modul === activeModule;
                return (
                  <li key={item.label}>
                    <Link
                      href={navHref(item)}
                      aria-current={isActive ? "page" : undefined}
                      onClick={onClose}
                      className={`group flex min-h-11 items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                        isActive
                          ? "bg-blue-600 text-white shadow-sm shadow-blue-600/20"
                          : "text-slate-300 hover:bg-slate-900 hover:text-white"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            isActive ? "text-white" : "text-slate-400 group-hover:text-slate-200"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge ? (
                        <span className="ml-2 shrink-0 rounded-md bg-blue-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                          {item.badge}
                        </span>
                      ) : (
                        <ChevronRight
                          className={`h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-60 ${
                            isActive ? "opacity-80" : ""
                          }`}
                        />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer / Sign Out */}
      <div className="border-t border-slate-800/80 p-3">
        <form action={signOutAction}>
          <button
            type="submit"
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Keluar Akun</span>
          </button>
        </form>
      </div>
    </div>
  );
}

export function ErpShell({
  tenantName,
  userEmail,
  userRole,
  signOutAction,
  children,
}: ErpShellProps) {
  const currentModule = findModule(useSearchParams().get("modul"));
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Selama drawer terbuka: kunci scroll halaman dan tahan fokus di dalam drawer.
  useEffect(() => {
    if (!drawerOpen) return;
    const drawer = drawerRef.current;
    const menuButton = menuButtonRef.current;
    const focusable = () =>
      Array.from(drawer?.querySelectorAll<HTMLElement>("a[href], button") ?? []);
    const trapFocus = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    // Drawer disembunyikan mulai breakpoint lg, jadi lepaskan juga kuncinya.
    const desktop = window.matchMedia("(min-width: 64rem)");
    const closeOnDesktop = () => desktop.matches && setDrawerOpen(false);

    document.body.style.overflow = "hidden";
    drawer?.querySelector<HTMLElement>("button")?.focus();
    drawer?.addEventListener("keydown", trapFocus);
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      document.body.style.overflow = "";
      drawer?.removeEventListener("keydown", trapFocus);
      desktop.removeEventListener("change", closeOnDesktop);
      menuButton?.focus();
    };
  }, [drawerOpen]);

  const sidebarProps = {
    tenantName,
    userRole,
    activeModule: currentModule?.modul,
    signOutAction,
  };
  const initials = (userEmail?.slice(0, 2) || "ER").toUpperCase();
  const unreadCount = notifications.filter((n) => n.unread).length;

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-slate-50 text-slate-900">
      {/* Desktop Fixed Dark Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:w-64 lg:flex-col">
        <SidebarContent {...sidebarProps} />
      </aside>

      {/* Mobile Drawer Overlay */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs transition-opacity"
            onClick={() => setDrawerOpen(false)}
          />
          <div ref={drawerRef} className="relative z-10 flex w-72 max-w-[85vw] flex-1 flex-col shadow-2xl">
            <SidebarContent {...sidebarProps} onClose={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-h-screen min-w-0 flex-col lg:pl-64">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka menu navigasi"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-base font-bold text-slate-900 sm:text-lg">
                  {currentModule?.label ?? "Dashboard"}
                </h1>
                <span className="hidden rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 sm:inline-flex">
                  Online
                </span>
              </div>
              <p className="truncate text-xs text-slate-500">
                {tenantName} · Multi-tenant FIFO ERP
              </p>
            </div>
          </div>

          {/* Right Header Controls: Notifications & Profile */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Notifikasi"
                aria-expanded={notifOpen}
                className="relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Bell className="h-5 w-5" />
                {unreadCount > 0 && (
                  <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white" />
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-10"
                    onClick={() => setNotifOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="fixed inset-x-4 top-[4.5rem] z-20 rounded-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 border border-slate-200 bg-white p-3 shadow-xl">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                      <p className="text-sm font-semibold text-slate-900">Notifikasi</p>
                      <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                        {unreadCount} baru
                      </span>
                    </div>
                    <ul className="mt-2 divide-y divide-slate-100">
                      {notifications.map((item) => (
                        <li key={item.id} className="py-2.5">
                          <div className="flex items-start gap-2.5">
                            <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-slate-800">{item.title}</p>
                              <p className="mt-0.5 text-xs text-slate-500">{item.detail}</p>
                              <p className="mt-1 text-[10px] font-medium text-slate-400">
                                {item.time}
                              </p>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}
            </div>

            {/* Profile Summary */}
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 sm:px-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white">
                {initials}
              </div>
              <div className="hidden min-w-0 text-left sm:block">
                <p className="max-w-[160px] truncate text-xs font-semibold text-slate-900">
                  {userEmail}
                </p>
                <p className="truncate text-[11px] capitalize text-slate-500">{userRole}</p>
              </div>
            </div>

            {/* Quick Sign Out on Desktop Header */}
            <form action={signOutAction} className="hidden md:block">
              <button
                type="submit"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar</span>
              </button>
            </form>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
