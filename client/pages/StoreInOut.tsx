import { Fragment, useEffect, useMemo, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { useDashboardTheme } from "@/components/InventoryTheme";
import { styleExcelBody, styleExcelHeader, styleExcelTitle } from "@shared/excelStyle";

type StoreValue = { storeId: string; inQuantity: number; outQuantity: number; liveStock: number };
type StoreColumn = { storeId: string; name: string };
type StoreInOutRow = {
  productId: string;
  name: string;
  variation: string;
  unit: string;
  stores: StoreValue[];
  totalLiveStock: number;
  totalSale: number;
};
type StoreInOutReport = { stores: StoreColumn[]; rows: StoreInOutRow[] };

const localDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function formatNumber(value: number) {
  return Number(value.toFixed(3)).toLocaleString("en-IN", { maximumFractionDigits: 3 });
}

export default function StoreInOut() {
  const { theme } = useDashboardTheme();
  const isLight = theme === "light";
  const [dateStart, setDateStart] = useState(() => {
    const now = new Date();
    return localDateKey(new Date(now.getFullYear(), now.getMonth(), 1));
  });
  const [dateEnd, setDateEnd] = useState(() => localDateKey(new Date()));
  const [report, setReport] = useState<StoreInOutReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const rangeIsValid = Boolean(dateStart && dateEnd && dateStart <= dateEnd);

  useEffect(() => {
    if (!rangeIsValid) {
      setReport(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ dateStart, dateEnd, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    fetch(`/api/inventory/reports/store-in-out?${params}`, { credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Report could not be loaded.");
        return await response.json() as StoreInOutReport;
      })
      .then((data) => {
        if (!active) return;
        const rows = data.rows.filter((row) => row.stores.some((value) => value.inQuantity !== 0 || value.outQuantity !== 0));
        setReport({ stores: data.stores, rows });
      })
      .catch(() => {
        if (active) {
          setReport(null);
          setError("Report could not be loaded.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dateStart, dateEnd, rangeIsValid]);

  const totals = useMemo(() => {
    if (!report) return null;
    return report.stores.map((_, index) => report.rows.reduce(
      (sum, row) => ({
        inQuantity: sum.inQuantity + row.stores[index].inQuantity,
        outQuantity: sum.outQuantity + row.stores[index].outQuantity,
        liveStock: sum.liveStock + row.stores[index].liveStock,
      }),
      { inQuantity: 0, outQuantity: 0, liveStock: 0 },
    ));
  }, [report]);

  const grandTotals = useMemo(() => report?.rows.reduce(
    (sum, row) => ({ totalLiveStock: sum.totalLiveStock + row.totalLiveStock, totalSale: sum.totalSale + row.totalSale }),
    { totalLiveStock: 0, totalSale: 0 },
  ), [report]);

  async function downloadExcel() {
    if (!report || !report.rows.length) return;
    setExporting(true);
    setExportError("");
    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Stockwell Inventory";
      const sheet = workbook.addWorksheet("Store In Out");
      const columnCount = 1 + report.stores.length * 3 + 2;

      styleExcelTitle(sheet.addRow(["Store In Out"]), columnCount);
      sheet.addRow(["Date range", `${dateStart} – ${dateEnd}`]);
      sheet.addRow([]);

      const storeHeaderRow = sheet.addRow(["Item Name", ...report.stores.flatMap((store) => [store.name, "", ""]), "Total Live Stock", "Total Sale"]);
      const subHeaderRow = sheet.addRow(["", ...report.stores.flatMap(() => ["in", "Out", "Live Stock"]), "", ""]);
      sheet.mergeCells(storeHeaderRow.number, 1, subHeaderRow.number, 1);
      sheet.mergeCells(storeHeaderRow.number, columnCount - 1, subHeaderRow.number, columnCount - 1);
      sheet.mergeCells(storeHeaderRow.number, columnCount, subHeaderRow.number, columnCount);
      report.stores.forEach((_, index) => {
        const start = 2 + index * 3;
        sheet.mergeCells(storeHeaderRow.number, start, storeHeaderRow.number, start + 2);
      });
      [storeHeaderRow, subHeaderRow].forEach((row) => styleExcelHeader(row, columnCount));

      const firstBodyRow = subHeaderRow.number + 1;
      sheet.addRows(report.rows.map((row) => [
        `${row.name}${row.variation ? ` (${row.variation})` : ""}`,
        ...row.stores.flatMap((value) => [value.inQuantity, value.outQuantity, value.liveStock]),
        row.totalLiveStock,
        row.totalSale,
      ]));
      const totalRow = sheet.addRow([
        "Total",
        ...(totals ?? []).flatMap((total) => [total.inQuantity, total.outQuantity, total.liveStock]),
        grandTotals?.totalLiveStock ?? 0,
        grandTotals?.totalSale ?? 0,
      ]);
      styleExcelBody(sheet, firstBodyRow, totalRow.number, (column) => (column > 1 ? "#,##0" : undefined), columnCount);
      totalRow.font = { bold: true, color: { argb: "FF0F172A" } };

      sheet.getColumn(1).width = 36;
      for (let column = 2; column <= columnCount; column++) sheet.getColumn(column).width = 14;
      sheet.views = [{ state: "frozen", xSplit: 1, ySplit: subHeaderRow.number, showGridLines: false }];

      const workbookBytes = await workbook.xlsx.writeBuffer();
      const downloadUrl = URL.createObjectURL(new Blob([workbookBytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = `store-in-out-${dateStart}-to-${dateEnd}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(downloadUrl);
    } catch (downloadError) {
      setExportError(downloadError instanceof Error ? downloadError.message : "Couldn't create the Excel file.");
    } finally {
      setExporting(false);
    }
  }

  const cardClass = isLight ? "border-[#6A7D97]/30 bg-white text-[#0F172A]" : "border-[#6A7D97]/30 bg-[#0B1A33] text-white";
  const inputClass = `h-10 rounded-lg border px-3 text-[14px] outline-none focus:border-[#2563EB] ${isLight ? "border-[#6A7D97]/40 bg-white text-[#0F172A]" : "border-[#6A7D97]/40 bg-[#020B1F] text-white"}`;
  const borderClass = isLight ? "border-[#6A7D97]/20" : "border-[#6A7D97]/30";
  const headerClass = "bg-[#1E40AF] text-white";
  const stickyBodyClass = `sticky left-0 z-10 border-r ${borderClass} ${isLight ? "bg-white" : "bg-[#0B1A33]"}`;

  return (
    <InventoryLayout>
      <section className="min-w-0 flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className={`flex flex-wrap items-end gap-4 rounded-xl border p-5 shadow-sm ${cardClass}`}>
          <div>
            <label htmlFor="storeInOutDateStart" className="mb-2 block text-[14px] font-semibold">From date</label>
            <input id="storeInOutDateStart" type="date" value={dateStart} max={dateEnd || undefined} onChange={(event) => setDateStart(event.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="storeInOutDateEnd" className="mb-2 block text-[14px] font-semibold">To date</label>
            <input id="storeInOutDateEnd" type="date" value={dateEnd} min={dateStart || undefined} onChange={(event) => setDateEnd(event.target.value)} className={inputClass} />
          </div>
          {!rangeIsValid && <p role="alert" className="text-[13px] text-red-500">From date must be on or before To date.</p>}
          <button type="button" onClick={() => void downloadExcel()} disabled={!report || !report.rows.length || exporting} className="ml-auto inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-[14px] font-medium text-white transition-colors hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-40">
            {exporting ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />} Download Excel
          </button>
          {exportError && <p role="alert" className="w-full text-[13px] text-red-500">{exportError}</p>}
        </div>

        {loading ? (
          <div className="mt-6 flex items-center gap-2 text-[14px] text-[#6A7D97]"><LoaderCircle size={16} className="animate-spin" /> Loading report...</div>
        ) : error ? (
          <p className="mt-6 text-[14px] text-red-500">{error}</p>
        ) : report && report.rows.length === 0 ? (
          <p className="mt-6 text-[14px] text-[#6A7D97]">No products found.</p>
        ) : report && totals && grandTotals ? (
          <div className={`mt-6 overflow-x-auto rounded-xl border shadow-sm ${cardClass}`}>
            <table className="w-full text-[14px]">
              <thead>
                <tr className={`border-b ${borderClass} ${headerClass}`}>
                  <th className={`sticky left-0 z-20 border-r ${borderClass} ${headerClass}`} />
                  {report.stores.map((store) => (
                    <th key={store.storeId} colSpan={3} className="px-4 py-3 text-center font-semibold whitespace-nowrap">{store.name}</th>
                  ))}
                  <th rowSpan={2} className="px-4 py-3 text-right font-semibold whitespace-nowrap">Total Live Stock</th>
                  <th rowSpan={2} className="px-4 py-3 text-right font-semibold whitespace-nowrap">Total Sale</th>
                </tr>
                <tr className={`border-b ${borderClass} ${headerClass}`}>
                  <th className={`sticky left-0 z-20 border-r px-4 py-3 text-center font-semibold whitespace-nowrap ${borderClass} ${headerClass}`}>Item Name</th>
                  {report.stores.map((store) => (
                    <Fragment key={store.storeId}>
                      <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">in</th>
                      <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Out</th>
                      <th className="px-4 py-3 text-right font-semibold whitespace-nowrap">Live Stock</th>
                    </Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row) => (
                  <tr key={row.productId} className={`border-b ${borderClass}`}>
                    <td className={`px-4 py-3 whitespace-nowrap ${stickyBodyClass}`}>{row.name}{row.variation ? ` (${row.variation})` : ""}</td>
                    {row.stores.map((value) => (
                      <Fragment key={value.storeId}>
                        <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(value.inQuantity)}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(value.outQuantity)}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(value.liveStock)}</td>
                      </Fragment>
                    ))}
                    <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(row.totalLiveStock)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(row.totalSale)}</td>
                  </tr>
                ))}
                <tr className={`border-b font-semibold ${borderClass}`}>
                  <td className={`px-4 py-3 whitespace-nowrap ${stickyBodyClass}`}>Total</td>
                  {totals.map((total, index) => (
                    <Fragment key={report.stores[index].storeId}>
                      <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(total.inQuantity)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(total.outQuantity)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(total.liveStock)}</td>
                    </Fragment>
                  ))}
                  <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(grandTotals.totalLiveStock)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">{formatNumber(grandTotals.totalSale)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </InventoryLayout>
  );
}
