import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, ArrowLeftRight, Boxes, CircleDollarSign, Scale, ShoppingBag, Store as StoreIcon } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import DashboardLoader from "@/components/DashboardLoader";
import InventoryLayout from "@/components/InventoryLayout";
import { formatLastStockUpdate, lastStockUpdateChangedEvent, type LastStockUpdate } from "@/lib/lastStockUpdate";
import { useDashboardTheme } from "@/components/InventoryTheme";

type Store = { storeId: string; storeNumber?: number; name: string };
type SalesReportRow = {
  storeId: string;
  storeName: string;
  productId: string;
  productName: string;
  netQuantity: number;
  totalWeightKg: number;
  totalNetSales: number;
  rowCount: number;
};
type DailySales = { date: string; netQuantity: number; totalNetSales: number; rowCount: number };
type StockProduct = { productId: string; name: string; variation: string; unit: string; quantity: number; weightKg: number; storeId?: string; storeName?: string };
type SalesReportResponse = { rows: SalesReportRow[]; dailySales: DailySales[]; message?: string };
type StockChartDatum = { productId: string; name: string; unit: string; quantity: number; weightKg: number };
type TransferTotals = { transferCount: number; totalQuantity: number; totalWeightKg: number };
type TransferSummary = { inbound: TransferTotals; outbound: TransferTotals; message?: string };

const DONUT_COLORS = ["#2563EB", "#8BBC83", "#F5C15D", "#6A7D97"];

const localDateTimeValue = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const defaultRangeStart = () => {
  const start = new Date();
  start.setDate(start.getDate() - 29);
  start.setHours(0, 0, 0, 0);
  return localDateTimeValue(start);
};
const formatNumber = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value);
const formatDecimal = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(value);
const formatMoney = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
const formatCompact = (value: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const dateLabel = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

function Panel({ title, subtitle, action, children, isLight, className = "" }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode; isLight: boolean; className?: string }) {
  return (
    <section className={`rounded-xl border ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"} ${className}`}>
      <div className={`flex flex-wrap items-start justify-between gap-3 px-5 pb-3 pt-5`}>
        <div>
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
          {subtitle && <p className={`mt-0.5 text-[13px] ${isLight ? "text-[#6A7D97]" : "text-[#6A7D97]"}`}>{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="px-5 pb-5">{children}</div>
    </section>
  );
}

export default function Admin() {
  const navigate = useNavigate();
  const { theme } = useDashboardTheme();
  const isLight = theme === "light";
  const tooltipStyle = {
    backgroundColor: isLight ? "#FFFFFF" : "#020B1F",
    border: `1px solid ${isLight ? "#F1F5F9" : "#020B1F"}`,
    borderRadius: 8,
    color: isLight ? "#020B1F" : "#F1F5F9",
    fontSize: 13,
    whiteSpace: "normal" as const,
    overflowWrap: "normal" as const,
    wordBreak: "normal" as const,
    maxWidth: "min(260px, calc(100vw - 40px))",
    boxShadow: "0 8px 24px rgba(2,11,31,0.14)",
  };
  const inputClass = `h-10 w-full rounded-lg border px-3 text-[14px] outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 ${isLight ? "border-[#6A7D97]/30 bg-white text-[#020B1F]" : "border-[#6A7D97]/30 bg-[#020B1F] text-[#F1F5F9]"}`;
  const labelClass = `mb-1.5 block text-[13px] font-medium ${isLight ? "text-[#020B1F]" : "text-[#F1F5F9]"}`;
  const mutedText = isLight ? "text-[#6A7D97]" : "text-[#6A7D97]";
  const gridStroke = "#6A7D97";
  const axisTickColor = isLight ? "#6A7D97" : "#6A7D97";
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState("");
  const [userRole, setUserRole] = useState<"admin" | "store">();
  const [canEditStockUpdate, setCanEditStockUpdate] = useState(false);
  const [rangeStart, setRangeStart] = useState(defaultRangeStart);
  const [rangeEnd, setRangeEnd] = useState(() => localDateTimeValue(new Date()));
  const [salesRows, setSalesRows] = useState<SalesReportRow[]>([]);
  const [dailySales, setDailySales] = useState<DailySales[]>([]);
  const [salesMetric, setSalesMetric] = useState<"netSales" | "netQuantity">("netSales");
  const [stockProducts, setStockProducts] = useState<StockProduct[]>([]);
  const [transferSummary, setTransferSummary] = useState<TransferSummary>({ inbound: { transferCount: 0, totalQuantity: 0, totalWeightKg: 0 }, outbound: { transferCount: 0, totalQuantity: 0, totalWeightKg: 0 } });
  const [loadingStores, setLoadingStores] = useState(true);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState("");
  const [lastStockUpdate, setLastStockUpdate] = useState<LastStockUpdate | null>(null);
  const [editingUpdate, setEditingUpdate] = useState(false);
  const [draftTime, setDraftTime] = useState("");
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadLastStockUpdate() {
      const response = await fetch("/api/inventory/last-stock-update", { credentials: "same-origin" }).catch(() => null);
      if (!response?.ok) return;
      const record = await response.json() as LastStockUpdate | null;
      if (active) setLastStockUpdate(record);
    }
    void loadLastStockUpdate();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadStores() {
      try {
        const [userResponse, storesResponse] = await Promise.all([
          fetch("/api/auth/me", { credentials: "same-origin" }),
          fetch("/api/inventory/stores", { credentials: "same-origin" }),
        ]);
        if (userResponse.status === 401 || storesResponse.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        const user = await userResponse.json() as { role?: string; storeId?: string };
        const result = await storesResponse.json() as Store[] | { message?: string };
        if (!userResponse.ok) throw new Error("Couldn't load your workspace.");
        if (!storesResponse.ok) throw new Error("message" in result ? result.message ?? "Couldn't load warehouses." : "Couldn't load warehouses.");
        if (active) {
          setUserRole(user.role === "store" ? "store" : "admin");
          setCanEditStockUpdate(user.role === "admin");
          setStores(result as Store[]);
          if (user.role === "store" && user.storeId) setStoreId(user.storeId);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load warehouses.");
      } finally {
        if (active) setLoadingStores(false);
      }
    }
    void loadStores();
    return () => { active = false; };
  }, [navigate]);

  useEffect(() => {
    if (loadingStores) return;
    const start = new Date(rangeStart);
    const end = new Date(rangeEnd);
    if (!rangeStart || !rangeEnd || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) {
      setSalesRows([]);
      setDailySales([]);
      setStockProducts([]);
      setTransferSummary({ inbound: { transferCount: 0, totalQuantity: 0, totalWeightKg: 0 }, outbound: { transferCount: 0, totalQuantity: 0, totalWeightKg: 0 } });
      setError("Choose a valid start and end date/time range.");
      setLoadingData(false);
      return;
    }

    let active = true;
    async function loadDashboardData() {
      setLoadingData(true);
      setError("");
      const endExclusive = new Date(end.getTime() + 60_000).toISOString();
      const params = new URLSearchParams({
        dateStart: start.toISOString(),
        dateEnd: endExclusive,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      if (storeId) params.set("storeId", storeId);
      const targetStores = storeId ? stores.filter((store) => store.storeId === storeId) : stores;
      const activityUrl = userRole === "store"
        ? `/api/inventory/transfers/summary?${new URLSearchParams({ dateStart: start.toISOString(), dateEnd: endExclusive })}`
        : `/api/inventory/sales/report?${params}`;
      try {
        const [activityResponse, stockByStore] = await Promise.all([
          fetch(activityUrl, { credentials: "same-origin" }),
          Promise.all(targetStores.map(async (store) => {
            const stockParams = new URLSearchParams({ storeId: store.storeId, asOfDate: endExclusive });
            const response = await fetch(`/api/inventory/closing-stocks/live-stock?${stockParams}`, { credentials: "same-origin" });
            if (response.status === 401) {
              navigate("/", { replace: true });
              throw new Error("Your session has expired.");
            }
            const result = await response.json() as StockProduct[] | { message?: string };
            if (!response.ok) throw new Error("message" in result ? result.message ?? `Couldn't load stock for ${store.name}.` : `Couldn't load stock for ${store.name}.`);
            return (result as StockProduct[]).map((product) => ({ ...product, storeId: store.storeId, storeName: store.name }));
          })),
        ]);
        if (activityResponse.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        if (userRole === "store") {
          const summary = await activityResponse.json() as TransferSummary;
          if (!activityResponse.ok) throw new Error(summary.message ?? "Couldn't load stock transfer totals.");
          if (active) setTransferSummary(summary);
        } else {
          const salesResult = await activityResponse.json() as SalesReportResponse;
          if (!activityResponse.ok) throw new Error(salesResult.message ?? "Couldn't load sales data.");
          if (active) {
            setSalesRows(salesResult.rows);
            setDailySales(salesResult.dailySales);
          }
        }
        if (active) setStockProducts(stockByStore.flat());
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load the overview dashboard.");
      } finally {
        if (active) setLoadingData(false);
      }
    }
    void loadDashboardData();
    return () => { active = false; };
  }, [loadingStores, rangeStart, rangeEnd, storeId, stores, userRole, navigate]);

  const stockByProduct = useMemo(() => {
    const totals = new Map<string, StockChartDatum>();
    for (const product of stockProducts) {
      const current = totals.get(product.productId) ?? { productId: product.productId, name: product.name, unit: product.unit, quantity: 0, weightKg: 0 };
      current.quantity += product.quantity;
      current.weightKg += product.weightKg;
      totals.set(product.productId, current);
    }
    return [...totals.values()].sort((a, b) => b.quantity - a.quantity);
  }, [stockProducts]);

  const donutData = useMemo(() => {
    const top = stockByProduct.slice(0, 3);
    const rest = stockByProduct.slice(3).reduce((total, item) => total + item.quantity, 0);
    return rest > 0 ? [...top, { productId: "others", name: "Others", unit: "", quantity: rest, weightKg: 0 }] : top;
  }, [stockByProduct]);

  const lowestStock = useMemo(() => stockByProduct.filter((item) => item.quantity > 0).slice(-6).reverse(), [stockByProduct]);

  const storeSales = useMemo(() => {
    const totals = new Map<string, { name: string; netSales: number }>();
    for (const row of salesRows) {
      const current = totals.get(row.storeId) ?? { name: row.storeName, netSales: 0 };
      current.netSales += row.totalNetSales;
      totals.set(row.storeId, current);
    }
    const list = [...totals.values()].sort((a, b) => b.netSales - a.netSales);
    const max = list[0]?.netSales ?? 0;
    return list.map((item) => ({ ...item, share: max > 0 ? (item.netSales / max) * 100 : 0 }));
  }, [salesRows]);

  const totalNetSales = salesRows.reduce((total, row) => total + row.totalNetSales, 0);
  const totalSoldQuantity = salesRows.reduce((total, row) => total + row.netQuantity, 0);
  const totalSoldWeight = salesRows.reduce((total, row) => total + row.totalWeightKg, 0);
  const totalStockQuantity = stockProducts.reduce((total, product) => total + product.quantity, 0);
  const totalStockWeight = stockProducts.reduce((total, product) => total + product.weightKg, 0);
  const totalSalesRows = salesRows.reduce((total, row) => total + row.rowCount, 0);
  const selectedStoreName = stores.find((store) => store.storeId === storeId)?.name ?? (userRole === "store" ? "Assigned warehouse" : "All stores / warehouses");
  const loading = loadingStores || loadingData;

  const metrics = userRole === "store" ? [
    { label: "Live stock", value: formatNumber(totalStockQuantity), detail: `${formatDecimal(totalStockWeight)} kg at range end`, icon: Boxes },
    { label: "Stock received", value: formatNumber(transferSummary.inbound.totalQuantity), detail: `${formatNumber(transferSummary.inbound.transferCount)} transfers · ${formatDecimal(transferSummary.inbound.totalWeightKg)} kg`, icon: ArrowLeftRight },
    { label: "Stock sent", value: formatNumber(transferSummary.outbound.totalQuantity), detail: `${formatNumber(transferSummary.outbound.transferCount)} transfers · ${formatDecimal(transferSummary.outbound.totalWeightKg)} kg`, icon: ArrowLeftRight },
  ] : [
    { label: "Net sales", value: formatMoney(totalNetSales), detail: `${formatNumber(totalSalesRows)} imported sale rows`, icon: CircleDollarSign },
    { label: "Quantity sold", value: formatNumber(totalSoldQuantity), detail: "Within selected range", icon: ShoppingBag },
    { label: "Weight sold", value: `${formatDecimal(totalSoldWeight)} kg`, detail: "Within selected range", icon: Scale },
    { label: "Live stock", value: formatNumber(totalStockQuantity), detail: `${formatDecimal(totalStockWeight)} kg at range end`, icon: Boxes },
  ];

  function applyDatePreset(days: number) {
    const start = new Date();
    start.setDate(start.getDate() - (days - 1));
    start.setHours(0, 0, 0, 0);
    setRangeStart(localDateTimeValue(start));
    setRangeEnd(localDateTimeValue(new Date()));
  }

  function openUpdateEditor() {
    setDraftTime(lastStockUpdate?.time ?? localDateTimeValue(new Date()).slice(11, 16));
    setUpdateError("");
    setEditingUpdate(true);
  }

  async function saveLastStockUpdate() {
    setSavingUpdate(true);
    setUpdateError("");
    try {
      const response = await fetch("/api/inventory/last-stock-update", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: localDateTimeValue(new Date()).slice(0, 10), time: draftTime }),
      });
      const result = await response.json() as LastStockUpdate | { message?: string };
      if (!response.ok) throw new Error("message" in result ? result.message ?? "Couldn't save the time." : "Couldn't save the time.");
      setLastStockUpdate(result as LastStockUpdate);
      window.dispatchEvent(new Event(lastStockUpdateChangedEvent));
      setEditingUpdate(false);
    } catch (saveError) {
      setUpdateError(saveError instanceof Error ? saveError.message : "Couldn't save the time.");
    } finally {
      setSavingUpdate(false);
    }
  }

  const primaryButton = `inline-flex h-10 items-center gap-2 rounded-lg px-4 text-[14px] font-semibold transition-colors ${isLight ? "bg-[#2563EB] text-white hover:bg-[#2563EB]" : "bg-[#2563EB] text-white hover:bg-[#2563EB]"}`;
  const secondaryButton = `inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-[14px] font-medium transition-colors ${isLight ? "border-[#6A7D97]/30 bg-white text-[#020B1F] hover:bg-[#F1F5F9]" : "border-[#6A7D97]/30 bg-[#020B1F] text-[#F1F5F9] hover:bg-[#020B1F]"}`;

  return (
    <InventoryLayout>
      <section className="mx-auto w-full max-w-[1360px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h1 className="text-[24px] font-bold tracking-[-0.02em] sm:text-[28px]">{userRole === "store" ? "Warehouse overview" : "Welcome back"}</h1>
            <p className={`mt-1 text-[15px] ${mutedText}`}>{userRole === "store" ? `Your warehouse · ${selectedStoreName}` : "Here is what is happening with your inventory today."}</p>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
            {canEditStockUpdate && <div className={`rounded-lg border px-4 py-2.5 ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>
              <p className={`text-[12px] font-medium ${mutedText}`}>Last stock update</p>
              {editingUpdate ? (
                <div className="mt-1 flex flex-wrap items-start gap-2">
                  <div className="w-36"><input type="time" aria-label="Last stock update time" value={draftTime} onChange={(event) => setDraftTime(event.target.value)} className={inputClass} /></div>
                  <button type="button" onClick={saveLastStockUpdate} disabled={savingUpdate || !draftTime} className={`${primaryButton} h-10 px-3 disabled:opacity-60`}>{savingUpdate ? "Saving…" : "Save"}</button>
                  <button type="button" onClick={() => setEditingUpdate(false)} className={`${secondaryButton} px-3`}>Cancel</button>
                  {updateError && <p role="alert" className="w-full text-[12px] text-[#dc2626]">{updateError}</p>}
                </div>
              ) : (
                <div className="mt-0.5 flex items-center gap-3">
                  <p className="text-[16px] font-semibold tabular-nums">{lastStockUpdate ? formatLastStockUpdate(lastStockUpdate) : "Not set"}</p>
                  {canEditStockUpdate && <button type="button" onClick={openUpdateEditor} className="inline-flex min-h-10 items-center text-[13px] font-semibold text-[#2563EB] hover:underline sm:min-h-0">Update</button>}
                </div>
              )}
            </div>}
          <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
            {userRole !== "store" && <Link to="/dashboard/sales-report" className={`${secondaryButton} justify-center`}><ShoppingBag size={16} />Sales report</Link>}
            <Link to="/dashboard/live-stock" className={`${primaryButton} justify-center`}><Activity size={16} />Live stock</Link>
          </div>
          </div>
        </div>

        <div className={`grid gap-4 rounded-xl border p-5 sm:grid-cols-2 ${userRole === "store" ? "xl:grid-cols-3" : "xl:grid-cols-4"} ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>
          {userRole !== "store" && <div><label htmlFor="overviewStore" className={labelClass}>Store / Warehouse</label><select id="overviewStore" value={storeId} onChange={(event) => setStoreId(event.target.value)} disabled={loadingStores} className={`${inputClass} appearance-none disabled:opacity-60`}><option value="">All stores / warehouses</option>{stores.map((store) => <option key={store.storeId} value={store.storeId}>{store.name}{store.storeNumber ? ` · ${store.storeNumber}` : ""}</option>)}</select></div>}
          <div><label htmlFor="overviewStart" className={labelClass}>From date &amp; time</label><input id="overviewStart" required type="datetime-local" step="60" value={rangeStart} max={rangeEnd || undefined} onChange={(event) => setRangeStart(event.target.value)} className={inputClass} /></div>
          <div><label htmlFor="overviewEnd" className={labelClass}>To date &amp; time</label><input id="overviewEnd" required type="datetime-local" step="60" value={rangeEnd} min={rangeStart || undefined} onChange={(event) => setRangeEnd(event.target.value)} className={inputClass} /></div>
          <div className="flex items-end gap-2">
            {([["Today", 1], ["7 days", 7], ["30 days", 30]] as const).map(([label, days]) => <button key={label} type="button" onClick={() => applyDatePreset(days)} className={`${secondaryButton} h-10 flex-1 justify-center px-2`}>{label}</button>)}
          </div>
        </div>

        {error && <p role="alert" className={`rounded-lg border px-4 py-3 text-[14px] ${isLight ? "border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]" : "border-[#7f1d1d] bg-[#2a0e10] text-[#fca5a5]"}`}>{error}</p>}

        <div className={`grid gap-4 sm:grid-cols-2 ${userRole === "store" ? "xl:grid-cols-3" : "xl:grid-cols-4"}`}>
          {metrics.map(({ label, value, detail, icon: Icon }) => (
            <article key={label} className={`rounded-xl border p-5 ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>
              <div className="flex items-center justify-between gap-3">
                <p className={`text-[14px] font-medium ${mutedText}`}>{label}</p>
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${isLight ? "bg-[#2563EB]/10 text-[#2563EB]" : "bg-[#2563EB]/20 text-[#2563EB]"}`}><Icon size={18} /></span>
              </div>
              <p className="mt-3 break-words text-[26px] font-bold tracking-[-0.02em] tabular-nums 2xl:text-[30px]">{loading ? "—" : value}</p>
              <p className={`mt-1 text-[13px] ${mutedText}`}>{loading ? "Loading…" : detail}</p>
            </article>
          ))}
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          {userRole === "store" ? (
            <Panel title="Incoming vs outgoing stock" subtitle={`Transfer totals · ${selectedStoreName}`} isLight={isLight} className="xl:col-span-2">
              {loading ? <DashboardLoader className="h-[300px]" /> : !transferSummary.inbound.totalQuantity && !transferSummary.outbound.totalQuantity ? <div className={`flex h-[300px] items-center justify-center text-[14px] ${mutedText}`}>No transfers in this range.</div> : (
                <div className="grid h-[300px] content-center gap-6 sm:grid-cols-2">
                  {[{ label: "Received", value: transferSummary.inbound.totalQuantity, color: "#8BBC83" }, { label: "Sent", value: transferSummary.outbound.totalQuantity, color: "#F5C15D" }].map((item) => {
                    const max = Math.max(transferSummary.inbound.totalQuantity, transferSummary.outbound.totalQuantity, 1);
                    return (
                      <div key={item.label}>
                        <div className="flex items-baseline justify-between"><span className="text-[14px] font-medium">{item.label}</span><span className="text-[20px] font-bold tabular-nums">{formatNumber(item.value)}</span></div>
                        <div className={`mt-3 h-3 w-full overflow-hidden rounded-full ${isLight ? "bg-[#F1F5F9]" : "bg-[#6A7D97]/30"}`}><div className="h-full rounded-full" style={{ width: `${(item.value / max) * 100}%`, backgroundColor: item.color }} /></div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Panel>
          ) : (
            <Panel title="Sales overview" subtitle={salesMetric === "netSales" ? "Net sales by date in the selected range" : "Quantity sold by date in the selected range"} isLight={isLight} className="xl:col-span-2" action={<div role="group" aria-label="Sales metric" className={`flex shrink-0 rounded-lg border p-0.5 ${isLight ? "border-[#6A7D97]/30 bg-[#F1F5F9]" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>{(["netSales", "netQuantity"] as const).map((metric) => <button key={metric} type="button" aria-pressed={salesMetric === metric} onClick={() => setSalesMetric(metric)} className={`rounded-md px-3 py-2.5 text-[13px] font-medium transition-colors sm:py-1.5 ${salesMetric === metric ? "bg-[#2563EB] text-white" : isLight ? "text-[#020B1F] hover:text-[#020B1F]" : "text-[#F1F5F9] hover:text-white"}`}>{metric === "netSales" ? "Net sales" : "Quantity"}</button>)}</div>}>
              {loading ? <DashboardLoader className="h-[300px]" /> : !dailySales.length ? <div className={`flex h-[300px] items-center justify-center text-[14px] ${mutedText}`}>No sales in this range.</div> : (
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailySales} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
                      <CartesianGrid stroke={gridStroke} strokeOpacity={0.25} vertical={false} />
                      <XAxis dataKey="date" tickFormatter={dateLabel} minTickGap={24} tick={{ fill: axisTickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                      <YAxis tickFormatter={formatCompact} tick={{ fill: axisTickColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                      <Tooltip cursor={{ fill: "#2563EB", fillOpacity: 0.08 }} contentStyle={tooltipStyle} itemStyle={{ whiteSpace: "normal", overflowWrap: "normal", wordBreak: "normal" }} labelStyle={{ whiteSpace: "normal", overflowWrap: "normal", wordBreak: "normal" }} labelFormatter={(value) => dateLabel(String(value))} formatter={(value) => [salesMetric === "netSales" ? formatMoney(Number(value)) : formatNumber(Number(value)), salesMetric === "netSales" ? "Net sales" : "Quantity sold"]} />
                      <Bar dataKey={salesMetric === "netSales" ? "totalNetSales" : "netQuantity"} fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={56} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>
          )}

          <Panel title="Stock by product" subtitle={`Top products · ${selectedStoreName}`} isLight={isLight}>
            {loading ? <DashboardLoader className="h-[300px]" /> : !donutData.length ? <div className={`flex h-[300px] items-center justify-center text-[14px] ${mutedText}`}>No stock recorded.</div> : (
              <div className="flex flex-col items-center gap-4">
                <div className="relative h-[200px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={donutData} dataKey="quantity" nameKey="name" innerRadius="62%" outerRadius="90%" paddingAngle={2} stroke="none">
                        {donutData.map((item, index) => <Cell key={item.productId} fill={DONUT_COLORS[index % DONUT_COLORS.length]} />)}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                    <div><p className="text-[22px] font-bold tabular-nums">{formatNumber(totalStockQuantity)}</p><p className={`text-[12px] ${mutedText}`}>Total units</p></div>
                  </div>
                </div>
                <ul className="w-full space-y-2">
                  {donutData.map((item, index) => (
                    <li key={item.productId} className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="flex min-w-0 items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: DONUT_COLORS[index % DONUT_COLORS.length] }} /><span className="truncate">{item.name}</span></span>
                      <span className="shrink-0 font-semibold tabular-nums">{totalStockQuantity ? `${Math.round((item.quantity / totalStockQuantity) * 100)}%` : "0%"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>
        </div>

        <div className="grid gap-4 xl:grid-cols-3">
          <Panel title="Stock on hand" subtitle="Products with the least quantity in the selected warehouse" isLight={isLight} className="xl:col-span-2" action={<Link to="/dashboard/live-stock" className={`text-[14px] font-semibold ${isLight ? "text-[#2563EB] hover:text-[#2563EB]" : "text-[#2563EB] hover:text-white"}`}>View live stock</Link>}>
            {loading ? <DashboardLoader className="h-[200px]" /> : !lowestStock.length ? <div className={`flex h-[200px] items-center justify-center text-[14px] ${mutedText}`}>No stock to show.</div> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-[14px]">
                  <thead className={`text-[13px] font-semibold ${mutedText}`}>
                    <tr className={`border-b ${isLight ? "border-[#6A7D97]/30" : "border-[#6A7D97]/30"}`}>
                      <th className="py-3 pr-4 font-semibold">Product</th>
                      <th className="py-3 pr-4 text-right font-semibold">Quantity</th>
                      <th className="py-3 pr-4 text-right font-semibold">Weight</th>
                      <th className="py-3 text-right font-semibold">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lowestStock.map((item) => (
                      <tr key={item.productId} className={`border-b last:border-0 ${isLight ? "border-[#F1F5F9]" : "border-[#6A7D97]/30"}`}>
                        <td className="py-3 pr-4 font-medium">{item.name}</td>
                        <td className="py-3 pr-4 text-right tabular-nums">{formatNumber(item.quantity)} <span className={mutedText}>{item.unit}</span></td>
                        <td className="py-3 pr-4 text-right tabular-nums">{formatDecimal(item.weightKg)} kg</td>
                        <td className="py-3 text-right tabular-nums">{totalStockQuantity ? `${((item.quantity / totalStockQuantity) * 100).toFixed(1)}%` : "0%"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          {userRole === "store" ? (
            <Panel title="Transfer activity" subtitle="Totals for the selected range" isLight={isLight}>
              <ul className="space-y-4">
                <li className="flex items-center gap-3"><span className={`grid h-10 w-10 place-items-center rounded-lg ${isLight ? "bg-[#2563EB]/10 text-[#2563EB]" : "bg-[#8BBC83]/20 text-[#8BBC83]"}`}><ArrowLeftRight size={18} /></span><div><p className="text-[14px] font-semibold">{formatNumber(transferSummary.inbound.transferCount)} inbound transfers</p><p className={`text-[13px] ${mutedText}`}>{formatNumber(transferSummary.inbound.totalQuantity)} units received</p></div></li>
                <li className="flex items-center gap-3"><span className={`grid h-10 w-10 place-items-center rounded-lg ${isLight ? "bg-[#F5C15D]/15 text-[#F5C15D]" : "bg-[#F5C15D]/20 text-[#F5C15D]"}`}><ArrowLeftRight size={18} /></span><div><p className="text-[14px] font-semibold">{formatNumber(transferSummary.outbound.transferCount)} outbound transfers</p><p className={`text-[13px] ${mutedText}`}>{formatNumber(transferSummary.outbound.totalQuantity)} units sent</p></div></li>
              </ul>
            </Panel>
          ) : (
            <Panel title="Sales by warehouse" subtitle="Net sales in the selected range" isLight={isLight}>
              {loading ? <DashboardLoader className="h-[200px]" /> : !storeSales.length ? <div className={`flex h-[200px] items-center justify-center text-[14px] ${mutedText}`}>No sales in this range.</div> : (
                <ul className="space-y-4">
                  {storeSales.map((item) => (
                    <li key={item.name}>
                      <div className="flex items-center justify-between gap-3 text-[14px]"><span className="flex min-w-0 items-center gap-2"><StoreIcon size={15} className={isLight ? "text-[#6A7D97]" : "text-[#6A7D97]"} /><span className="truncate font-medium">{item.name}</span></span><span className="shrink-0 font-semibold tabular-nums">{formatMoney(item.netSales)}</span></div>
                      <div className={`mt-2 h-2 w-full overflow-hidden rounded-full ${isLight ? "bg-[#F1F5F9]" : "bg-[#6A7D97]/30"}`}><div className="h-full rounded-full bg-[#2563EB]" style={{ width: `${item.share}%` }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      </section>
    </InventoryLayout>
  );
}
