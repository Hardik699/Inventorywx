import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Boxes, LoaderCircle, MapPin, Receipt, Scale, ShoppingBag } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import InventoryLayout from "@/components/InventoryLayout";
import { useDashboardTheme } from "@/components/InventoryTheme";

type DashboardBucket = { label: string; rows: number; quantity: number; weightKg: number; saleValue: number };
type WebsiteOrderDashboard = {
  importCount: number;
  saleValueAvailable: boolean;
  warehouseOptions: string[];
  totals: { rows: number; quantity: number; weightKg: number; saleValue: number; warehouses: number; products: number };
  daily: DashboardBucket[];
  bookingDaily: DashboardBucket[];
  warehouses: DashboardBucket[];
  deliveryTypes: DashboardBucket[];
  products: DashboardBucket[];
  message?: string;
};

const DONUT_COLORS = ["#2563EB", "#8BBC83", "#F5C15D", "#6A7D97", "#e58b7e", "#7C3AED"];
const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const formatNumber = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value);
const formatAmount = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
const formatDecimal = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
const formatPercent = (value: number) => `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value)}%`;
const shortDate = (value: string) => {
  if (!isoDatePattern.test(value)) return value;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};

function Panel({ title, subtitle, children, isLight, className = "" }: { title: string; subtitle?: string; children: ReactNode; isLight: boolean; className?: string }) {
  return (
    <section className={`rounded-xl border ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"} ${className}`}>
      <div className="px-5 pb-3 pt-5">
        <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[13px] text-[#6A7D97]">{subtitle}</p>}
      </div>
      <div className="px-5 pb-5">{children}</div>
    </section>
  );
}

const PAGE_SIZES = [10, 20, 30, 50];

function SingleLineTick({ x = 0, y = 0, payload }: { x?: number; y?: number; payload?: { value: string } }) {
  const label = payload?.value ?? "";
  const shortLabel = label.length > 24 ? `${label.slice(0, 24)}…` : label;
  return (
    <text x={x} y={y} dy={4} textAnchor="end" fill="#6A7D97" fontSize={12}>
      <title>{label}</title>
      {shortLabel}
    </text>
  );
}

function PaginatedTable<T>({ rows, rowKey, head, renderRow, foot, minWidth, isLight, tableBorder }: {
  rows: T[];
  rowKey: (row: T) => string;
  head: ReactNode;
  renderRow: (row: T) => ReactNode;
  foot?: ReactNode;
  minWidth: number;
  isLight: boolean;
  tableBorder: string;
}) {
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const visibleRows = rows.slice(start, start + pageSize);
  const windowStart = Math.max(1, Math.min(currentPage - 2, pageCount - 4));
  const windowEnd = Math.min(pageCount, windowStart + 4);
  const pageNumbers = Array.from({ length: windowEnd - windowStart + 1 }, (_, index) => windowStart + index);
  const buttonClass = "min-h-10 rounded-md border border-[#6A7D97]/30 px-3 text-[13px] disabled:opacity-40 sm:min-h-0 sm:py-1.5";

  return (
    <>
      <div className={`overflow-x-auto rounded-lg border ${tableBorder}`}>
        <table className="w-full text-left text-[14px]" style={{ minWidth }}>
          <thead className={`border-b text-[12px] uppercase tracking-[0.08em] text-[#6A7D97] ${tableBorder}`}>{head}</thead>
          <tbody>
            {visibleRows.map((row) => (
              <Fragment key={rowKey(row)}>{renderRow(row)}</Fragment>
            ))}
          </tbody>
          {foot && <tfoot className="font-semibold">{foot}</tfoot>}
        </table>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <label className="flex items-center gap-2 text-[#6A7D97]">
          Rows per page
          <select
            value={pageSize}
            onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}
            style={{ colorScheme: isLight ? "light" : "dark" }}
            className="min-h-10 rounded-md border border-[#6A7D97]/30 bg-transparent px-2 text-current sm:min-h-0 sm:py-1.5"
          >
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-2 text-[#6A7D97]">
            Showing {rows.length === 0 ? 0 : start + 1}-{Math.min(start + pageSize, rows.length)} of {rows.length}
          </span>
          <button type="button" className={buttonClass} disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Prev</button>
          {pageNumbers.map((number) => (
            <button
              key={number}
              type="button"
              onClick={() => setPage(number)}
              className={`${buttonClass} ${number === currentPage ? "border-[#2563EB] bg-[#2563EB] text-white" : ""}`}
            >
              {number}
            </button>
          ))}
          <button type="button" className={buttonClass} disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
        </div>
      </div>
    </>
  );
}

export default function WebsiteDashboard() {
  const { theme } = useDashboardTheme();
  const isLight = theme === "light";
  const [data, setData] = useState<WebsiteOrderDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedWarehouses, setSelectedWarehouses] = useState<string[]>([]);
  const [orderType, setOrderType] = useState("");
  const tooltipStyle = {
    backgroundColor: isLight ? "#FFFFFF" : "#020B1F",
    border: `1px solid ${isLight ? "#F1F5F9" : "#020B1F"}`,
    borderRadius: 8,
    color: isLight ? "#020B1F" : "#F1F5F9",
    fontSize: 13,
    boxShadow: "0 8px 24px rgba(2,11,31,0.14)",
  };
  const axisTick = { fill: "#6A7D97", fontSize: 12 };
  const mutedText = "text-[#6A7D97]";
  const tableBorder = "border-[#6A7D97]/20";

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    if (orderType) params.set("orderType", orderType);
    selectedWarehouses.forEach((warehouse) => params.append("warehouse", warehouse));
    const query = params.toString();
    (async () => {
      try {
        const response = await fetch(`/api/inventory/website-orders/dashboard${query ? `?${query}` : ""}`, { credentials: "same-origin" });
        const result = await response.json() as WebsiteOrderDashboard;
        if (!response.ok) throw new Error(result.message ?? "Couldn't load the website dashboard.");
        if (active) {
          setData(result);
          setError("");
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load the website dashboard.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [fromDate, toDate, selectedWarehouses, orderType]);

  if (loading) {
    return (
      <InventoryLayout>
        <div className="flex min-h-[300px] items-center justify-center"><LoaderCircle size={20} className="animate-spin text-[#2563EB]" /></div>
      </InventoryLayout>
    );
  }

  if (error || !data) {
    return (
      <InventoryLayout>
        <section className="p-4 sm:p-6 lg:p-8">
          <div role="alert" className="rounded-xl border border-[#e58b7e]/40 bg-[#e58b7e]/10 px-4 py-3 text-[14px] text-[#b4493a]">{error || "Couldn't load the website dashboard."}</div>
        </section>
      </InventoryLayout>
    );
  }

  if (data.importCount === 0) {
    return (
      <InventoryLayout>
        <section className="p-4 sm:p-6 lg:p-8">
          <div className={`rounded-xl border border-[#6A7D97]/30 p-8 text-center text-[14px] ${mutedText}`}>No website order imports yet. Import an Excel file on Website Orders to see the dashboard.</div>
        </section>
      </InventoryLayout>
    );
  }

  const dailyChart = data.daily.map((bucket) => ({ ...bucket, label: shortDate(bucket.label) }));
  const bookingChart = data.bookingDaily.map((bucket) => ({ ...bucket, label: shortDate(bucket.label) }));
  const topProducts = data.products.slice(0, 10);
  const itemRows = [...data.products].sort((a, b) => b.quantity - a.quantity || b.saleValue - a.saleValue);
  const itemSaleTotal = data.products.reduce((sum, bucket) => sum + bucket.saleValue, 0);
  const itemQuantityTotal = data.products.reduce((sum, bucket) => sum + bucket.quantity, 0);
  const itemWeightTotal = data.products.reduce((sum, bucket) => sum + bucket.weightKg, 0);
  const topWarehouses = data.warehouses.slice(0, 6);
  const warehouseChartHeight = Math.max(260, topWarehouses.length * 36);
  const cards = [
    { label: "Order rows", value: formatNumber(data.totals.rows), detail: `${data.importCount} import${data.importCount === 1 ? "" : "s"}`, icon: ShoppingBag },
    { label: "Total quantity", value: formatNumber(data.totals.quantity), detail: `${data.totals.products} products`, icon: Boxes },
    { label: "Total weight", value: `${formatDecimal(data.totals.weightKg)} kg`, detail: "Where pack size is known", icon: Scale },
    { label: "Warehouses", value: formatNumber(data.totals.warehouses), detail: "Locations in orders", icon: MapPin },
  ];

  return (
    <InventoryLayout>
      <section className="space-y-6 p-4 sm:p-6 lg:p-8">
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[#6A7D97]/30 p-4">
          <label className="flex flex-col gap-1 text-[13px] text-[#6A7D97]">
            From
            <input type="date" value={fromDate} max={toDate || undefined} onChange={(event) => setFromDate(event.target.value)} style={{ colorScheme: isLight ? "light" : "dark" }} className="h-10 rounded-md border border-[#6A7D97]/30 bg-transparent px-3 text-[14px] text-current" />
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-[#6A7D97]">
            To
            <input type="date" value={toDate} min={fromDate || undefined} onChange={(event) => setToDate(event.target.value)} style={{ colorScheme: isLight ? "light" : "dark" }} className="h-10 rounded-md border border-[#6A7D97]/30 bg-transparent px-3 text-[14px] text-current" />
          </label>
          <details className="relative">
            <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-md border border-[#6A7D97]/30 px-3 text-[14px]">
              Warehouse: {selectedWarehouses.length === 0 ? "All" : `${selectedWarehouses.length} selected`}
            </summary>
            <div className={`absolute z-10 mt-2 max-h-[320px] w-[280px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border p-2 shadow-lg ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>
              {data.warehouseOptions.length === 0 && <p className={`px-2 py-1.5 text-[13px] ${mutedText}`}>No warehouses in imported orders</p>}
              {data.warehouseOptions.map((warehouse) => (
                <label key={warehouse} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[14px] hover:bg-[#6A7D97]/10">
                  <input
                    type="checkbox"
                    checked={selectedWarehouses.includes(warehouse)}
                    onChange={(event) => setSelectedWarehouses((current) => (event.target.checked ? [...current, warehouse] : current.filter((item) => item !== warehouse)))}
                  />
                  <span className="truncate">{warehouse}</span>
                </label>
              ))}
              {selectedWarehouses.length > 0 && (
                <button type="button" onClick={() => setSelectedWarehouses([])} className="mt-1 w-full rounded-md px-2 py-1.5 text-left text-[13px] text-[#2563EB] hover:bg-[#6A7D97]/10">Clear warehouses</button>
              )}
            </div>
          </details>
          <label className="flex flex-col gap-1 text-[13px] text-[#6A7D97]">
            Order type
            <select value={orderType} onChange={(event) => setOrderType(event.target.value)} style={{ colorScheme: isLight ? "light" : "dark" }} className="h-10 rounded-md border border-[#6A7D97]/30 bg-transparent px-3 text-[14px] text-current">
              <option value="">All</option>
              <option value="pickup">Pickup</option>
              <option value="delivery">Delivery</option>
            </select>
          </label>
          <button type="button" onClick={() => { setFromDate(""); setToDate(""); setSelectedWarehouses([]); setOrderType(""); }} disabled={!fromDate && !toDate && selectedWarehouses.length === 0 && !orderType} className="h-10 rounded-md border border-[#6A7D97]/30 px-3 text-[14px] disabled:opacity-40">Clear</button>
        </div>

        <div className={`flex items-center justify-between gap-3 rounded-xl border p-5 ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-[#6A7D97]">Total sale value</p>
            <p className="mt-1 break-words text-[28px] font-semibold tracking-[-0.02em] tabular-nums sm:text-[32px]">{formatAmount(data.totals.saleValue)}</p>
          </div>
          <Receipt size={22} className="shrink-0 text-[#2563EB]" />
        </div>

        <Panel title="Booking-date sale value" subtitle="Grand Total by booking date, with the same date filter" isLight={isLight}>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bookingChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#6A7D97" strokeOpacity={0.2} vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} width={90} tickFormatter={(value) => formatAmount(Number(value))} />
                <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatAmount(Number(value))} />
                <Bar dataKey="saleValue" name="Sale value" fill="#F5C15D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-4">
            <PaginatedTable
              rows={data.bookingDaily}
              rowKey={(bucket) => bucket.label}
              minWidth={520}
              isLight={isLight}
              tableBorder={tableBorder}
              head={
                <tr>
                  <th className="px-4 py-3 font-semibold">Booking date</th>
                  <th className="px-4 py-3 text-right font-semibold">Order rows</th>
                  <th className="px-4 py-3 text-right font-semibold">Quantity</th>
                  <th className="px-4 py-3 text-right font-semibold">Sale value</th>
                </tr>
              }
              renderRow={(bucket) => (
                <tr className={`border-b last:border-0 ${tableBorder}`}>
                  <td className="px-4 py-3 font-medium">{bucket.label}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatNumber(bucket.rows)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatNumber(bucket.quantity)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{formatAmount(bucket.saleValue)}</td>
                </tr>
              )}
            />
          </div>
        </Panel>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map(({ label, value, detail, icon: Icon }) => (
            <div key={label} className={`rounded-xl border p-5 ${isLight ? "border-[#6A7D97]/30 bg-white" : "border-[#6A7D97]/30 bg-[#020B1F]"}`}>
              <div className="flex items-center justify-between gap-3">
                <p className="text-[13px] font-medium text-[#6A7D97]">{label}</p>
                <Icon size={18} className="text-[#2563EB]" />
              </div>
              <p className="mt-3 break-words text-[24px] font-semibold tracking-[-0.02em] tabular-nums">{value}</p>
              <p className={`mt-1 text-[12px] ${mutedText}`}>{detail}</p>
            </div>
          ))}
        </div>

        <Panel title="Total sale value" subtitle="Grand Total of imported orders, by delivery date" isLight={isLight}>
          <div className="flex items-center gap-3">
            <Receipt size={22} className="shrink-0 text-[#2563EB]" />
            <p className="min-w-0 break-words text-[28px] font-semibold tracking-[-0.02em] tabular-nums sm:text-[32px]">{formatAmount(data.totals.saleValue)}</p>
          </div>
          {!data.saleValueAvailable && <p className="mt-2 text-[13px] text-[#e58b7e]">No Grand Total column found in the imported files.</p>}
          <div className="mt-4 h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#6A7D97" strokeOpacity={0.2} vertical={false} />
                <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={false} />
                <YAxis tick={axisTick} tickLine={false} axisLine={false} width={90} tickFormatter={(value) => formatAmount(Number(value))} />
                <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatAmount(Number(value))} />
                <Bar dataKey="saleValue" name="Sale value" fill="#F5C15D" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Date-wise sales" subtitle="Orders, quantity and sale value per date" isLight={isLight}>
          <div className={`overflow-x-auto rounded-lg border ${tableBorder}`}>
            <table className="w-full min-w-[520px] text-left text-[14px]">
              <thead className={`border-b text-[12px] uppercase tracking-[0.08em] text-[#6A7D97] ${tableBorder}`}>
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 text-right font-semibold">Order rows</th>
                  <th className="px-4 py-3 text-right font-semibold">Quantity</th>
                  <th className="px-4 py-3 text-right font-semibold">Sale value</th>
                </tr>
              </thead>
              <tbody>
                {data.daily.map((bucket) => (
                  <tr key={bucket.label} className={`border-b last:border-0 ${tableBorder}`}>
                    <td className="px-4 py-3 font-medium">{bucket.label}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatNumber(bucket.rows)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatNumber(bucket.quantity)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatAmount(bucket.saleValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="grid gap-4 xl:grid-cols-3">
          <Panel title="Warehouse-wise quantity" subtitle="Quantity per location" isLight={isLight} className="xl:col-span-2">
            <div style={{ height: warehouseChartHeight }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topWarehouses} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#6A7D97" strokeOpacity={0.2} horizontal={false} />
                  <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value) => formatNumber(Number(value))} />
                  <YAxis type="category" dataKey="label" tick={<SingleLineTick />} tickLine={false} axisLine={false} width={160} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatNumber(Number(value))} />
                  <Bar dataKey="quantity" name="Quantity" fill="#8BBC83" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel title="Delivery type" subtitle="Share of quantity" isLight={isLight}>
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.deliveryTypes} dataKey="quantity" nameKey="label" innerRadius={55} outerRadius={90} paddingAngle={2}>
                    {data.deliveryTypes.map((bucket, index) => <Cell key={bucket.label} fill={DONUT_COLORS[index % DONUT_COLORS.length]} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatNumber(Number(value))} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-3 space-y-1.5 text-[13px]">
              {data.deliveryTypes.map((bucket, index) => (
                <li key={bucket.label} className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: DONUT_COLORS[index % DONUT_COLORS.length] }} />
                    <span className="truncate">{bucket.label}</span>
                  </span>
                  <span className="tabular-nums text-[#6A7D97]">{formatNumber(bucket.quantity)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <Panel title="Top products" subtitle="Top 10 by quantity" isLight={isLight}>
          <div className="h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topProducts} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#6A7D97" strokeOpacity={0.2} horizontal={false} />
                <XAxis type="number" tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(value) => formatNumber(Number(value))} />
                <YAxis type="category" dataKey="label" tick={axisTick} tickLine={false} axisLine={false} width={200} />
                <Tooltip contentStyle={tooltipStyle} formatter={(value) => formatNumber(Number(value))} />
                <Bar dataKey="quantity" name="Quantity" fill="#F5C15D" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Item-wise sales" subtitle="Sorted by quantity sold, highest to lowest" isLight={isLight}>
          <PaginatedTable
            rows={itemRows}
            rowKey={(bucket) => bucket.label}
            minWidth={640}
            isLight={isLight}
            tableBorder={tableBorder}
            head={
              <tr>
                <th className="px-4 py-3 font-semibold">Item</th>
                <th className="px-4 py-3 text-right font-semibold">Quantity</th>
                <th className="px-4 py-3 text-right font-semibold">Weight (kg)</th>
                <th className="px-4 py-3 text-right font-semibold">Sale value</th>
                <th className="px-4 py-3 text-right font-semibold">Share</th>
              </tr>
            }
            renderRow={(bucket) => (
              <tr className={`border-b last:border-0 ${tableBorder}`}>
                <td className="px-4 py-3 font-medium">{bucket.label}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatNumber(bucket.quantity)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatDecimal(bucket.weightKg)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatAmount(bucket.saleValue)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatPercent(itemSaleTotal ? (bucket.saleValue / itemSaleTotal) * 100 : 0)}</td>
              </tr>
            )}
            foot={
              <tr>
                <td className="px-4 py-3">Total</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatNumber(itemQuantityTotal)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatDecimal(itemWeightTotal)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatAmount(itemSaleTotal)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatPercent(itemSaleTotal ? 100 : 0)}</td>
              </tr>
            }
          />
        </Panel>

        <Panel title="Warehouse-wise data" subtitle="All locations in imported orders" isLight={isLight}>
          <PaginatedTable
            rows={data.warehouses}
            rowKey={(bucket) => bucket.label}
            minWidth={760}
            isLight={isLight}
            tableBorder={tableBorder}
            head={
              <tr>
                <th className="px-4 py-3 font-semibold">Warehouse / location</th>
                <th className="px-4 py-3 text-right font-semibold">Order rows</th>
                <th className="px-4 py-3 text-right font-semibold">Quantity</th>
                <th className="px-4 py-3 text-right font-semibold">Weight (kg)</th>
                <th className="px-4 py-3 text-right font-semibold">Sale value</th>
                <th className="px-4 py-3 text-right font-semibold">Share</th>
              </tr>
            }
            renderRow={(bucket) => (
              <tr className={`border-b last:border-0 ${tableBorder}`}>
                <td className="px-4 py-3 font-medium">{bucket.label}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatNumber(bucket.rows)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatNumber(bucket.quantity)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatDecimal(bucket.weightKg)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatAmount(bucket.saleValue)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatPercent(data.totals.quantity ? (bucket.quantity / data.totals.quantity) * 100 : 0)}</td>
              </tr>
            )}
          />
        </Panel>
      </section>
    </InventoryLayout>
  );
}
