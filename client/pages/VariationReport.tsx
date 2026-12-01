import { useEffect, useState, type ReactNode } from "react";
import { Download, LoaderCircle, MapPin, PackageCheck, Scale, Share2, Truck, TrendingUp, X } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { useDashboardTheme } from "@/components/InventoryTheme";
import { DateField, todayDateKey, useReportInputClass } from "@/components/ReportControls";
import { TablePagination, usePagination } from "@/components/TablePagination";
import { styleExcelMeta, styleExcelTable, styleExcelTitle } from "@shared/excelStyle";

type Store = { storeId: string; storeNumber?: number; name: string };
type VariationRow = {
  productId: string;
  name: string;
  variationName: string;
  unit: string;
  weightGrams: number;
  openingQuantity: number;
  receivedQuantity: number;
  soldQuantity: number;
  sentQuantity: number;
  expectedClosingQuantity: number;
  countedClosingQuantity: number | null;
  testingQuantity: number | null;
  variation: number | null;
  expectedClosingWeightKg: number;
  countedClosingWeightKg: number | null;
  variationWeightKg: number | null;
};
type TransferChallanDetail = {
  transferId: string;
  fromStoreId: string;
  fromStoreName: string;
  toStoreId: string;
  toStoreName: string;
  transferDate: string;
  challanNumber: string;
  items: { productId: string; name: string; variation: string; cartons: number; extraQuantity: number; unitsPerCarton: number; weightGrams: number; totalQuantity: number; totalWeightKg: number }[];
  totalQuantity: number;
  totalWeightKg: number;
};
type VariationReportDay = {
  dateKey: string;
  openingClosingDate: string | null;
  closingStockId: string | null;
  closingStatus: "pending" | "confirmed" | null;
  rows: VariationRow[];
  receivedChallans: TransferChallanDetail[];
  sentChallans: TransferChallanDetail[];
};
type VariationReportData = {
  storeId: string;
  storeName: string;
  days: VariationReportDay[];
  rangeRows: VariationRow[];
  message?: string;
};

const formatNumber = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
const formatDecimal = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(value);
function parseDateInput(value: string) {
  const trimmed = value.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const localMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  const year = isoMatch ? Number(isoMatch[1]) : localMatch ? Number(localMatch[3]) : NaN;
  const month = isoMatch ? Number(isoMatch[2]) : localMatch ? Number(localMatch[2]) : NaN;
  const day = isoMatch ? Number(isoMatch[3]) : localMatch ? Number(localMatch[1]) : NaN;
  if (!Number.isInteger(year) || year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(`${key}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key ? key : null;
}

const countedWithTesting = (row: VariationRow) => row.countedClosingQuantity === null || row.testingQuantity === null ? null : row.countedClosingQuantity + row.testingQuantity;
const weightOf = (quantity: number | null, row: VariationRow) => quantity === null ? null : quantity * row.weightGrams / 1000;
const shownQuantity = (value: number | null) => value === null ? "—" : formatNumber(value);

function usePalette() {
  const { theme } = useDashboardTheme();
  const light = theme === "light";
  return {
    light,
    card: light
      ? "border-[#6A7D97]/25 bg-white shadow-[0_1px_2px_rgba(2,11,31,0.05),0_12px_28px_-18px_rgba(2,11,31,0.22)]"
      : "border-white/[0.08] bg-[#020B1F] shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]",
    cardHeader: light ? "border-[#6A7D97]/20 bg-gradient-to-b from-[#F8FAFC] to-white" : "border-white/[0.07] bg-gradient-to-b from-white/[0.03] to-transparent",
    divider: light ? "border-[#6A7D97]/20" : "border-white/[0.07]",
    rowDivider: light ? "border-[#6A7D97]/15" : "border-white/[0.05]",
    heading: light ? "text-[#0F172A]" : "text-white",
    body: light ? "text-[#334155]" : "text-white/70",
    muted: light ? "text-[#64748B]" : "text-white/45",
    faint: light ? "text-[#94A3B8]" : "text-white/30",
    th: light ? "bg-[#F1F5F9] text-[#64748B]" : "bg-white/[0.03] text-white/40",
    rowHover: light ? "hover:bg-[#2563EB]/[0.035]" : "hover:bg-white/[0.02]",
    tabs: light ? "border-[#6A7D97]/30 bg-[#F1F5F9]" : "border-white/[0.08] bg-[#020B1F]",
    tabIdle: light ? "text-[#64748B] hover:text-[#0F172A]" : "text-white/50 hover:text-white",
    tabActive: light ? "bg-white text-[#2563EB] shadow-sm" : "bg-[#2563EB] text-white",
    ghost: light ? "border-[#6A7D97]/30 bg-white text-[#0F172A] hover:bg-[#F1F5F9]" : "border-white/10 text-white/75 hover:bg-white/[0.04] hover:text-white",
    dashed: light ? "border-[#6A7D97]/35 bg-white" : "border-white/[0.12] bg-[#020B1F]/60",
    numeric: light ? "text-[#334155]" : "text-white/70",
    neg: light ? "bg-[#DC2626]/[0.08] text-[#B91C1C]" : "bg-[#e58b7e]/[0.12] text-[#f0a297]",
    pos: light ? "bg-[#D97706]/[0.10] text-[#B45309]" : "bg-[#F5C15D]/[0.12] text-[#F5C15D]",
    zero: light ? "bg-[#2563EB]/[0.08] text-[#2563EB]" : "bg-[#2563EB]/[0.14] text-[#60A5FA]",
  };
}

function QuantityValue({ quantity, weightKg, unit }: { quantity: number | null; weightKg: number | null; unit: string }) {
  const p = usePalette();
  if (quantity === null || weightKg === null) return <span className={p.faint}>—</span>;
  return <span className="inline-flex flex-col gap-0.5"><span>{formatNumber(quantity)} {unit}</span><span className={`text-[9px] ${p.muted}`}>{formatDecimal(weightKg)} kg</span></span>;
}

function VariationBadge({ quantity, weightKg, unit }: { quantity: number | null; weightKg: number | null; unit: string }) {
  const p = usePalette();
  const tone = quantity === null ? p.faint : quantity < 0 ? p.neg : quantity > 0 ? p.pos : p.zero;
  return <span className={`inline-flex rounded-lg px-2.5 py-1.5 font-mono text-[10px] font-semibold ${tone}`}><QuantityValue quantity={quantity} weightKg={weightKg} unit={unit} /></span>;
}

function Callout({ tone, children }: { tone: "warning" | "success" | "info"; children: ReactNode }) {
  const p = usePalette();
  const tones = {
    warning: p.light ? "rounded-lg border border-[#F59E0B]/30 bg-[#FFFBEB] px-3 py-2 text-[#92400E]" : "rounded-lg border border-[#F5C15D]/20 bg-[#F5C15D]/[0.06] px-3 py-2 text-[#F5C15D]",
    success: p.light ? "rounded-lg border border-[#2563EB]/20 bg-[#EFF6FF] px-3 py-2 text-[#1D4ED8]" : "rounded-lg border border-[#2563EB]/20 bg-[#2563EB]/[0.06] px-3 py-2 text-[#60A5FA]",
    info: p.muted,
  };
  return <p className={`text-[10.5px] leading-5 ${tones[tone]}`}>{children}</p>;
}

function ChallanList({ title, items, onSelect }: { title: string; items: TransferChallanDetail[]; onSelect: (challan: TransferChallanDetail) => void }) {
  const p = usePalette();
  return <div className="min-w-0 p-5">
    <h3 className={`text-[9px] font-semibold uppercase tracking-[0.13em] ${p.muted}`}>{title}</h3>
    {items.length ? <ul className="mt-3 space-y-2">{items.map((challan) => <li key={challan.transferId} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[10px] ${p.divider}`}>
      <button type="button" onClick={() => onSelect(challan)} className="inline-flex h-9 items-center font-mono font-semibold text-[#2563EB] underline decoration-[#2563EB]/30 underline-offset-2 hover:opacity-80 sm:h-auto">{challan.challanNumber}</button>
      <span className={p.muted}>{new Date(challan.transferDate).toLocaleString()}</span>
    </li>)}</ul> : <p className={`mt-2 text-[10px] ${p.faint}`}>No challans in this period.</p>}
  </div>;
}

function ChallanDialog({ challan, onClose }: { challan: TransferChallanDetail; onClose: () => void }) {
  const p = usePalette();
  const pagination = usePagination(challan.items);
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#020B1F]/60 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="challanDialogTitle" className={`max-h-[85vh] w-full max-w-[640px] overflow-y-auto rounded-[20px] border p-6 ${p.card}`}>
      <div className="flex items-start justify-between gap-4"><div><p className="text-[9px] font-semibold uppercase tracking-[0.15em] text-[#2563EB]">Stock transfer</p><h2 id="challanDialogTitle" className={`mt-1 text-[18px] font-semibold ${p.heading}`}>Challan {challan.challanNumber}</h2><p className={`mt-1 text-[10px] ${p.muted}`}>{new Date(challan.transferDate).toLocaleString()}</p></div><button type="button" aria-label="Close challan details" onClick={onClose} className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg sm:h-8 sm:w-8 ${p.muted} hover:bg-[#2563EB]/10 hover:text-[#2563EB]`}><X size={16} /></button></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2"><div className={`rounded-xl border p-3 ${p.divider}`}><p className={`text-[9px] font-semibold uppercase tracking-wide ${p.muted}`}>From</p><p className={`mt-1 text-[11px] font-medium ${p.heading}`}>{challan.fromStoreName}</p></div><div className={`rounded-xl border p-3 ${p.divider}`}><p className={`text-[9px] font-semibold uppercase tracking-wide ${p.muted}`}>To</p><p className={`mt-1 text-[11px] font-medium ${p.heading}`}>{challan.toStoreName}</p></div></div>
      <div className={`mt-5 overflow-hidden rounded-xl border ${p.divider}`}><div className="overflow-x-auto"><table className="w-full min-w-[460px] text-left"><thead><tr className={`border-b text-[9px] font-semibold uppercase tracking-wide ${p.divider} ${p.th}`}><th className="px-4 py-3">Product</th><th className="px-4 py-3">Cartons</th><th className="px-4 py-3">Extra</th><th className="px-4 py-3">Total qty</th><th className="px-4 py-3">Weight</th></tr></thead><tbody>{pagination.pagedItems.map((item) => <tr key={item.productId} className={`border-b last:border-0 ${p.rowDivider} ${p.rowHover}`}><td className={`px-4 py-3 text-[10px] font-medium ${p.heading}`}>{item.name}<span className={`mt-0.5 block text-[9px] font-normal ${p.muted}`}>{item.variation}</span></td><td className={`px-4 py-3 font-mono text-[10px] ${p.numeric}`}>{item.cartons}</td><td className={`px-4 py-3 font-mono text-[10px] ${p.numeric}`}>{item.extraQuantity}</td><td className={`px-4 py-3 font-mono text-[10px] ${p.numeric}`}>{formatNumber(item.totalQuantity)}</td><td className={`px-4 py-3 font-mono text-[10px] ${p.numeric}`}>{formatDecimal(item.totalWeightKg)} kg</td></tr>)}</tbody></table></div><TablePagination page={pagination.page} pageCount={pagination.pageCount} pageSize={pagination.pageSize} totalItems={pagination.totalItems} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} /></div>
      <div className={`mt-4 flex flex-wrap justify-end gap-x-6 gap-y-2 text-[10px] ${p.muted}`}><span>Total quantity: <strong className={`font-mono ${p.heading}`}>{formatNumber(challan.totalQuantity)}</strong></span><span>Total weight: <strong className={`font-mono ${p.heading}`}>{formatDecimal(challan.totalWeightKg)} kg</strong></span></div>
    </section>
  </div>;
}

function VariationTable({ rows }: { rows: VariationRow[] }) {
  const p = usePalette();
  const pagination = usePagination(rows);
  const cell = `px-4 py-3 font-mono text-[10px] ${p.numeric}`;
  return <>
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1400px] text-left">
        <thead><tr className={`border-b text-[9px] font-semibold uppercase tracking-[0.13em] ${p.divider} ${p.th}`}><th className="px-4 py-3">Product</th><th className="px-4 py-3">Opening</th><th className="px-4 py-3">Received</th><th className="px-4 py-3">Sold</th><th className="px-4 py-3">Sent</th><th className="px-4 py-3">Expected closing</th><th className="px-4 py-3">Testing</th><th className="px-4 py-3">Counted with testing</th><th className="px-4 py-3">Variation</th></tr></thead>
        <tbody>{pagination.pagedItems.map((row) => <tr key={row.productId} className={`border-b last:border-0 ${p.rowDivider} ${p.rowHover}`}>
          <td className="px-4 py-3.5"><p className={`text-[11px] font-semibold ${p.heading}`}>{row.name}</p><p className={`mt-1 text-[9px] ${p.muted}`}>{row.variationName}</p></td>
          <td className={cell}><QuantityValue quantity={row.openingQuantity} weightKg={row.openingQuantity * row.weightGrams / 1000} unit={row.unit} /></td>
          <td className={cell}><QuantityValue quantity={row.receivedQuantity} weightKg={row.receivedQuantity * row.weightGrams / 1000} unit={row.unit} /></td>
          <td className={cell}><QuantityValue quantity={row.soldQuantity} weightKg={row.soldQuantity * row.weightGrams / 1000} unit={row.unit} /></td>
          <td className={cell}><QuantityValue quantity={row.sentQuantity} weightKg={row.sentQuantity * row.weightGrams / 1000} unit={row.unit} /></td>
          <td className={cell}><QuantityValue quantity={row.expectedClosingQuantity} weightKg={row.expectedClosingWeightKg} unit={row.unit} /></td>
          <td className={cell}><QuantityValue quantity={row.testingQuantity} weightKg={weightOf(row.testingQuantity, row)} unit={row.unit} /></td>
          <td className={cell}><QuantityValue quantity={countedWithTesting(row)} weightKg={weightOf(countedWithTesting(row), row)} unit={row.unit} /></td>
          <td className="px-4 py-3"><VariationBadge quantity={row.variation} weightKg={row.variationWeightKg} unit={row.unit} /></td>
        </tr>)}</tbody>
      </table>
    </div>
    <TablePagination page={pagination.page} pageCount={pagination.pageCount} pageSize={pagination.pageSize} totalItems={pagination.totalItems} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
  </>;
}

function VariationSection({ title, notes, rows, receivedTitle, sentTitle, receivedChallans, sentChallans, onSelectChallan }: {
  title: string;
  notes: ReactNode;
  rows: VariationRow[];
  receivedTitle: string;
  sentTitle: string;
  receivedChallans: TransferChallanDetail[];
  sentChallans: TransferChallanDetail[];
  onSelectChallan: (challan: TransferChallanDetail) => void;
}) {
  const p = usePalette();
  return <section className={`overflow-hidden rounded-[18px] border ${p.card}`}>
    <header className={`border-b px-5 py-4 ${p.divider} ${p.cardHeader}`}>
      <h2 className={`text-[14px] font-semibold tracking-[-0.01em] ${p.heading}`}>{title}</h2>
      <div className="mt-2 space-y-2">{notes}</div>
    </header>
    <VariationTable rows={rows} />
    <div className={`grid divide-y border-t sm:grid-cols-2 sm:divide-x sm:divide-y-0 ${p.divider}`}>
      <ChallanList title={receivedTitle} items={receivedChallans} onSelect={onSelectChallan} />
      <ChallanList title={sentTitle} items={sentChallans} onSelect={onSelectChallan} />
    </div>
  </section>;
}

function DailyVariationSection({ day, onSelectChallan }: { day: VariationReportDay; onSelectChallan: (challan: TransferChallanDetail) => void }) {
  return <VariationSection
    title={new Date(`${day.dateKey}T00:00:00`).toLocaleDateString()}
    notes={<>
      {day.closingStatus === "pending" && <Callout tone="warning">This report uses a pending closing count. Variation is preliminary until an administrator confirms it.</Callout>}
      {day.closingStatus === "confirmed" && <Callout tone="success">Closing stock confirmed{day.closingStockId ? ` · ${day.closingStockId}` : ""}.</Callout>}
      {day.openingClosingDate && <Callout tone="info">Opening balance uses the last confirmed closing on {new Date(day.openingClosingDate).toLocaleString()}.</Callout>}
    </>}
    rows={day.rows}
    receivedTitle="Received challans"
    sentTitle="Sent challans"
    receivedChallans={day.receivedChallans}
    sentChallans={day.sentChallans}
    onSelectChallan={onSelectChallan}
  />;
}

function MultipleDatesSection({ report, startDate, endDate, onSelectChallan }: { report: VariationReportData; startDate: string; endDate: string; onSelectChallan: (challan: TransferChallanDetail) => void }) {
  const firstDay = report.days[0];
  const lastDay = report.days[report.days.length - 1];
  const formatDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString();

  return <VariationSection
    title={`${formatDate(startDate)} – ${formatDate(endDate)}`}
    notes={<>
      <Callout tone="info">Opening is from the first date; received transfers and sales are totaled for the full range. Counted closing uses the final date.</Callout>
      {lastDay.closingStatus === "pending" && <Callout tone="warning">The final date uses a pending closing count. Variation is preliminary until an administrator confirms it.</Callout>}
      {lastDay.closingStatus === "confirmed" && <Callout tone="success">Final-date closing stock confirmed{lastDay.closingStockId ? ` · ${lastDay.closingStockId}` : ""}.</Callout>}
      {firstDay.openingClosingDate && <Callout tone="info">Opening balance uses the last confirmed closing on {new Date(firstDay.openingClosingDate).toLocaleString()}.</Callout>}
    </>}
    rows={report.rangeRows}
    receivedTitle="Received challans in range"
    sentTitle="Sent challans in range"
    receivedChallans={report.days.flatMap((day) => day.receivedChallans)}
    sentChallans={report.days.flatMap((day) => day.sentChallans)}
    onSelectChallan={onSelectChallan}
  />;
}

const formulaSteps = ["Opening", "+ Received", "− Sold", "− Sent", "= Expected closing"];

export default function VariationReport() {
  const p = usePalette();
  const inputClass = useReportInputClass();
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState("");
  const [reportMode, setReportMode] = useState<"daily" | "multiple">("daily");
  const [dateStart, setDateStart] = useState(todayDateKey);
  const [dateEnd, setDateEnd] = useState(todayDateKey);
  const [report, setReport] = useState<VariationReportData | null>(null);
  const [selectedChallan, setSelectedChallan] = useState<TransferChallanDetail | null>(null);
  const [loadingStores, setLoadingStores] = useState(true);
  const [loadingReport, setLoadingReport] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadStores() {
      try {
        const response = await fetch("/api/inventory/stores", { credentials: "same-origin" });
        const result = await response.json() as Store[] | { message?: string };
        if (!response.ok) throw new Error("message" in result ? result.message ?? "Couldn't load stores." : "Couldn't load stores.");
        if (active) setStores(result as Store[]);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load stores.");
      } finally {
        if (active) setLoadingStores(false);
      }
    }
    void loadStores();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (loadingStores || !storeId) {
      setReport(null);
      setLoadingReport(false);
      return;
    }
    const dateStartKey = parseDateInput(dateStart);
    const dateEndKey = parseDateInput(dateEnd);
    if (!dateStartKey || !dateEndKey) {
      setReport(null);
      setLoadingReport(false);
      setError("Enter both dates as DD/MM/YYYY.");
      return;
    }
    if (dateStartKey > dateEndKey) {
      setReport(null);
      setLoadingReport(false);
      setError("From date must be on or before To date.");
      return;
    }
    if (dateEndKey > todayDateKey()) {
      setReport(null);
      setLoadingReport(false);
      setError("To date cannot be in the future.");
      return;
    }
    let active = true;
    async function loadReport() {
      setLoadingReport(true);
      setError("");
      try {
        const params = new URLSearchParams({ storeId, dateStart: dateStartKey, dateEnd: dateEndKey, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
        const response = await fetch(`/api/inventory/reports/variation?${params}`, { credentials: "same-origin" });
        const result = await response.json() as VariationReportData;
        if (!response.ok) throw new Error(result.message ?? "Couldn't load the variation report.");
        if (active) setReport(result);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load the variation report.");
      } finally {
        if (active) setLoadingReport(false);
      }
    }
    void loadReport();
    return () => { active = false; };
  }, [loadingStores, storeId, dateStart, dateEnd]);

  const reportMatchesFilters = Boolean(
    report?.days.length &&
    report.storeId === storeId &&
    report.days[0].dateKey === parseDateInput(dateStart) &&
    report.days[report.days.length - 1].dateKey === parseDateInput(dateEnd),
  );

  const visibleRows = report ? (reportMode === "daily" ? report.days.flatMap((day) => day.rows) : report.rangeRows) : [];
  const kgTotal = (pick: (row: VariationRow) => number) => visibleRows.reduce((total, row) => total + pick(row) * row.weightGrams / 1000, 0);
  const summaryCards = [
    { label: "Sold weight", value: `${formatDecimal(kgTotal((row) => row.soldQuantity))} kg`, icon: PackageCheck, tone: "bg-[#2563EB]/10 text-[#2563EB]" },
    { label: "Received weight", value: `${formatDecimal(kgTotal((row) => row.receivedQuantity))} kg`, icon: TrendingUp, tone: "bg-[#10B981]/10 text-[#059669]" },
    { label: "Sent weight", value: `${formatDecimal(kgTotal((row) => row.sentQuantity))} kg`, icon: Truck, tone: "bg-[#8B5CF6]/10 text-[#7C3AED]" },
    { label: "Variance lines", value: formatNumber(visibleRows.filter((row) => row.variation !== null && row.variation !== 0).length), icon: Scale, tone: "bg-[#F59E0B]/10 text-[#D97706]" },
  ];
  const showSummary = Boolean(storeId && reportMatchesFilters && !loadingReport && !error);

  async function shareReport() {
    if (!reportMatchesFilters || !report?.days.length) return;
    setShareStatus("");
    setExportError("");
    const sections = reportMode === "daily"
      ? report.days.map((day) => ({ title: new Date(`${day.dateKey}T00:00:00`).toLocaleDateString(), rows: day.rows }))
      : [{ title: `${parseDateInput(dateStart)} – ${parseDateInput(dateEnd)}`, rows: report.rangeRows }];
    const lines = [`Variation Report · ${report.storeName}`];
    for (const section of sections) {
      lines.push("", section.title);
      for (const row of section.rows) {
        lines.push(`${row.name} (${row.variationName}): counted ${shownQuantity(countedWithTesting(row))} with testing, testing ${shownQuantity(row.testingQuantity)}, final ${shownQuantity(row.countedClosingQuantity)} ${row.unit}, variation ${shownQuantity(row.variation)}`);
      }
    }
    const text = lines.join("\n");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Variation Report", text });
      } else {
        await navigator.clipboard.writeText(text);
        setShareStatus("Variation report copied to clipboard.");
      }
    } catch (shareError) {
      if (shareError instanceof DOMException && shareError.name === "AbortError") return;
      setExportError(shareError instanceof Error ? shareError.message : "Couldn't share the variation report.");
    }
  }

  async function downloadReport() {
    if (!reportMatchesFilters || !report?.days.length) return;
    setExporting(true);
    setExportError("");
    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Stockwell Inventory";
      workbook.title = "Variation Report";
      workbook.subject = `${report.storeName} · ${dateStart} – ${dateEnd}`;
      const headers = ["Product", "Variation", "Unit", "Weight per unit (g)", "Opening quantity", "Opening weight (kg)", "Received quantity", "Received weight (kg)", "Sold quantity", "Sold weight (kg)", "Sent quantity", "Sent weight (kg)", "Expected closing quantity", "Expected closing weight (kg)", "Testing quantity", "Counted closing with testing quantity", "Counted closing quantity", "Counted closing weight (kg)", "Variation quantity", "Variation weight (kg)"];
      const columnWidths = [28, 20, 14, 18, 18, 18, 18, 18, 18, 18, 18, 18, 24, 24, 18, 26, 24, 24, 20, 20];
      const addVariationSheet = (name: string, rows: VariationRow[], metadata: [string, string][]) => {
        const sheet = workbook.addWorksheet(name.slice(0, 31));
        styleExcelTitle(sheet.addRow(["Variation Report"]), headers.length);
        [["Store / Warehouse", report.storeName], ...metadata].forEach((entry) => styleExcelMeta(sheet.addRow(entry)));
        sheet.addRow([]);
        const headerRow = sheet.addRow(headers);
        sheet.addRows(rows.map((row) => [
          row.name,
          row.variationName,
          row.unit,
          row.weightGrams,
          row.openingQuantity,
          row.openingQuantity * row.weightGrams / 1000,
          row.receivedQuantity,
          row.receivedQuantity * row.weightGrams / 1000,
          row.soldQuantity,
          row.soldQuantity * row.weightGrams / 1000,
          row.sentQuantity,
          row.sentQuantity * row.weightGrams / 1000,
          row.expectedClosingQuantity,
          row.expectedClosingWeightKg,
          row.testingQuantity,
          countedWithTesting(row),
          row.countedClosingQuantity,
          row.countedClosingWeightKg,
          row.variation,
          row.variationWeightKg,
        ]));
        columnWidths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
        styleExcelTable(sheet, headerRow, headers);
        sheet.views = [{ state: "frozen", ySplit: headerRow.number, showGridLines: false }];
        sheet.autoFilter = { from: { row: headerRow.number, column: 1 }, to: { row: headerRow.number, column: headers.length } };
      };
      const addChallanSheet = (name: string, challans: TransferChallanDetail[]) => {
        const sheet = workbook.addWorksheet(name);
        styleExcelMeta(sheet.addRow(["Store / Warehouse", report.storeName]));
        styleExcelMeta(sheet.addRow(["Date range", `${parseDateInput(dateStart)} – ${parseDateInput(dateEnd)}`]));
        sheet.addRow([]);
        const transferHeaders = ["Transfer date/time", "Challan number", "Transfer ID", "From warehouse", "To warehouse", "Product ID", "Product", "Variation", "Cartons", "Extra quantity", "Units per carton", "Weight per unit (g)", "Line total quantity", "Line weight (kg)", "Challan total quantity", "Challan total weight (kg)"];
        const headerRow = sheet.addRow(transferHeaders);
        sheet.addRows(challans.flatMap((challan) => challan.items.map((item) => [
          new Date(challan.transferDate),
          challan.challanNumber,
          challan.transferId,
          challan.fromStoreName,
          challan.toStoreName,
          item.productId,
          item.name,
          item.variation,
          item.cartons,
          item.extraQuantity,
          item.unitsPerCarton,
          item.weightGrams,
          item.totalQuantity,
          item.totalWeightKg,
          challan.totalQuantity,
          challan.totalWeightKg,
        ])));
        [22, 18, 24, 24, 24, 16, 28, 20, 14, 16, 18, 20, 22, 20, 22, 24].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
        styleExcelTable(sheet, headerRow, transferHeaders);
        sheet.views = [{ state: "frozen", ySplit: headerRow.number, showGridLines: false }];
        sheet.autoFilter = { from: { row: headerRow.number, column: 1 }, to: { row: headerRow.number, column: transferHeaders.length } };
        sheet.getColumn(1).numFmt = "dd/mm/yyyy hh:mm";
      };
      if (reportMode === "daily") {
        report.days.forEach((day) => addVariationSheet(`Variation ${day.dateKey}`, day.rows, [
          ["Report date", day.dateKey],
          ["Opening based on closing", day.openingClosingDate ? new Date(day.openingClosingDate).toLocaleString() : "No previous confirmed closing"],
          ["Closing Stock ID", day.closingStockId ?? "Not recorded"],
          ["Closing status", day.closingStatus ?? "Not recorded"],
        ]));
      } else {
        addVariationSheet("Variation Report", report.rangeRows, [
          ["Date range", `${parseDateInput(dateStart)} – ${parseDateInput(dateEnd)}`],
          ["Opening based on closing", report.days[0].openingClosingDate ? new Date(report.days[0].openingClosingDate).toLocaleString() : "No previous confirmed closing"],
          ["Final Closing Stock ID", report.days[report.days.length - 1].closingStockId ?? "Not recorded"],
          ["Final closing status", report.days[report.days.length - 1].closingStatus ?? "Not recorded"],
        ]);
      }
      const receivedChallans = report.days.flatMap((day) => day.receivedChallans);
      const sentChallans = report.days.flatMap((day) => day.sentChallans);
      const sumOf = (challans: TransferChallanDetail[], pick: (challan: TransferChallanDetail) => number) => challans.reduce((total, challan) => total + pick(challan), 0);
      const summarySheet = workbook.addWorksheet("Challan Summary");
      styleExcelMeta(summarySheet.addRow(["Store / Warehouse", report.storeName]));
      styleExcelMeta(summarySheet.addRow(["Date range", `${parseDateInput(dateStart)} – ${parseDateInput(dateEnd)}`]));
      summarySheet.addRow([]);
      const summaryHeaderRow = summarySheet.addRow(["Direction", "Challans", "Total quantity", "Total weight (kg)"]);
      summarySheet.addRow(["Total in (received)", receivedChallans.length, sumOf(receivedChallans, (challan) => challan.totalQuantity), sumOf(receivedChallans, (challan) => challan.totalWeightKg)]);
      summarySheet.addRow(["Total out (sent)", sentChallans.length, sumOf(sentChallans, (challan) => challan.totalQuantity), sumOf(sentChallans, (challan) => challan.totalWeightKg)]);
      summarySheet.addRow(["Net (in − out)", receivedChallans.length - sentChallans.length, sumOf(receivedChallans, (challan) => challan.totalQuantity) - sumOf(sentChallans, (challan) => challan.totalQuantity), sumOf(receivedChallans, (challan) => challan.totalWeightKg) - sumOf(sentChallans, (challan) => challan.totalWeightKg)]);
      summarySheet.addRow([]);
      const challanListHeaderRow = summarySheet.addRow(["Direction", "Challan number", "Transfer date/time", "From warehouse", "To warehouse", "Total quantity", "Total weight (kg)"]);
      const challanListRows = [
        ...receivedChallans.map((challan) => ["In (received)", challan]),
        ...sentChallans.map((challan) => ["Out (sent)", challan]),
      ] as [string, TransferChallanDetail][];
      challanListRows.forEach(([direction, challan]) => {
        const challanRow = summarySheet.addRow([
          direction,
          challan.challanNumber,
          new Date(challan.transferDate),
          challan.fromStoreName,
          challan.toStoreName,
          challan.totalQuantity,
          challan.totalWeightKg,
        ]);
        challanRow.getCell(3).numFmt = "dd/mm/yyyy hh:mm";
      });
      [24, 22, 22, 24, 24, 18, 20].forEach((width, index) => { summarySheet.getColumn(index + 1).width = width; });
      styleExcelTable(summarySheet, summaryHeaderRow, ["Direction", "Challans", "Total quantity", "Total weight (kg)"], summaryHeaderRow.number + 3);
      summarySheet.getRow(summaryHeaderRow.number + 3).font = { bold: true };
      styleExcelTable(summarySheet, challanListHeaderRow, ["Direction", "Challan number", "Transfer date/time", "From warehouse", "To warehouse", "Total quantity", "Total weight (kg)"]);
      summarySheet.views = [{ showGridLines: false }];
      addChallanSheet("Received Challans", receivedChallans);
      addChallanSheet("Sent Challans", sentChallans);
      const workbookBytes = await workbook.xlsx.writeBuffer();
      const downloadUrl = URL.createObjectURL(new Blob([workbookBytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const anchor = document.createElement("a");
      const storeFilePart = report.storeName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "store";
      anchor.href = downloadUrl;
      anchor.download = `variation-${storeFilePart}-${parseDateInput(dateStart)}-to-${parseDateInput(dateEnd)}.xlsx`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (downloadError) {
      setExportError(downloadError instanceof Error ? downloadError.message : "Couldn't create the Excel report.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="relative mb-6 overflow-hidden rounded-[22px] bg-gradient-to-br from-[#2563EB] via-[#1E4FD1] to-[#0B1A33] p-6 text-white shadow-[0_24px_48px_-24px_rgba(37,99,235,0.7)] sm:p-8">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute bottom-[-40px] right-40 h-32 w-32 rounded-full bg-white/[0.07]" />
          <div className="relative">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] backdrop-blur"><Scale size={12} /> Inventory accuracy</span>
            <h1 className="mt-4 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[38px]">Variation Report</h1>
            <p className="mt-2 max-w-2xl text-[12px] leading-5 text-white/75">Compare the counted closing stock against the expected quantity, calculated from opening stock, transfers, and sales.</p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {formulaSteps.map((step, index) => <span key={step} className={`rounded-lg px-3 py-1.5 text-[10px] font-semibold ${index === formulaSteps.length - 1 ? "bg-white text-[#1E4FD1]" : "bg-white/12 text-white/90 ring-1 ring-white/15"}`}>{step}</span>)}
            </div>
          </div>
        </div>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className={`inline-flex rounded-xl border p-1 ${p.tabs}`} role="tablist" aria-label="Variation report mode">
            <button type="button" role="tab" aria-selected={reportMode === "daily"} onClick={() => setReportMode("daily")} className={`h-10 rounded-lg px-4 py-2 text-[11px] font-semibold transition sm:h-auto sm:py-2 ${reportMode === "daily" ? p.tabActive : p.tabIdle}`}>Day by day</button>
            <button type="button" role="tab" aria-selected={reportMode === "multiple"} onClick={() => setReportMode("multiple")} className={`h-10 rounded-lg px-4 py-2 text-[11px] font-semibold transition sm:h-auto sm:py-2 ${reportMode === "multiple" ? p.tabActive : p.tabIdle}`}>Multiple dates</button>
          </div>
          <div className="flex flex-wrap gap-2"><button type="button" disabled={!reportMatchesFilters || loadingReport || exporting} onClick={() => void shareReport()} className={`inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${p.ghost}`}><Share2 size={14} /> Share</button><button type="button" disabled={!reportMatchesFilters || loadingReport || exporting} onClick={() => void downloadReport()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[11px] font-semibold text-white shadow-[0_8px_20px_-8px_rgba(37,99,235,0.8)] transition hover:bg-[#2563EB]/90 disabled:cursor-not-allowed disabled:opacity-50">{exporting ? <><LoaderCircle size={14} className="animate-spin" /> Preparing Excel…</> : <><Download size={14} /> Download Excel</>}</button></div>
        </div>

        <div className={`mb-4 grid gap-4 rounded-[18px] border p-4 sm:grid-cols-3 sm:p-5 ${p.card}`}>
          <div><label htmlFor="variationStore" className={`mb-2 block text-[10px] font-semibold ${p.muted}`}>Store / Warehouse</label><select id="variationStore" value={storeId} onChange={(event) => setStoreId(event.target.value)} disabled={loadingStores} className={`${inputClass} appearance-none disabled:opacity-60`}><option value="">Select a store / warehouse</option>{stores.map((store) => <option key={store.storeId} value={store.storeId}>{store.name}{store.storeNumber ? ` · ${store.storeNumber}` : ""}</option>)}</select></div>
          <DateField id="variationDateStart" label="From date" value={dateStart} onChange={setDateStart} />
          <DateField id="variationDateEnd" label="To date" value={dateEnd} onChange={setDateEnd} />
        </div>
        <p className={`mb-5 text-[10px] ${p.faint}`}>Use the same date for a one-day report.</p>

        {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/25 bg-[#e58b7e]/[0.08] px-4 py-3 text-[11px] text-[#c2453a]">{error}</p>}
        {exportError && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/25 bg-[#e58b7e]/[0.08] px-4 py-3 text-[11px] text-[#c2453a]">{exportError}</p>}
        {shareStatus && <p role="status" className="mb-4 text-[11px] font-medium text-[#2563EB]">{shareStatus}</p>}

        {showSummary && <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {summaryCards.map(({ label, value, icon: Icon, tone }) => <div key={label} className={`rounded-[16px] border p-4 ${p.card}`}>
            <div className="flex items-center justify-between gap-2"><span className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${p.muted}`}>{label}</span><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tone}`}><Icon size={15} /></span></div>
            <p className={`mt-3 font-mono text-[18px] font-semibold tracking-[-0.02em] sm:text-[20px] ${p.heading}`}>{value}</p>
          </div>)}
        </div>}

        {!storeId && !loadingStores && <div className={`flex min-h-[240px] flex-col items-center justify-center rounded-[20px] border border-dashed px-5 text-center ${p.dashed}`}><span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#2563EB]/10 text-[#2563EB]"><MapPin size={20} /></span><h2 className={`text-[14px] font-semibold ${p.heading}`}>Select a store to view variation</h2><p className={`mt-2 text-[11px] ${p.muted}`}>Choose the warehouse and date range you want to review.</p></div>}
        {storeId && (loadingReport ? <div className={`flex min-h-[280px] items-center justify-center rounded-[18px] border ${p.card}`}><LoaderCircle size={20} className="animate-spin text-[#2563EB]" /></div> : error ? null : report?.days.length ? reportMode === "daily" ? <div className="space-y-5">{report.days.map((day) => <DailyVariationSection key={day.dateKey} day={day} onSelectChallan={setSelectedChallan} />)}</div> : <MultipleDatesSection report={report} startDate={parseDateInput(dateStart)!} endDate={parseDateInput(dateEnd)!} onSelectChallan={setSelectedChallan} /> : <div className={`flex min-h-[240px] flex-col items-center justify-center rounded-[18px] border border-dashed px-5 text-center ${p.dashed}`}><span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#2563EB]/10 text-[#2563EB]"><Scale size={20} /></span><h2 className={`text-[14px] font-semibold ${p.heading}`}>No products available</h2><p className={`mt-2 text-[11px] ${p.muted}`}>Enable products for stock templates to include them in this report.</p></div>)}
      </section>
      {selectedChallan && <ChallanDialog challan={selectedChallan} onClose={() => setSelectedChallan(null)} />}
    </InventoryLayout>
  );
}
