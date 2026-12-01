import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, LoaderCircle } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { useDashboardTheme } from "@/components/InventoryTheme";

type FilterOptions = {
  deliveryTypes: string[];
  deliveryDates: string[];
  areas: string[];
};

type ReportCell = string | number | null;
type ReportColumn = { label: string; product: boolean; kgPerUnit: number | null };
type LocationSaleReport = {
  columns: ReportColumn[];
  rows: ReportCell[][];
  totals: (number | null)[];
  totalKg: (number | null)[];
};

async function loadOptions(column: string, params: Record<string, string> = {}) {
  const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== "")).toString();
  const query = search ? `?${search}` : "";
  try {
    const response = await fetch(`/api/inventory/website-orders/options/${column}${query}`, { credentials: "same-origin" });
    return response.ok ? await response.json() as string[] : [];
  } catch {
    return [];
  }
}

type ReportFilters = {
  deliveryType: string;
  deliveryDate: string[];
  area: string;
  zone: string;
  manualDispatchDate: string;
  address: string;
};

function reportParams(filters: ReportFilters, format?: ExportFormat) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== "") params.append(key, item);
    }
  }
  if (format) params.append("format", format);
  return params;
}

function reportFilters(deliveryType: string, deliveryDates: string[], area: string, zone: string, manualDispatchDate: string, address: string): ReportFilters {
  const isDelivery = deliveryType.trim().toLowerCase() === "delivery";
  const isPickup = deliveryType.trim().toLowerCase().includes("pickup");
  return {
    deliveryType,
    deliveryDate: deliveryDates,
    area: isDelivery ? area : "",
    zone: isDelivery ? zone : "",
    manualDispatchDate: isDelivery ? manualDispatchDate : "",
    address: isPickup ? address : "",
  };
}

async function loadReport(filters: ReportFilters, signal: AbortSignal) {
  const params = reportParams(filters);
  const response = await fetch(`/api/inventory/website-orders/location-sale-report?${params}`, { credentials: "same-origin", signal }).catch(() => null);
  if (!response?.ok) throw new Error("Report could not be loaded.");
  const data = await response.json() as Partial<LocationSaleReport>;
  if (!Array.isArray(data.columns) || !Array.isArray(data.rows) || !Array.isArray(data.totals) || !Array.isArray(data.totalKg)) {
    throw new Error("Report could not be loaded.");
  }
  return data as LocationSaleReport;
}

type ExportFormat = "delivery" | "pickup" | "location" | "location2";

const exportFormats: { format: ExportFormat; label: string }[] = [
  { format: "delivery", label: "Delivery Excel" },
  { format: "pickup", label: "Pickup Excel" },
  { format: "location", label: "Location Pickup Excel" },
  { format: "location2", label: "Location Pickup 2 Excel" },
];

async function downloadReportExcel(filters: ReportFilters, format: ExportFormat) {
  const params = reportParams(filters, format);
  const response = await fetch(`/api/inventory/website-orders/location-sale-report.xlsx?${params}`, { credentials: "same-origin" }).catch(() => null);
  if (!response?.ok) throw new Error("Excel could not be exported.");
  const downloadUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = downloadUrl;
  anchor.download = `${format}-report.xlsx`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

function formatNumber(value: number) {
  return Number(value.toFixed(3)).toLocaleString("en-IN", { maximumFractionDigits: 3 });
}

function formatCell(cell: ReportCell) {
  if (cell === null) return "";
  return typeof cell === "number" ? formatNumber(cell) : cell;
}

function DateMultiSelect({ id, label, options, selected, onChange, selectClass, panelClass, labelClass }: {
  id: string;
  label: string;
  options: string[];
  selected: string[];
  onChange: (values: string[]) => void;
  selectClass: string;
  panelClass: string;
  labelClass: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function closeOnOutsideClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, [open]);

  const summary = selected.length === 0
    ? `Select ${label}`
    : selected.length <= 2 ? selected.join(", ") : `${selected.length} dates selected`;

  function toggle(value: string) {
    onChange(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value]);
  }

  return (
    <div className="relative" ref={containerRef}>
      <label htmlFor={id} className={labelClass}>{label}</label>
      <button id={id} type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((value) => !value)} className={`${selectClass} flex items-center justify-between gap-2 text-left`}>
        <span className="truncate">{summary}</span>
        <ChevronDown size={16} className="shrink-0" />
      </button>
      {open && (
        <div className={`absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border p-1 shadow-lg ${panelClass}`}>
          {options.length === 0 && <p className="px-3 py-2 text-[14px] text-[#6A7D97]">No dates available</p>}
          {options.map((value) => (
            <label key={value} className="flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-[14px] hover:bg-[#2563EB]/10">
              <input type="checkbox" checked={selected.includes(value)} onChange={() => toggle(value)} />
              {value}
            </label>
          ))}
          {selected.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="mt-1 w-full rounded-md px-3 py-2 text-left text-[14px] text-[#2563EB] hover:bg-[#2563EB]/10">Clear selection</button>
          )}
        </div>
      )}
    </div>
  );
}

export default function LocationSaleQty() {
  const { theme } = useDashboardTheme();
  const isLight = theme === "light";
  const [options, setOptions] = useState<FilterOptions>({ deliveryTypes: [], deliveryDates: [], areas: [] });
  const [addressOptions, setAddressOptions] = useState<string[]>([]);
  const [zoneOptions, setZoneOptions] = useState<string[]>([]);
  const [dispatchDateOptions, setDispatchDateOptions] = useState<string[]>([]);
  const [deliveryType, setDeliveryType] = useState("");
  const [deliveryDates, setDeliveryDates] = useState<string[]>([]);
  const [manualDispatchDate, setManualDispatchDate] = useState("");
  const [area, setArea] = useState("");
  const [zone, setZone] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<LocationSaleReport | null>(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      const [deliveryTypes, deliveryDates, areas] = await Promise.all([
        loadOptions("delivery-type"),
        loadOptions("delivery-date"),
        loadOptions("area"),
      ]);
      if (!active) return;
      setOptions({ deliveryTypes, deliveryDates, areas });
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([loadOptions("zone", { area }), loadOptions("manual-dispatch-date", { area })]).then(([zones, dispatchDates]) => {
      if (!active) return;
      setZoneOptions(zones);
      setDispatchDateOptions(dispatchDates);
      setZone(area && zones.length === 1 ? zones[0] : "");
      setManualDispatchDate(area && dispatchDates.length === 1 ? dispatchDates[0] : "");
    });
    return () => {
      active = false;
    };
  }, [area]);

  useEffect(() => {
    let active = true;
    loadOptions("address", { deliveryType }).then((addresses) => {
      if (!active) return;
      setAddressOptions(addresses);
      setAddress("");
    });
    return () => {
      active = false;
    };
  }, [deliveryType]);

  useEffect(() => {
    const controller = new AbortController();
    setReportLoading(true);
    setReportError("");
    loadReport(reportFilters(deliveryType, deliveryDates, area, zone, manualDispatchDate, address), controller.signal)
      .then((data) => {
        setReport(data);
        setReportLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setReportError("Report could not be loaded.");
        setReportLoading(false);
      });
    return () => controller.abort();
  }, [deliveryType, deliveryDates, area, zone, manualDispatchDate, address]);

  async function exportExcel(format: ExportFormat) {
    setExportMenuOpen(false);
    setExporting(true);
    setExportError("");
    try {
      await downloadReportExcel(reportFilters(deliveryType, deliveryDates, area, zone, manualDispatchDate, address), format);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Excel could not be exported.");
    } finally {
      setExporting(false);
    }
  }

  const isDelivery = deliveryType.trim().toLowerCase() === "delivery";
  const isPickup = deliveryType.trim().toLowerCase().includes("pickup");
  const exportEnabled: Record<ExportFormat, boolean> = {
    delivery: isDelivery,
    pickup: isPickup,
    location: deliveryType !== "",
    location2: deliveryType !== "",
  };
  const cardClass = isLight ? "border-[#6A7D97]/30 bg-white text-[#0F172A]" : "border-[#6A7D97]/30 bg-[#0B1A33] text-white";
  const selectClass = `h-10 w-full rounded-lg border px-3 text-[14px] outline-none focus:border-[#2563EB] ${isLight ? "border-[#6A7D97]/40 bg-white text-[#0F172A]" : "border-[#6A7D97]/40 bg-[#020B1F] text-white"}`;
  const labelClass = "mb-2 block text-[14px] font-semibold";
  const cellClass = "px-4 py-3 whitespace-nowrap";
  const borderClass = isLight ? "border-[#6A7D97]/20" : "border-[#6A7D97]/30";

  return (
    <InventoryLayout>
      <section className="min-w-0 flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className={`grid gap-5 rounded-xl border p-5 shadow-sm sm:grid-cols-2 sm:max-w-3xl ${cardClass}`}>
          {loading ? (
            <div className="flex items-center gap-2 text-[14px] text-[#6A7D97] sm:col-span-2"><LoaderCircle size={16} className="animate-spin" /> Loading...</div>
          ) : (
            <>
              <div>
                <label htmlFor="delivery-type" className={labelClass}>Delivery Type</label>
                <select id="delivery-type" value={deliveryType} onChange={(event) => setDeliveryType(event.target.value)} className={selectClass}>
                  <option value="">Select Delivery Type</option>
                  {options.deliveryTypes.map((type) => <option key={type} value={type}>{type}</option>)}
                </select>
              </div>
              <DateMultiSelect
                id="delivery-date"
                label="Delivery Date"
                options={options.deliveryDates}
                selected={deliveryDates}
                onChange={setDeliveryDates}
                selectClass={selectClass}
                panelClass={cardClass}
                labelClass={labelClass}
              />
              {isPickup && (
                <div>
                  <label htmlFor="address" className={labelClass}>Address</label>
                  <select id="address" value={address} onChange={(event) => setAddress(event.target.value)} className={selectClass}>
                    <option value="">Select Address</option>
                    {addressOptions.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </div>
              )}
              {isDelivery && (
                <>
                  <div>
                    <label htmlFor="manual-dispatch-date" className={labelClass}>Manual Dispatch Date</label>
                    <select id="manual-dispatch-date" value={manualDispatchDate} onChange={(event) => setManualDispatchDate(event.target.value)} className={selectClass}>
                      <option value="">Select Manual Dispatch Date</option>
                      {dispatchDateOptions.map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="area" className={labelClass}>Area</label>
                    <select id="area" value={area} onChange={(event) => setArea(event.target.value)} className={selectClass}>
                      <option value="">Select Area</option>
                      {options.areas.map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="zone" className={labelClass}>Zone</label>
                    <select id="zone" value={zone} onChange={(event) => setZone(event.target.value)} className={selectClass}>
                      <option value="">Select Zone</option>
                      {zoneOptions.map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {reportLoading && !report ? (
          <div className="mt-6 flex items-center gap-2 text-[14px] text-[#6A7D97]"><LoaderCircle size={16} className="animate-spin" /> Loading report...</div>
        ) : reportError || !report ? (
          <p className="mt-6 text-[14px] text-red-500">{reportError || "Report could not be loaded."}</p>
        ) : report.rows.length === 0 ? (
          <p className="mt-6 text-[14px] text-[#6A7D97]">No orders match the selected filters.</p>
        ) : (
          <>
          <div className="relative mt-4 flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={() => setExportMenuOpen((open) => !open)}
              disabled={exporting}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-[14px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              {exporting ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />} Export Excel
            </button>
            {exportMenuOpen && (
              <div className={`absolute right-0 top-full z-10 mt-2 flex w-56 flex-col rounded-lg border p-1 shadow-lg ${cardClass}`}>
                {exportFormats.map(({ format, label }) => (
                  <button
                    key={format}
                    type="button"
                    onClick={() => void exportExcel(format)}
                    disabled={!exportEnabled[format]}
                    className="rounded-md px-3 py-2.5 text-left text-[14px] hover:bg-[#2563EB]/10 disabled:opacity-40 sm:py-2"
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {reportLoading && <p className="text-[13px] text-[#6A7D97]">Updating...</p>}
            {exportError && <p role="alert" className="text-[13px] text-red-500">{exportError}</p>}
          </div>
          <div className={`mt-4 overflow-x-auto rounded-xl border shadow-sm ${cardClass}`}>
            <table className="w-full text-[14px]">
              <thead>
                <tr className={`border-b ${borderClass}`}>
                  {report.columns.map((column, index) => (
                    <th key={index} className={`px-4 py-3 font-semibold whitespace-nowrap ${column.product ? "text-right" : "text-left"}`}>{column.product ? column.label : ""}</th>
                  ))}
                </tr>
                <tr className={`border-b ${borderClass}`}>
                  {report.columns.map((column, index) => (
                    <th key={index} className={`px-4 py-3 font-semibold whitespace-nowrap ${column.product ? "text-right" : "text-left"}`}>{column.product ? "qty" : column.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row, rowIndex) => (
                  <tr key={rowIndex} className={`border-b ${borderClass}`}>
                    {row.map((cell, index) => (
                      <td key={index} className={`px-4 py-3 whitespace-nowrap ${report.columns[index].product ? "text-right" : "text-left"}`}>{formatCell(cell)}</td>
                    ))}
                  </tr>
                ))}
                <tr className={`border-b font-semibold ${borderClass}`}>
                  {report.columns.map((column, index) => (
                    <td key={index} className={cellClass}>{index === 0 ? "Total" : column.product ? formatNumber(report.totals[index] ?? 0) : ""}</td>
                  ))}
                </tr>
                <tr className="font-semibold">
                  {report.columns.map((column, index) => {
                    const kg = report.totalKg[index];
                    return <td key={index} className={cellClass}>{index === 0 ? "Total in kg" : column.product ? (kg === null ? "-" : formatNumber(kg)) : ""}</td>;
                  })}
                </tr>
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>
    </InventoryLayout>
  );
}
