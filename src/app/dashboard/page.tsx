import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { signOut } from "./signout";
const metrics = [
  ["Penjualan hari ini", "Rp 0", "Dari transaksi terposting"],
  ["Laba kotor", "Rp 0", "HPP berbasis FIFO"],
  ["Piutang pelanggan", "Rp 0", "Saldo belum tertagih"],
  ["Hutang supplier", "Rp 0", "Saldo belum dibayar"],
  ["Nilai persediaan", "Rp 0", "Nilai biaya FIFO"],
  ["Kas & bank", "Rp 0", "Saldo akun kas/bank"]
];
export default async function DashboardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: membership } = await supabase.from("memberships")
    .select("tenant_id, role, tenants(name)").eq("user_id", user.id).eq("is_active", true).limit(1).maybeSingle();
  return <main className="min-h-screen">
    <header className="flex items-center justify-between border-b bg-white px-5 py-4 md:px-8">
      <div><p className="text-xs font-bold tracking-widest text-blue-700">BUSINESS MANAGEMENT</p><h1 className="text-xl font-bold">e-ERP</h1></div>
      <form action={signOut}><button className="rounded-lg border px-4 py-2 text-sm">Keluar</button></form>
    </header>
    <div className="mx-auto max-w-7xl p-5 md:p-8 space-y-7">
      <section><p className="text-sm text-slate-500">Workspace</p><h2 className="text-2xl font-bold">{(membership?.tenants as any)?.name ?? "Belum ada perusahaan"}</h2><p className="mt-1 text-sm text-slate-500">{user.email} · {membership?.role ?? "Belum memiliki membership"}</p></section>
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{metrics.map(([title,value,desc])=><article key={title} className="rounded-xl border bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">{title}</p><p className="mt-3 text-2xl font-bold">{value}</p><p className="mt-1 text-xs text-slate-400">{desc}</p></article>)}</section>
      <section className="grid gap-4 lg:grid-cols-3">
        <article className="rounded-xl border bg-white p-5 lg:col-span-2"><h3 className="font-semibold">Aktivitas bisnis</h3><div className="mt-8 grid h-40 place-items-center rounded-lg bg-slate-50 text-sm text-slate-400">Grafik penjualan akan tampil setelah modul transaksi diaktifkan.</div></article>
        <article className="rounded-xl border bg-white p-5"><h3 className="font-semibold">Modul ERP</h3><ul className="mt-4 space-y-3 text-sm text-slate-600">{["POS & Penjualan","Pembelian & Supplier","Inventory FIFO","Produksi","HR & Payroll","Accounting"].map(x=><li key={x} className="flex justify-between"><span>{x}</span><span className="text-xs text-amber-600">Tahap berikutnya</span></li>)}</ul></article>
      </section>
      <p className="text-xs text-slate-400">Dashboard starter · Angka nol adalah placeholder, bukan data keuangan aktual.</p>
    </div>
  </main>;
}
