import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CheckCircle2,
  Clock,
  Landmark,
  Package,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { ErpShell } from "@/components/dashboard/erp-shell";
import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";
import { findModule } from "@/components/dashboard/navigation";
import { SalesChart } from "@/components/dashboard/sales-chart";
import {
  buildChartSeries,
  formatDateTime,
  formatRupiah,
  getDashboardSummary,
  type DashboardSummary,
} from "@/lib/dashboard";
import { signOut } from "./signout";

const quickActions = [
  {
    label: "POS Kasir",
    desc: "Buka transaksi penjualan cepat",
    href: "/dashboard?modul=pos",
    icon: ShoppingCart,
    color: "bg-blue-600 text-white",
  },
  {
    label: "Produk & Stok",
    desc: "Kelola katalog, SKU & barcode",
    href: "/dashboard?modul=produk",
    icon: Package,
    color: "bg-slate-900 text-white",
  },
  {
    label: "Pembelian (PO)",
    desc: "Buat PO & penerimaan barang",
    href: "/dashboard?modul=pembelian",
    icon: ShoppingBag,
    color: "bg-emerald-600 text-white",
  },
  {
    label: "Laporan",
    desc: "Laba rugi, neraca & arus kas",
    href: "/dashboard?modul=laporan",
    icon: BarChart3,
    color: "bg-amber-600 text-white",
  },
];

const documentLabels = { sale: "Penjualan", purchase: "Pembelian" };
const statusLabels = { draft: "Draft", posted: "Terposting", void: "Dibatalkan" };
const statusIcons = { draft: Clock, posted: CheckCircle2, void: XCircle };

function buildKpiCards(summary: DashboardSummary | null) {
  const today = summary?.daily.find((row) => row.day === summary.today);
  const sales = today?.sales ?? 0;
  const profit = sales - (today?.cogs ?? 0);
  const margin = sales > 0 ? `Margin ${Math.round((profit / sales) * 100)}%` : "Margin –";

  const access = summary?.access;

  return [
    {
      visible: access?.sales ?? true,
      title: access && !access.allSales ? "Penjualan Saya Hari Ini" : "Penjualan Hari Ini",
      value: summary ? formatRupiah(sales) : "–",
      change: summary ? `${today?.transactions ?? 0} transaksi` : "",
      desc: "Terposting, di luar pajak",
      icon: ShoppingCart,
      accent: "bg-blue-50 text-blue-600 ring-blue-100",
    },
    {
      visible: access?.financials ?? true,
      title: "Laba Kotor Hari Ini",
      value: summary ? formatRupiah(profit) : "–",
      change: summary ? margin : "",
      desc: "Penjualan dikurangi HPP FIFO",
      icon: TrendingUp,
      accent: "bg-emerald-50 text-emerald-600 ring-emerald-100",
    },
    {
      visible: access?.financials ?? true,
      title: "Nilai Persediaan",
      value: summary ? formatRupiah(summary.inventory.value) : "–",
      change: summary ? `${summary.inventory.activeProducts} SKU aktif` : "",
      desc: "Stok seluruh gudang",
      icon: Boxes,
      accent: "bg-amber-50 text-amber-600 ring-amber-100",
    },
    {
      visible: access?.financials ?? true,
      title: "Kas & Bank",
      value: summary?.cash.accounts ? formatRupiah(summary.cash.balance) : "–",
      change: summary
        ? summary.cash.accounts
          ? `${summary.cash.accounts} akun`
          : "Belum diatur"
        : "",
      desc: "Saldo jurnal terposting",
      icon: Landmark,
      accent: "bg-violet-50 text-violet-600 ring-violet-100",
    },
  ].filter((card) => card.visible);
}

function buildInventoryHighlights({ inventory, access }: DashboardSummary) {
  return [
    {
      visible: true,
      label: "Total Produk Aktif",
      value: `${inventory.activeProducts} SKU`,
      status: inventory.activeProducts ? "Aktif" : "Belum ada",
      ok: inventory.activeProducts > 0,
    },
    {
      visible: true,
      label: "Produk Stok Kosong",
      value: `${inventory.outOfStock} item`,
      status: inventory.outOfStock ? "Perlu restok" : "Tidak ada",
      ok: inventory.outOfStock === 0,
    },
    {
      visible: access.financials,
      label: "Layer Biaya FIFO Aktif",
      value: `${inventory.layers} layer`,
      status: inventory.layers ? "Aktif" : "Belum ada",
      ok: inventory.layers > 0,
    },
    {
      visible: true,
      label: "Gudang & Cabang",
      value: `${inventory.warehouses} gudang · ${inventory.branches} cabang`,
      status: inventory.warehouses && inventory.branches ? "Aktif" : "Perlu setup",
      ok: inventory.warehouses > 0 && inventory.branches > 0,
    },
  ].filter((item) => item.visible);
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ modul?: string | string[] }>;
}) {
  const { modul } = await searchParams;
  const activeModule = findModule(Array.isArray(modul) ? modul[0] : modul);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membership, error: membershipError } = await supabase
    .schema("ezyerp")
    .from("memberships")
    .select("tenant_id, role, tenants(name)")
    .eq("user_id", user.id)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  if (membershipError) console.error("Gagal memuat membership:", membershipError.message);

  const tenantRelation = membership?.tenants as { name?: string } | { name?: string }[] | null;
  const tenantName = Array.isArray(tenantRelation)
    ? (tenantRelation[0]?.name ?? "Belum ada perusahaan")
    : (tenantRelation?.name ?? "Belum ada perusahaan");
  const userRole = membership?.role ?? "Belum ada role";
  const userEmail = user.email ?? "Pengguna";

  const summary =
    membership && !activeModule ? await getDashboardSummary(supabase, membership.tenant_id) : null;
  const notice =
    membershipError || (membership && !summary)
      ? "Data dashboard gagal dimuat. Coba muat ulang halaman."
      : !membership
        ? "Akun Anda belum terhubung ke perusahaan mana pun. Hubungi admin untuk mendapatkan akses."
        : null;

  // Saat data gagal dimuat semua panel tetap tampil; database tetap yang membatasi datanya.
  const access = summary?.access;
  const kpiCards = buildKpiCards(summary);
  const showSales = access?.sales ?? true;
  const showStock = access?.stock ?? true;
  const showDocuments = !access || access.sales || access.purchases;

  const recentTransactions = (summary?.recent ?? []).map((doc) => ({
    id: doc.id,
    docNo: doc.doc_no,
    type: documentLabels[doc.kind],
    partner: doc.partner ?? (doc.kind === "sale" ? "Pelanggan umum" : "–"),
    status: statusLabels[doc.status],
    StatusIcon: statusIcons[doc.status],
    total: formatRupiah(doc.total),
    date: formatDateTime(doc.created_at, summary!.timezone),
  }));

  return (
    <ErpShell
      tenantName={tenantName}
      userEmail={userEmail}
      userRole={userRole}
      signOutAction={signOut}
    >
      {activeModule ? (
        <ModulePlaceholder module={activeModule} />
      ) : (
        <div className="space-y-6">
          {/* Workspace Banner */}
          <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                  Workspace
                </span>
                <span className="text-xs font-medium text-slate-500">
                  Multi-Tenant ERP · Valuasi FIFO
                </span>
              </div>
              <h2 className="mt-1.5 truncate text-xl font-bold text-slate-900 sm:text-2xl">
                {tenantName}
              </h2>
              <p className="mt-0.5 truncate text-xs text-slate-500 sm:text-sm">
                {userEmail} · Role <span className="font-semibold capitalize">{userRole}</span>
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex sm:shrink-0">
              <Link
                href="/dashboard?modul=pos"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
              >
                <ShoppingCart className="h-4 w-4" />
                <span>Buka POS</span>
              </Link>
              <Link
                href="/dashboard?modul=produk"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Package className="h-4 w-4" />
                <span>Tambah Produk</span>
              </Link>
            </div>
          </section>

          {notice && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>{notice}</p>
            </div>
          )}

          {/* 4-Column KPI Cards (1 col on mobile, 2 on sm, 4 on xl) */}
          {kpiCards.length > 0 && (
            <section
              aria-label="Ringkasan KPI"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              {kpiCards.map((card) => {
                const Icon = card.icon;
                return (
                  <article
                    key={card.title}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold uppercase tracking-wide text-slate-500">
                          {card.title}
                        </p>
                        <p className="mt-2 break-words text-xl font-bold tracking-tight tabular-nums 2xl:text-2xl text-slate-900">
                          {card.value}
                        </p>
                      </div>
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${card.accent}`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                    </div>
                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                      <span className="truncate text-slate-500">{card.desc}</span>
                      <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-slate-700">
                        {card.change}
                      </span>
                    </div>
                  </article>
                );
              })}
            </section>
          )}

          {/* Quick Actions: POS, Produk, Pembelian, Laporan */}
          <section aria-label="Akses Cepat">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                Akses Cepat Operasional
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.label}
                    href={action.href}
                    className="group flex min-h-14 items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition-all hover:border-blue-300 hover:shadow-sm"
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${action.color}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-slate-900 group-hover:text-blue-700">
                        {action.label}
                      </p>
                      <p className="truncate text-xs text-slate-500">{action.desc}</p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          {/* Analytics & Inventory Grid */}
          {(showSales || showStock) && (
            <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
              {showSales && (
                <div className={`min-w-0 ${showStock ? "xl:col-span-2" : "xl:col-span-3"}`}>
                  <SalesChart
                    series={summary ? buildChartSeries(summary) : null}
                    showCost={access?.financials ?? true}
                  />
                </div>
              )}

              {/* Inventory & FIFO Summary */}
              {showStock && (
                <article
                  className={`${showSales ? "" : "xl:col-span-3"} flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-slate-900">Ringkasan Persediaan</h2>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        <Boxes className="h-3 w-3" />
                        FIFO
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Status stok dan lokasi gudang aktif.
                    </p>

                    {!summary && (
                      <p className="mt-6 text-sm text-slate-500">Data tidak tersedia.</p>
                    )}
                    <ul className="mt-4 divide-y divide-slate-100">
                      {(summary ? buildInventoryHighlights(summary) : []).map((item) => (
                        <li
                          key={item.label}
                          className="flex items-center justify-between gap-3 py-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-slate-600">
                              {item.label}
                            </p>
                            <p className="mt-0.5 text-sm font-bold text-slate-900">{item.value}</p>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
                            {item.ok ? (
                              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="h-3 w-3 text-amber-600" />
                            )}
                            {item.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              )}
            </section>
          )}

          {/* Recent Transactions Summary (Responsive: Table on md+, Stacked Cards on mobile) */}
          {showDocuments && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Ringkasan Transaksi Terbaru
                  </h2>
                  <p className="text-xs text-slate-500">
                    Dokumen terbaru yang dapat Anda akses, termasuk draft.
                  </p>
                </div>
              </div>

              {recentTransactions.length === 0 && (
                <p className="mt-4 rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
                  {summary ? "Belum ada transaksi." : "Data tidak tersedia."}
                </p>
              )}

              {/* Desktop Table */}
              <div
                className={`mt-4 hidden overflow-x-auto ${recentTransactions.length ? "md:block" : ""}`}
              >
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 pr-4">Nomor Dokumen</th>
                      <th className="px-4 py-3">Tanggal</th>
                      <th className="px-4 py-3">Jenis</th>
                      <th className="px-4 py-3">Partner</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="py-3 pl-4 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentTransactions.map((trx) => (
                      <tr key={trx.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-4 font-semibold text-slate-900">{trx.docNo}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">{trx.date}</td>
                        <td className="px-4 py-3 text-slate-600">{trx.type}</td>
                        <td className="px-4 py-3 text-slate-600">{trx.partner}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                            <trx.StatusIcon className="h-3 w-3" />
                            {trx.status}
                          </span>
                        </td>
                        <td className="py-3 pl-4 text-right font-semibold text-slate-900">
                          {trx.total}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Cards (No Horizontal Overflow) */}
              <div className="mt-4 space-y-3 md:hidden">
                {recentTransactions.map((trx) => (
                  <div
                    key={trx.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-slate-900">{trx.docNo}</span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200">
                        <trx.StatusIcon className="h-3 w-3" />
                        {trx.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {trx.type} · {trx.partner}
                    </p>
                    <div className="mt-2 flex items-center justify-between border-t border-slate-200/70 pt-2 text-xs">
                      <span className="text-slate-400">{trx.date}</span>
                      <span className="font-bold text-slate-900">{trx.total}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </ErpShell>
  );
}
