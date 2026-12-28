import {
  BarChart3,
  Boxes,
  Building2,
  CreditCard,
  LayoutDashboard,
  Package,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  label: string;
  /** Nilai ?modul= di URL; kosong berarti halaman dashboard. */
  modul?: string;
  icon: LucideIcon;
  badge?: string;
};

export const navGroups: { title: string; items: NavItem[] }[] = [
  {
    title: "Utama",
    items: [
      { label: "Dashboard", icon: LayoutDashboard },
      { label: "POS Kasir", modul: "pos", icon: ShoppingCart, badge: "Cepat" },
    ],
  },
  {
    title: "Operasional",
    items: [
      { label: "Produk & Kategori", modul: "produk", icon: Package },
      { label: "Persediaan FIFO", modul: "inventory", icon: Boxes },
      { label: "Pembelian (PO)", modul: "pembelian", icon: ShoppingBag },
      { label: "Pelanggan & Supplier", modul: "kontak", icon: Users },
    ],
  },
  {
    title: "Keuangan & Laporan",
    items: [
      { label: "Kas, Bank & Jurnal", modul: "keuangan", icon: Wallet },
      { label: "Piutang & Hutang", modul: "ap-ar", icon: CreditCard },
      { label: "Laporan Bisnis", modul: "laporan", icon: BarChart3 },
    ],
  },
  {
    title: "Sistem",
    items: [
      { label: "Cabang & Gudang", modul: "cabang", icon: Building2 },
      { label: "Pengaturan", modul: "pengaturan", icon: Settings },
    ],
  },
];

export function navHref(item: NavItem) {
  return item.modul ? `/dashboard?modul=${item.modul}` : "/dashboard";
}

export function findModule(modul?: string | null) {
  if (!modul) return undefined;
  return navGroups.flatMap((group) => group.items).find((item) => item.modul === modul);
}
