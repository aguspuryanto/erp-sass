import { z } from "zod";
import type { createClient } from "@/lib/supabase/server";

const summarySchema = z.object({
  today: z.string(),
  timezone: z.string(),
  daily: z.array(
    z.object({ day: z.string(), transactions: z.number(), sales: z.number(), cogs: z.number() }),
  ),
  inventory: z.object({
    value: z.number(),
    layers: z.number(),
    activeProducts: z.number(),
    outOfStock: z.number(),
    warehouses: z.number(),
    branches: z.number(),
  }),
  cash: z.object({ accounts: z.number(), balance: z.number() }),
  recent: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["sale", "purchase"]),
      doc_no: z.string(),
      partner: z.string().nullable(),
      status: z.enum(["draft", "posted", "void"]),
      total: z.number(),
      created_at: z.string(),
    }),
  ),
});

const accessSchema = z.object({
  sales: z.boolean(),
  allSales: z.boolean(),
  /** HPP, laba, nilai persediaan, dan kas. */
  financials: z.boolean(),
  stock: z.boolean(),
  purchases: z.boolean(),
});

export type DashboardAccess = z.infer<typeof accessSchema>;
export type DashboardSummary = z.infer<typeof summarySchema> & { access: DashboardAccess };
export type PeriodKey = "7d" | "4w" | "6m";
export type ChartPoint = { label: string; sales: number; cogs: number };
export type ChartSeries = Record<PeriodKey, ChartPoint[]>;

/** Mengembalikan null bila data gagal dimuat, agar UI tidak menampilkan nol palsu. */
export async function getDashboardSummary(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string,
): Promise<DashboardSummary | null> {
  const db = supabase.schema("ezyerp");
  const [summary, access] = await Promise.all([
    db.rpc("dashboard_summary", { p_tenant: tenantId }),
    db.rpc("dashboard_access", { p_tenant: tenantId }),
  ]);
  const error = summary.error ?? access.error;
  if (error) {
    console.error("Gagal memuat ringkasan dashboard:", error.message);
    return null;
  }
  const parsed = summarySchema.extend({ access: accessSchema }).safeParse({
    ...summary.data,
    access: access.data,
  });
  if (!parsed.success) {
    console.error("Format ringkasan dashboard tidak dikenal:", parsed.error.message);
    return null;
  }
  return parsed.data;
}

// Tanggal diolah sebagai UTC karena SQL sudah mengubahnya ke zona waktu perusahaan.
const formatDay = (date: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("id-ID", { ...options, timeZone: "UTC" }).format(date);

export function buildChartSeries({ today, daily }: DashboardSummary): ChartSeries {
  const end = new Date(`${today}T00:00:00Z`);
  const daysAgo = (n: number) => new Date(end.getTime() - n * 86_400_000);
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  const total = (label: string, from: string, to: string): ChartPoint => {
    const rows = daily.filter((row) => row.day >= from && row.day <= to);
    return {
      label,
      sales: rows.reduce((sum, row) => sum + row.sales, 0),
      cogs: rows.reduce((sum, row) => sum + row.cogs, 0),
    };
  };

  return {
    "7d": [6, 5, 4, 3, 2, 1, 0].map((n) => {
      const day = daysAgo(n);
      return total(formatDay(day, { weekday: "short" }), iso(day), iso(day));
    }),
    "4w": [3, 2, 1, 0].map((n) => {
      const from = daysAgo(n * 7 + 6);
      return total(
        formatDay(from, { day: "numeric", month: "short" }),
        iso(from),
        iso(daysAgo(n * 7)),
      );
    }),
    "6m": [5, 4, 3, 2, 1, 0].map((n) => {
      const month = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - n, 1));
      const key = iso(month).slice(0, 7);
      return total(formatDay(month, { month: "short" }), `${key}-01`, `${key}-31`);
    }),
  };
}

export function formatRupiah(value: number) {
  const digits = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(
    Math.abs(value),
  );
  return `${value < 0 ? "-" : ""}Rp ${digits}`;
}

export function formatDateTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}
