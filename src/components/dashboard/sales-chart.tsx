"use client";

import { useState } from "react";
import type { ChartSeries, PeriodKey } from "@/lib/dashboard";

const periods: { key: PeriodKey; label: string; subtitle: string }[] = [
  { key: "7d", label: "7 Hari", subtitle: "7 hari terakhir" },
  { key: "4w", label: "4 Minggu", subtitle: "4 minggu terakhir, label = awal periode 7 hari" },
  { key: "6m", label: "6 Bulan", subtitle: "6 bulan terakhir, termasuk bulan berjalan" },
];

// Ditulis manual agar hasil render server dan browser selalu sama.
function formatRupiahCompact(value: number) {
  const units: [number, string][] = [
    [1e12, "T"],
    [1e9, "M"],
    [1e6, "jt"],
    [1e3, "rb"],
  ];
  const amount = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  const unit = units.find(([size]) => amount >= size);
  if (!unit) return `${sign}Rp ${Math.round(amount)}`;
  const scaled = (amount / unit[0]).toFixed(1).replace(".0", "").replace(".", ",");
  return `${sign}Rp ${scaled} ${unit[1]}`;
}

interface SalesChartProps {
  series: ChartSeries | null;
  /** false untuk role yang tidak boleh melihat HPP dan margin. */
  showCost: boolean;
}

export function SalesChart({ series, showCost }: SalesChartProps) {
  const [period, setPeriod] = useState<PeriodKey>("7d");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const points = series?.[period] ?? [];
  const maxValue = Math.max(...points.flatMap((p) => [p.sales, p.cogs]), 1);
  const hasData = points.some((p) => p.sales !== 0 || p.cogs !== 0);
  const selected = activeIndex !== null ? points[activeIndex] : undefined;
  const shown = selected ? [selected] : points;
  const sales = shown.reduce((sum, p) => sum + p.sales, 0);
  const cogs = shown.reduce((sum, p) => sum + p.cogs, 0);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">
              {showCost ? "Grafik Penjualan & HPP" : "Grafik Penjualan Saya"}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {periods.find((p) => p.key === period)?.subtitle} · di luar pajak
          </p>
        </div>

        {/* Period Switcher - Touch Friendly */}
        <div
          className="inline-flex w-full rounded-xl bg-slate-100 p-1 sm:w-auto"
          role="group"
          aria-label="Pilih periode grafik"
        >
          {periods.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={period === key}
              onClick={() => {
                setPeriod(key);
                setActiveIndex(null);
              }}
              className={`min-h-11 flex-1 rounded-lg px-3 text-xs font-semibold transition-colors sm:flex-initial ${
                period === key
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
        <div>
          <p className="text-[11px] font-medium text-slate-500">
            {selected ? `Penjualan (${selected.label})` : "Total Penjualan"}
          </p>
          <p className="mt-0.5 text-sm font-bold text-slate-900 sm:text-base">
            {series ? formatRupiahCompact(sales) : "–"}
          </p>
        </div>
        {showCost && (
          <>
            <div>
              <p className="text-[11px] font-medium text-slate-500">
                {selected ? `HPP FIFO (${selected.label})` : "Total HPP FIFO"}
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-700 sm:text-base">
                {series ? formatRupiahCompact(cogs) : "–"}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-[11px] font-medium text-slate-500">Margin Kotor</p>
              <p className="mt-0.5 text-sm font-bold text-emerald-700 sm:text-base">
                {sales > 0 ? `${Math.round(((sales - cogs) / sales) * 100)}%` : "–"}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Bar Chart */}
      <div className="mt-5">
        {!hasData && (
          <p className="flex h-52 items-center justify-center rounded-xl bg-slate-50 px-4 text-center text-sm text-slate-500">
            {series ? "Belum ada penjualan terposting pada periode ini." : "Data tidak tersedia."}
          </p>
        )}
        <div className={`h-52 items-end gap-2 sm:gap-4 ${hasData ? "flex" : "hidden"}`}>
          {points.map((point, idx) => {
            const salesHeight = Math.max((point.sales / maxValue) * 100, 0);
            const cogsHeight = Math.max((point.cogs / maxValue) * 100, 0);
            const isSelected = activeIndex === idx;

            return (
              <button
                key={point.label}
                type="button"
                onClick={() => setActiveIndex(idx)}
                onFocus={() => setActiveIndex(idx)}
                onBlur={() => setActiveIndex(null)}
                onPointerEnter={(e) => e.pointerType === "mouse" && setActiveIndex(idx)}
                onPointerLeave={(e) => e.pointerType === "mouse" && setActiveIndex(null)}
                className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                aria-label={`${point.label}: Penjualan ${formatRupiahCompact(point.sales)}${showCost ? `, HPP ${formatRupiahCompact(point.cogs)}` : ""}`}
              >
                <div className="flex h-full w-full items-end justify-center gap-1">
                  <div
                    style={{ height: `${salesHeight}%` }}
                    className={`w-full max-w-6 rounded-t-lg transition-all ${
                      isSelected
                        ? "bg-blue-600 shadow-sm shadow-blue-600/30"
                        : "bg-blue-500/85 group-hover:bg-blue-600"
                    }`}
                  />
                  {showCost && (
                    <div
                      style={{ height: `${cogsHeight}%` }}
                      className={`w-full max-w-6 rounded-t-lg transition-all ${
                        isSelected ? "bg-slate-700" : "bg-slate-300 group-hover:bg-slate-400"
                      }`}
                    />
                  )}
                </div>
                <span
                  className={`truncate text-[11px] font-medium ${
                    isSelected ? "font-bold text-blue-700" : "text-slate-500"
                  }`}
                >
                  {point.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Legend */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
              Penjualan
            </span>
            {showCost && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-slate-300" />
                HPP (FIFO)
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
