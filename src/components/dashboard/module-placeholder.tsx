import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { NavItem } from "./navigation";

export function ModulePlaceholder({ module }: { module: NavItem }) {
  const Icon = module.icon;
  return (
    <section className="flex flex-col items-center rounded-2xl border border-slate-200 bg-white px-5 py-16 text-center shadow-xs">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
        <Icon className="h-6 w-6" />
      </div>
      <h2 className="mt-4 text-lg font-bold text-slate-900">{module.label}</h2>
      <p className="mt-1 max-w-sm text-sm text-slate-500">Modul ini belum tersedia.</p>
      <Link
        href="/dashboard"
        className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Kembali ke dashboard</span>
      </Link>
    </section>
  );
}
