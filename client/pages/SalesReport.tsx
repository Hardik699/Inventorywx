import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BarChart3, ChevronDown, Download, LoaderCircle } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { TablePagination, usePagination } from "@/components/TablePagination";

type Store = { storeId: string; storeNumber?: number; name: string };
type SalesReportRow = {
  storeId: string;
  storeNumber: number;
  storeName: string;
  productId: string;
  productNumber: number;
  productName: string;
  netQuantity: number;
  totalWeightKg: number;
  totalNetSales: number;
  rowCount: number;
};
type SalesReportResponse = { rows: SalesReportRow[]; dates: string[]; categories: string[]; message?: string };

const filterClass = "relative min-w-0 flex-1 rounded-xl border border-white/[0.09] bg-[#020B1F] text-[11px] text-white/75";
const localDateKey = (value: string) => {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const dateLabel = (key: string) => {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString();
};
const columnLetter = (column: number) => {
  let letters = "";
  for (let value = column; value > 0; value = Math.floor((value - 1) / 26)) {
    letters = String.fromCharCode(65 + ((value - 1) % 26)) + letters;
  }
  return letters;
};

export default function SalesReport() {
  const navigate = useNavigate();
  const [stores, setStores] = useState<Store[]>([]);
  const [rows, setRows] = useState<SalesReportRow[]>([]);
  const [saleDates, setSaleDates] = useState<string[]>([]);
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [selectedStores, setSelectedStores] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingStores, setLoadingStores] = useState(true);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadStores() {
      try {
        const response = await fetch("/api/inventory/stores", { credentials: "same-origin" });
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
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
  }, [navigate]);

  const dateSelection = selectedDates.join(",");
  const storeSelection = selectedStores.join(",");
  const categorySelection = selectedCategories.join(",");

  useEffect(() => {
    let active = true;
    async function loadReport() {
      setLoading(true);
      setError("");
      const params = new URLSearchParams();
      if (dateSelection) {
        dateSelection.split(",").forEach((key) => {
          const [year, month, day] = key.split("-").map(Number);
          const start = new Date(year, month - 1, day);
          const end = new Date(year, month - 1, day + 1);
          params.append("dateStart", start.toISOString());
          params.append("dateEnd", end.toISOString());
        });
      }
      if (storeSelection) storeSelection.split(",").forEach((storeId) => params.append("storeId", storeId));
      if (categorySelection) categorySelection.split(",").forEach((category) => params.append("category", category));
      try {
        const response = await fetch(`/api/inventory/sales/report?${params}`, { credentials: "same-origin" });
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        const result = await response.json() as SalesReportResponse;
        if (!response.ok) throw new Error(result.message ?? "Couldn't load the sales report.");
        if (active) {
          setRows(result.rows);
          setSaleDates(result.dates);
          setCategories(result.categories);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load the sales report.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadReport();
    return () => { active = false; };
  }, [dateSelection, storeSelection, categorySelection, navigate]);

  const availableDates = useMemo(() => [...new Set(saleDates.map(localDateKey))].sort().reverse(), [saleDates]);
  const totalQuantity = rows.reduce((total, row) => total + row.netQuantity, 0);
  const totalWeightKg = rows.reduce((total, row) => total + row.totalWeightKg, 0);
  const totalNetSales = rows.reduce((total, row) => total + row.totalNetSales, 0);
  const toggle = (values: string[], setter: (next: string[]) => void, value: string) => {
    setter(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  };
  const { pagedItems, page, pageCount, pageSize, setPage, setPageSize, totalItems } = usePagination(rows);
  const exportProducts = useMemo(() => {
    const productsById = new Map<string, { productId: string; productName: string }>();
    rows.forEach((row) => {
      if (!productsById.has(row.productId)) productsById.set(row.productId, { productId: row.productId, productName: row.productName });
    });
    return [...productsById.values()];
  }, [rows]);

  async function exportSales() {
    if (!rows.length) return;
    setExporting(true);
    setExportError("");
    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Stockwell Inventory";
      workbook.title = "Sales Report";
      const sheet = workbook.addWorksheet("Sales Report");

      const reportStores = [...new Map(rows.map((row) => [row.storeId, row])).values()]
        .sort((a, b) => a.storeNumber - b.storeNumber)
        .map((row) => ({ storeId: row.storeId, storeName: row.storeName }));
      const lastColumn = 1 + reportStores.length * 2;
      const lastLetter = columnLetter(lastColumn);
      const navy = "FF020B1F";
      const blue = "FF2563EB";
      const slate = "FF6A7D97";
      const solid = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } });
      const hairline = { style: "thin" as const, color: { argb: "FFE2E8F0" } };
      const qtyFormat = '#,##0;-#,##0;"-"';
      const kgFormat = '#,##0.000;-#,##0.000;"-"';

      const titleRow = sheet.addRow(["Sales Report"]);
      titleRow.height = 32;
      titleRow.font = { size: 16, bold: true, color: { argb: "FFFFFFFF" } };
      titleRow.alignment = { vertical: "middle", indent: 1 };
      sheet.mergeCells(titleRow.number, 1, titleRow.number, lastColumn);
      titleRow.getCell(1).fill = solid(navy);

      const metaRows: [string, string][] = [
        ["Sale dates", selectedDates.length ? selectedDates.map(dateLabel).join(", ") : "All dates"],
        ["Stores", selectedStores.length ? stores.filter((store) => selectedStores.includes(store.storeId)).map((store) => store.name).join(", ") : "All stores"],
        ["Categories", selectedCategories.length ? selectedCategories.join(", ") : "All categories"],
        ["Generated", new Date().toLocaleString()],
      ];
      metaRows.forEach(([label, value]) => {
        const row = sheet.addRow([label, value]);
        row.getCell(1).font = { bold: true, color: { argb: slate } };
        row.getCell(2).font = { color: { argb: navy } };
      });

      sheet.addRow([]);
      const storeRow = sheet.addRow(["Store / Warehouse", ...reportStores.flatMap((store) => [store.storeName, ""])]);
      storeRow.height = 22;
      reportStores.forEach((_, index) => {
        const start = 2 + index * 2;
        sheet.mergeCells(storeRow.number, start, storeRow.number, start + 1);
      });
      storeRow.eachCell({ includeEmpty: true }, (cell, column) => {
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = solid(column === 1 ? navy : blue);
        cell.alignment = { horizontal: column === 1 ? "left" : "center", vertical: "middle", indent: column === 1 ? 1 : 0 };
      });

      const headerRow = sheet.addRow(["Product", ...reportStores.flatMap(() => ["Qty", "Kg"])]);
      headerRow.height = 24;
      headerRow.eachCell((cell, column) => {
        cell.font = { bold: true, color: { argb: navy } };
        cell.fill = solid("FFF1F5F9");
        cell.alignment = { horizontal: column === 1 ? "left" : "center", vertical: "middle", indent: column === 1 ? 1 : 0 };
        cell.border = { bottom: { style: "medium", color: { argb: navy } } };
      });

      const salesByProductStore = new Map(rows.map((row) => [`${row.productId}:${row.storeId}`, row]));
      exportProducts.forEach((product) => {
        sheet.addRow([product.productName, ...reportStores.flatMap((store) => {
          const match = salesByProductStore.get(`${product.productId}:${store.storeId}`);
          return [match?.netQuantity ?? 0, match?.totalWeightKg ?? 0];
        })]);
      });

      const firstDataRow = headerRow.number + 1;
      const lastDataRow = sheet.rowCount;
      for (let number = firstDataRow; number <= lastDataRow; number += 1) {
        const row = sheet.getRow(number);
        row.height = 20;
        row.eachCell((cell, column) => {
          cell.font = { color: { argb: navy } };
          cell.border = { bottom: hairline };
          if ((number - firstDataRow) % 2 === 1) cell.fill = solid("FFF8FAFC");
          cell.alignment = { vertical: "middle", horizontal: column === 1 ? "left" : "right", indent: column === 1 ? 1 : 0 };
          if (column > 1) cell.numFmt = column % 2 === 0 ? qtyFormat : kgFormat;
        });
      }

      const totalsRow = sheet.addRow(["Total", ...reportStores.flatMap((store, index) => {
        const qtyColumn = columnLetter(2 + index * 2);
        const kgColumn = columnLetter(3 + index * 2);
        const storeRows = rows.filter((row) => row.storeId === store.storeId);
        return [
          { formula: `SUM(${qtyColumn}${firstDataRow}:${qtyColumn}${lastDataRow})`, result: storeRows.reduce((total, row) => total + row.netQuantity, 0) },
          { formula: `SUM(${kgColumn}${firstDataRow}:${kgColumn}${lastDataRow})`, result: storeRows.reduce((total, row) => total + row.totalWeightKg, 0) },
        ];
      })]);
      totalsRow.height = 22;
      totalsRow.eachCell((cell, column) => {
        cell.font = { bold: true, color: { argb: navy } };
        cell.fill = solid("FFEFF6FF");
        cell.border = { top: { style: "medium", color: { argb: blue } } };
        cell.alignment = { vertical: "middle", horizontal: column === 1 ? "left" : "right", indent: column === 1 ? 1 : 0 };
        if (column > 1) cell.numFmt = column % 2 === 0 ? qtyFormat : kgFormat;
      });

      sheet.getColumn(1).width = 38;
      sheet.columns.slice(1).forEach((column) => { column.width = 13; });
      sheet.views = [{ state: "frozen", xSplit: 1, ySplit: headerRow.number, showGridLines: false }];
      sheet.autoFilter = `A${headerRow.number}:${lastLetter}${lastDataRow}`;
      sheet.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
      const workbookBytes = await workbook.xlsx.writeBuffer();
      const downloadUrl = URL.createObjectURL(new Blob([workbookBytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = `sales-report-${selectedDates.length ? selectedDates.join("_") : "all-dates"}.xlsx`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (downloadError) {
      setExportError(downloadError instanceof Error ? downloadError.message : "Couldn't create the Sales Report Excel file.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="mb-7">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Sales analytics</p>
          <h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Sales Report</h1>
          <p className="mt-2 text-[12px] text-white/40">Product-wise and store-wise totals from imported sales rows.</p>
        </div>

        <div className="mb-6 grid gap-3 rounded-[16px] border border-white/[0.07] bg-[#020B1F] p-4 sm:grid-cols-3 sm:p-5">
          <details className={filterClass}>
            <summary className="flex h-11 cursor-pointer list-none items-center justify-between px-3.5"><span>{selectedDates.length ? `${selectedDates.length} dates selected` : "All dates"}</span><ChevronDown size={14} className="text-white/40" /></summary>
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-64 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#020B1F] p-2 shadow-2xl">
              <button type="button" onClick={() => setSelectedDates([])} className="mb-1 w-full rounded-lg px-2 py-2 text-left text-[10px] text-[#2563EB] hover:bg-white/[0.05]">Clear selection · all dates</button>
              {availableDates.length ? availableDates.map((date) => <label key={date} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-[10px] hover:bg-white/[0.04]"><input type="checkbox" checked={selectedDates.includes(date)} onChange={() => toggle(selectedDates, setSelectedDates, date)} className="accent-[#2563EB]" />{dateLabel(date)}</label>) : <p className="px-2 py-3 text-[10px] text-white/35">No imported sales dates</p>}
            </div>
          </details>

          <details className={filterClass}>
            <summary className="flex h-11 cursor-pointer list-none items-center justify-between px-3.5"><span>{selectedStores.length ? `${selectedStores.length} stores selected` : "All stores"}</span><ChevronDown size={14} className="text-white/40" /></summary>
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-64 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#020B1F] p-2 shadow-2xl">
              <button type="button" onClick={() => setSelectedStores([])} className="mb-1 w-full rounded-lg px-2 py-2 text-left text-[10px] text-[#2563EB] hover:bg-white/[0.05]">Clear selection · all stores</button>
              {loadingStores ? <p className="px-2 py-3 text-[10px] text-white/35">Loading stores…</p> : stores.map((store) => <label key={store.storeId} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-[10px] hover:bg-white/[0.04]"><input type="checkbox" checked={selectedStores.includes(store.storeId)} onChange={() => toggle(selectedStores, setSelectedStores, store.storeId)} className="accent-[#2563EB]" />{store.name}{store.storeNumber ? <span className="text-white/35">· {store.storeNumber}</span> : null}</label>)}
            </div>
          </details>

          <details className={filterClass}>
            <summary className="flex h-11 cursor-pointer list-none items-center justify-between px-3.5"><span>{selectedCategories.length ? `${selectedCategories.length} categories selected` : "All categories"}</span><ChevronDown size={14} className="text-white/40" /></summary>
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-64 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#020B1F] p-2 shadow-2xl">
              <button type="button" onClick={() => setSelectedCategories([])} className="mb-1 w-full rounded-lg px-2 py-2 text-left text-[10px] text-[#2563EB] hover:bg-white/[0.05]">Clear selection · all categories</button>
              {categories.map((category) => <label key={category} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-[10px] hover:bg-white/[0.04]"><input type="checkbox" checked={selectedCategories.includes(category)} onChange={() => toggle(selectedCategories, setSelectedCategories, category)} className="accent-[#2563EB]" />{category}</label>)}
            </div>
          </details>
        </div>

        {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}

        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Product / store pairs</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-white/85">{rows.length}</p></div>
          <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Product sale qty (netQuantity)</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-white/85">{totalQuantity}</p></div>
          <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Weight sold (kg)</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-white/85">{totalWeightKg.toFixed(3)} kg</p></div>
          <div className="rounded-xl border border-[#2563EB]/20 bg-[#2563EB]/[0.05] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Net sales</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-[#2563EB]">₹{totalNetSales.toFixed(2)}</p></div>
        </div>

        <div className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]">
          <div className="flex flex-wrap items-center gap-2.5 border-b border-white/[0.07] px-4 py-3.5 sm:px-5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#2563EB]/[0.08] text-[#2563EB]"><BarChart3 size={15} /></span><div className="min-w-0"><h2 className="text-[12px] font-semibold">Sales by store and product</h2><p className="mt-1 text-[9px] text-white/35">Totals combine matching rows across selected dates.</p></div><div className="ml-auto flex flex-wrap items-center gap-2"><button type="button" aria-label="Export Sales Report to Excel" onClick={() => void exportSales()} disabled={!rows.length || loading || exporting} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#2563EB]/25 px-2.5 text-[9px] font-medium text-[#2563EB] transition hover:bg-[#2563EB]/[0.08] sm:h-8 disabled:cursor-not-allowed disabled:opacity-40"><Download size={12} />{exporting ? "Exporting…" : "Export Excel"}</button></div></div>
          {exportError && <p role="alert" className="mx-4 mt-3 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297] sm:mx-5">{exportError}</p>}
          {loading ? <div className="flex min-h-[180px] items-center justify-center"><LoaderCircle size={19} className="animate-spin text-[#2563EB]" /></div> : rows.length ? (
            <>
            <div className="overflow-x-auto"><table className="w-full min-w-[880px] text-left">
              <thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-4 py-3.5">Store / Warehouse</th><th className="px-4 py-3.5">Product</th><th className="px-4 py-3.5">Product sale qty (netQuantity)</th><th className="px-4 py-3.5">Weight sold (kg)</th><th className="px-4 py-3.5">Net sales</th><th className="px-4 py-3.5">Rows</th></tr></thead>
              <tbody>{pagedItems.map((row) => <tr key={`${row.storeId}:${row.productId}`} className="border-b border-white/[0.045] last:border-0 hover:bg-white/[0.02]"><td className="px-4 py-4"><p className="text-[11px] font-medium text-white/85">{row.storeName}</p><p className="mt-1 text-[9px] text-white/40">ID {row.storeNumber}</p></td><td className="px-4 py-4"><p className="text-[11px] font-medium text-white/85">{row.productName}</p><p className="mt-1 text-[9px] text-white/40">ID {row.productNumber}</p></td><td className="px-4 py-4 font-mono text-[11px] text-white/75">{row.netQuantity}</td><td className="px-4 py-4 font-mono text-[11px] text-white/75">{row.totalWeightKg.toFixed(3)} kg</td><td className="px-4 py-4 font-mono text-[11px] text-[#2563EB]">₹{row.totalNetSales.toFixed(2)}</td><td className="px-4 py-4 font-mono text-[10px] text-white/55">{row.rowCount}</td></tr>)}</tbody>
            </table></div>
            <TablePagination page={page} pageCount={pageCount} pageSize={pageSize} totalItems={totalItems} onPageChange={setPage} onPageSizeChange={setPageSize} />
            </>
          ) : <div className="flex min-h-[220px] flex-col items-center justify-center px-5 text-center"><BarChart3 size={20} className="mb-3 text-[#2563EB]" /><h2 className="text-[13px] font-semibold">No sales for these filters</h2><p className="mt-2 text-[10px] text-white/40">Import a sales workbook or change the selected dates and stores.</p></div>}
        </div>
      </section>
    </InventoryLayout>
  );
}
