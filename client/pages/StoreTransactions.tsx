import { useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Download, LoaderCircle } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { DateField, dateKeyOf, todayDateKey, useReportInputClass } from "@/components/ReportControls";
import { TablePagination, usePagination } from "@/components/TablePagination";
import { styleExcelBody, styleExcelHeader, styleExcelTitle } from "@shared/excelStyle";

type Store = { storeId: string; name: string };
type TransferLine = {
  productId: string;
  name: string;
  variation: string;
  cartons: number;
  extraQuantity: number;
  unitsPerCarton: number;
  weightGrams: number;
  totalQuantity: number;
  totalWeightKg: number;
};
type Product = { productId: string; price: number };
type Transfer = {
  transferId: string;
  fromStoreId: string;
  fromStoreName: string;
  toStoreId: string;
  toStoreName: string;
  transferDate: string;
  challanNumber: string;
  items: TransferLine[];
};
type TransactionRow = {
  key: string;
  transferId: string;
  productId: string;
  transferDate: string;
  challanNumber: string;
  direction: "In" | "Out";
  fromStoreName: string;
  toStoreName: string;
  productName: string;
  variation: string;
  cartons: number;
  extraQuantity: number;
  unitsPerCarton: number;
  quantity: number;
  weightKg: number;
};

const formatNumber = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
const signedNumber = (value: number) => `${value > 0 ? "+" : ""}${formatNumber(value)}`;
const monthStartKey = () => `${todayDateKey().slice(0, 8)}01`;
const formatDateTime = (value: string) => new Date(value).toLocaleString();
const quantityColor = (value: number) => value < 0 ? "text-[#f0a297]" : value > 0 ? "text-[#2563EB]" : "text-white/65";
const columnKeyOf = (row: TransactionRow) => `${row.productId}|${row.variation}`;
const columnLabelOf = (row: TransactionRow) => `${row.productName}${row.variation ? ` ${row.variation}` : ""} (QTY)`;

export default function StoreTransactions() {
  const reportInputClass = useReportInputClass();
  const [stores, setStores] = useState<Store[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [priceByProduct, setPriceByProduct] = useState<Record<string, number>>({});
  const [storeIds, setStoreIds] = useState<string[]>([]);
  const [dateStart, setDateStart] = useState(monthStartKey);
  const [dateEnd, setDateEnd] = useState(todayDateKey);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [storesResponse, transfersResponse, productsResponse] = await Promise.all([
          fetch("/api/inventory/stores", { credentials: "same-origin" }),
          fetch("/api/inventory/transfers", { credentials: "same-origin" }),
          fetch("/api/inventory/products", { credentials: "same-origin" }),
        ]);
        const storesResult = await storesResponse.json() as Store[] | { message?: string };
        const transfersResult = await transfersResponse.json() as Transfer[] | { message?: string };
        const productsResult = await productsResponse.json() as Product[] | { message?: string };
        if (!storesResponse.ok) throw new Error("message" in storesResult ? storesResult.message ?? "Couldn't load stores." : "Couldn't load stores.");
        if (!transfersResponse.ok) throw new Error("message" in transfersResult ? transfersResult.message ?? "Couldn't load transfers." : "Couldn't load transfers.");
        if (!productsResponse.ok) throw new Error("message" in productsResult ? productsResult.message ?? "Couldn't load products." : "Couldn't load products.");
        if (active) {
          setStores(storesResult as Store[]);
          setTransfers(transfersResult as Transfer[]);
          setPriceByProduct(Object.fromEntries((productsResult as Product[]).map((product) => [product.productId, product.price])));
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load store transactions.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const rangeIsValid = Boolean(dateStart && dateEnd && dateStart <= dateEnd);
  const rows = useMemo<TransactionRow[]>(() => {
    if (!storeIds.length || !rangeIsValid) return [];
    return transfers
      .filter((transfer) => storeIds.includes(transfer.fromStoreId) !== storeIds.includes(transfer.toStoreId))
      .filter((transfer) => {
        const dateKey = dateKeyOf(new Date(transfer.transferDate));
        return dateKey >= dateStart && dateKey <= dateEnd;
      })
      .flatMap((transfer) => {
        const isIn = storeIds.includes(transfer.toStoreId);
        return transfer.items.map((item, index) => ({
          key: `${transfer.transferId}-${index}`,
          transferId: transfer.transferId,
          productId: item.productId,
          transferDate: transfer.transferDate,
          challanNumber: transfer.challanNumber,
          direction: isIn ? "In" as const : "Out" as const,
          fromStoreName: transfer.fromStoreName,
          toStoreName: transfer.toStoreName,
          productName: item.name,
          variation: item.variation,
          cartons: item.cartons,
          extraQuantity: item.extraQuantity,
          unitsPerCarton: item.unitsPerCarton,
          quantity: isIn ? item.totalQuantity : -item.totalQuantity,
          weightKg: isIn ? item.totalWeightKg : -item.totalWeightKg,
        }));
      })
      .sort((a, b) => a.transferDate.localeCompare(b.transferDate));
  }, [transfers, storeIds, dateStart, dateEnd, rangeIsValid]);

  const totals = useMemo(() => {
    const sumWhere = (direction: "In" | "Out" | null, pick: (row: TransactionRow) => number) =>
      rows.filter((row) => direction === null || row.direction === direction).reduce((total, row) => total + pick(row), 0);
    return {
      inQuantity: sumWhere("In", (row) => row.quantity),
      outQuantity: sumWhere("Out", (row) => row.quantity),
      netQuantity: sumWhere(null, (row) => row.quantity),
      inWeightKg: sumWhere("In", (row) => row.weightKg),
      outWeightKg: sumWhere("Out", (row) => row.weightKg),
      netWeightKg: sumWhere(null, (row) => row.weightKg),
    };
  }, [rows]);

  const pagination = usePagination(rows);
  const selectedStores = stores.filter((store) => storeIds.includes(store.storeId));
  const selectedStoreLabel = selectedStores.length && selectedStores.length === stores.length ? "All warehouses" : storeIds.length ? `${storeIds.length} warehouses selected` : "Select warehouses";

  function toggleStore(storeId: string) {
    setStoreIds((current) => current.includes(storeId) ? current.filter((id) => id !== storeId) : [...current, storeId]);
  }

  async function downloadExcel() {
    if (!selectedStores.length || !rows.length) return;
    setExporting(true);
    setError("");
    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Stockwell Inventory";
      workbook.title = "Store Transactions";
      const sheet = workbook.addWorksheet("Store Transactions");
      const productStart = 6;
      const columnLetter = (column: number) => sheet.getColumn(column).letter;
      const productCell = (index: number, rowNumber: number) => `${columnLetter(productStart + index)}${rowNumber}`;

      const productColumns = [...new Map(rows.map((row) => [columnKeyOf(row), { key: columnKeyOf(row), label: columnLabelOf(row), productId: row.productId }])).values()];
      const challans = [...rows.reduce((map, row) => {
        const challan = map.get(row.transferId) ?? { transferDate: row.transferDate, challanNumber: row.challanNumber, fromStoreName: row.fromStoreName, toStoreName: row.toStoreName, quantities: new Map<string, number>() };
        challan.quantities.set(columnKeyOf(row), (challan.quantities.get(columnKeyOf(row)) ?? 0) + row.quantity);
        return map.set(row.transferId, challan);
      }, new Map<string, { transferDate: string; challanNumber: string; fromStoreName: string; toStoreName: string; quantities: Map<string, number> }>()).values()];

      const lastColumn = productStart + productColumns.length - 1;
      const prices = productColumns.map((column) => priceByProduct[column.productId] ?? 0);

      const [startYear, startMonth, startDay] = dateStart.split("-").map(Number);
      const [endYear, endMonth, endDay] = dateEnd.split("-").map(Number);
      const salesParams = new URLSearchParams();
      salesParams.append("dateStart", new Date(startYear, startMonth - 1, startDay).toISOString());
      salesParams.append("dateEnd", new Date(endYear, endMonth - 1, endDay + 1).toISOString());
      selectedStores.forEach((store) => salesParams.append("storeId", store.storeId));
      const salesResponse = await fetch(`/api/inventory/sales/report?${salesParams}`, { credentials: "same-origin" });
      const salesResult = await salesResponse.json() as { rows?: { productId: string; netQuantity: number }[]; message?: string };
      if (!salesResponse.ok) throw new Error(salesResult.message ?? "Couldn't load sale quantities.");
      const saleQtyByProduct = new Map<string, number>();
      (salesResult.rows ?? []).forEach((row) => saleQtyByProduct.set(row.productId, (saleQtyByProduct.get(row.productId) ?? 0) + row.netQuantity));
      const saleQtys = productColumns.map((column) => saleQtyByProduct.get(column.productId) ?? 0);
      const saleQtyValues = saleQtys.map((qty, index) => qty * prices[index]);

      const headerRow = sheet.addRow(["NO", "Challan Location", "", "Challan NO", "DATE", ...productColumns.map((column) => column.label)]);
      const subHeaderRow = sheet.addRow(["", "From", "To", "", "", ...productColumns.map(() => "")]);
      sheet.mergeCells(headerRow.number, 2, headerRow.number, 3);
      [1, 4, 5, ...productColumns.map((_, index) => productStart + index)].forEach((column) => sheet.mergeCells(headerRow.number, column, subHeaderRow.number, column));
      [headerRow, subHeaderRow].forEach((row) => styleExcelHeader(row, lastColumn));

      const priceRow = sheet.addRow(["Price", "", "", "", "", ...prices]);
      sheet.mergeCells(priceRow.number, 1, priceRow.number, 5);
      priceRow.font = { bold: true, color: { argb: "FF1E3A8A" } };
      priceRow.height = 22;

      const storeRow = sheet.addRow([selectedStores.map((store) => store.name).join(", ")]);
      sheet.mergeCells(storeRow.number, 1, storeRow.number, lastColumn);
      styleExcelTitle(storeRow, lastColumn);
      storeRow.alignment = { horizontal: "center", vertical: "middle" };

      const challanRows = challans.map((challan, index) => sheet.addRow([
        index + 1,
        challan.fromStoreName,
        challan.toStoreName,
        challan.challanNumber,
        new Date(challan.transferDate),
        ...productColumns.map((column) => challan.quantities.get(column.key) ?? 0),
      ]));
      challanRows.forEach((challanRow) => { challanRow.getCell(5).numFmt = "dd/mm/yyyy"; });
      const firstChallanRow = challanRows[0].number;
      const lastChallanRow = challanRows[challanRows.length - 1].number;

      const totalQuantities = productColumns.map((column) => challans.reduce((total, challan) => total + (challan.quantities.get(column.key) ?? 0), 0));
      const totalQtyRow = sheet.addRow(["Total QTY (As per Challans)", "", "", "", "", ...productColumns.map((_, index) => ({
        formula: `SUM(${columnLetter(productStart + index)}${firstChallanRow}:${columnLetter(productStart + index)}${lastChallanRow})`,
        result: totalQuantities[index],
      }))]);
      const saleValues = productColumns.map((_, index) => totalQuantities[index] * prices[index]);
      const saleValueRow = sheet.addRow(["Sale Value Item Wise (As per CHALLAN QTY VALUE)", "", "", "", "", ...productColumns.map((_, index) => ({
        formula: `${productCell(index, totalQtyRow.number)}*${productCell(index, priceRow.number)}`,
        result: saleValues[index],
      }))]);
      const totalSaleRow = sheet.addRow(["TOTAL SALE VALUE (As per CHALLAN QTY)", "", "", "", "", {
        formula: `SUM(${productCell(0, saleValueRow.number)}:${productCell(productColumns.length - 1, saleValueRow.number)})`,
        result: saleValues.reduce((total, value) => total + value, 0),
      }]);
      const collectionRow = sheet.addRow(["COLLECTION (On Actuals)", "", "", "", "", ""]);
      const differenceRow = sheet.addRow(["DIFFERENCE", "", "", "", "", {
        formula: `IF(${productCell(0, collectionRow.number)}="","",${productCell(0, collectionRow.number)}-${productCell(0, totalSaleRow.number)})`,
      }]);
      const saleQtyRow = sheet.addRow(["Sale QTY (As per Sale Data Import)", "", "", "", "", ...saleQtys]);
      const saleQtyValueRow = sheet.addRow(["Sale Value (As per Sale QTY)", "", "", "", "", ...productColumns.map((_, index) => ({
        formula: `${productCell(index, saleQtyRow.number)}*${productCell(index, priceRow.number)}`,
        result: saleQtyValues[index],
      }))]);
      const totalSaleQtyValueRow = sheet.addRow(["TOTAL SALE VALUE (As per Sale QTY)", "", "", "", "", {
        formula: `SUM(${productCell(0, saleQtyValueRow.number)}:${productCell(productColumns.length - 1, saleQtyValueRow.number)})`,
        result: saleQtyValues.reduce((total, value) => total + value, 0),
      }]);
      const valueDifferenceRow = sheet.addRow(["DIFFERENCE (CHALLAN VALUE - SALE QTY VALUE)", "", "", "", "", {
        formula: `${productCell(0, totalSaleRow.number)}-${productCell(0, totalSaleQtyValueRow.number)}`,
        result: saleValues.reduce((total, value) => total + value, 0) - saleQtyValues.reduce((total, value) => total + value, 0),
      }]);
      [totalQtyRow, saleValueRow, totalSaleRow, collectionRow, differenceRow, saleQtyRow, saleQtyValueRow, totalSaleQtyValueRow, valueDifferenceRow].forEach((row) => { row.font = { bold: true, color: { argb: "FF0F172A" } }; });
      styleExcelBody(sheet, firstChallanRow, valueDifferenceRow.number, (column) => (column === 5 ? "dd/mm/yyyy" : column >= productStart ? "#,##0" : undefined), lastColumn);
      [saleValueRow, totalSaleRow, differenceRow, saleQtyValueRow, totalSaleQtyValueRow, valueDifferenceRow].forEach((row) => {
        row.eachCell((cell, column) => { if (column >= productStart) cell.numFmt = "#,##0.00"; });
      });
      [totalQtyRow, saleValueRow, totalSaleRow, collectionRow, differenceRow, saleQtyRow, saleQtyValueRow, totalSaleQtyValueRow, valueDifferenceRow].forEach((row) => {
        sheet.mergeCells(row.number, 1, row.number, 4);
        row.getCell(1).alignment = { horizontal: "left", vertical: "middle" };
      });

      [6, 14, 14, 14, 12, ...productColumns.map(() => 18)].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
      sheet.views = [{ state: "frozen", xSplit: 5, ySplit: subHeaderRow.number, showGridLines: false }];
      const workbookBytes = await workbook.xlsx.writeBuffer();
      const downloadUrl = URL.createObjectURL(new Blob([workbookBytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const anchor = document.createElement("a");
      const storeFilePart = (selectedStores.length === 1 ? selectedStores[0].name : `${selectedStores.length}-stores`).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "store";
      anchor.href = downloadUrl;
      anchor.download = `store-transactions-${storeFilePart}-${dateStart}-to-${dateEnd}.xlsx`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Couldn't create the Excel file.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="mb-6">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Reports</p>
          <h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Store Transactions</h1>
          <p className="mt-2 max-w-2xl text-[12px] leading-5 text-white/40">Stock received (in) and stock sent (out) for one or more stores. Transfers between selected stores are not counted. Out quantities are shown as negative values.</p>
        </div>

        <div className="mb-5 grid gap-3 rounded-[16px] border border-white/[0.07] bg-[#020B1F] p-4 sm:grid-cols-3 sm:p-5">
          <div>
            <label htmlFor="transactionStores" className="mb-2 block text-[10px] font-semibold text-white/55">Store / Warehouse</label>
            <details className="group relative">
              <summary id="transactionStores" className={`${reportInputClass} flex cursor-pointer list-none items-center justify-between gap-2`}><span className="truncate">{selectedStoreLabel}</span><ChevronDown size={14} className="shrink-0 text-white/40 transition group-open:rotate-180" /></summary>
              <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-72 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#020B1F] p-2 shadow-2xl">
                <div className="mb-1 flex gap-1">
                  <button type="button" onClick={() => setStoreIds(stores.map((store) => store.storeId))} className="flex flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left text-[10px] text-[#2563EB] hover:bg-white/[0.05]"><Check size={13} />Select all</button>
                  <button type="button" onClick={() => setStoreIds([])} className="flex-1 rounded-lg px-2 py-2 text-left text-[10px] text-white/50 hover:bg-white/[0.05]">Clear</button>
                </div>
                {stores.map((store) => <label key={store.storeId} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-[10px] text-white/75 hover:bg-white/[0.04]"><input type="checkbox" checked={storeIds.includes(store.storeId)} onChange={() => toggleStore(store.storeId)} className="accent-[#2563EB]" />{store.name}</label>)}
              </div>
            </details>
          </div>
          <DateField id="transactionDateStart" label="From date" value={dateStart} onChange={setDateStart} />
          <DateField id="transactionDateEnd" label="To date" value={dateEnd} onChange={setDateEnd} />
        </div>

        {!rangeIsValid && <p className="mb-4 rounded-lg border border-[#f0a297]/25 bg-[#f0a297]/[0.06] px-3 py-2 text-[11px] text-[#f0a297]">From date must be on or before To date.</p>}
        {error && <p className="mb-4 rounded-lg border border-[#f0a297]/25 bg-[#f0a297]/[0.06] px-3 py-2 text-[11px] text-[#f0a297]">{error}</p>}

        {!storeIds.length && !loading && <div className="flex min-h-[220px] flex-col items-center justify-center rounded-[18px] border border-dashed border-white/[0.1] bg-[#020B1F]/60 px-5 text-center">
          <h2 className="text-[13px] font-semibold">Select a store to view transactions</h2>
          <p className="mt-1 text-[11px] text-white/40">Choose one or more warehouses and a date range to see their in and out entries.</p>
        </div>}

        {storeIds.length > 0 && loading && <div className="flex min-h-[260px] items-center justify-center rounded-[16px] border border-white/[0.07] bg-[#020B1F]"><LoaderCircle size={19} className="animate-spin text-[#2563EB]" /></div>}

        {storeIds.length > 0 && !loading && rangeIsValid && <>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-[14px] border border-white/[0.07] bg-[#020B1F] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-white/40">Total in</p>
              <p className={`mt-2 font-mono text-[16px] ${quantityColor(totals.inQuantity)}`}>{signedNumber(totals.inQuantity)}</p>
              <p className="mt-1 font-mono text-[10px] text-white/40">{formatNumber(totals.inWeightKg)} kg</p>
            </div>
            <div className="rounded-[14px] border border-white/[0.07] bg-[#020B1F] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-white/40">Total out</p>
              <p className={`mt-2 font-mono text-[16px] ${quantityColor(totals.outQuantity)}`}>{signedNumber(totals.outQuantity)}</p>
              <p className="mt-1 font-mono text-[10px] text-white/40">{signedNumber(totals.outWeightKg)} kg</p>
            </div>
            <div className="rounded-[14px] border border-white/[0.07] bg-[#020B1F] p-4">
              <p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-white/40">Net</p>
              <p className={`mt-2 font-mono text-[16px] ${quantityColor(totals.netQuantity)}`}>{signedNumber(totals.netQuantity)}</p>
              <p className="mt-1 font-mono text-[10px] text-white/40">{signedNumber(totals.netWeightKg)} kg</p>
            </div>
          </div>

          <div className="mb-3 flex justify-end">
            <button type="button" onClick={downloadExcel} disabled={!rows.length || exporting} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] sm:h-9 px-4 text-[11px] font-semibold text-white transition hover:bg-[#1d4fd6] disabled:cursor-not-allowed disabled:opacity-40">
              {exporting ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />} Download Excel
            </button>
          </div>

          <section className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]">
            {rows.length === 0 ? (
              <p className="px-4 py-10 text-center text-[12px] text-white/40">No in or out entries for the selected warehouses in these dates.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1100px] text-left">
                  <thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-3 py-3">Date / time</th><th className="px-3 py-3">Challan</th><th className="px-3 py-3">Direction</th><th className="px-3 py-3">From → To</th><th className="px-3 py-3">Product</th><th className="px-3 py-3">Variation</th><th className="px-3 py-3">Quantity</th><th className="px-3 py-3">Weight (kg)</th></tr></thead>
                  <tbody>{pagination.pagedItems.map((row) => <tr key={row.key} className="border-b border-white/[0.045] last:border-0 hover:bg-white/[0.02]">
                    <td className="px-3 py-3 font-mono text-[10px] text-white/65">{formatDateTime(row.transferDate)}</td>
                    <td className="px-3 py-3 font-mono text-[10px] text-white/65">{row.challanNumber}</td>
                    <td className={`px-3 py-3 text-[11px] font-medium ${row.direction === "In" ? "text-[#2563EB]" : "text-[#f0a297]"}`}>{row.direction === "In" ? "In (received)" : "Out (sent)"}</td>
                    <td className="px-3 py-3 text-[11px] text-white/65">{row.fromStoreName} → {row.toStoreName}</td>
                    <td className="px-3 py-3 text-[11px] font-medium text-white/85">{row.productName}</td>
                    <td className="px-3 py-3 text-[10px] text-white/45">{row.variation}</td>
                    <td className={`px-3 py-3 font-mono text-[11px] font-semibold ${quantityColor(row.quantity)}`}>{signedNumber(row.quantity)}</td>
                    <td className={`px-3 py-3 font-mono text-[10px] ${quantityColor(row.weightKg)}`}>{signedNumber(row.weightKg)}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            )}
            <TablePagination page={pagination.page} pageCount={pagination.pageCount} pageSize={pagination.pageSize} totalItems={pagination.totalItems} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
          </section>
        </>}
      </section>
    </InventoryLayout>
  );
}
