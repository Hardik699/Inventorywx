import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, BarChart3, Check, ChevronDown, ChevronLeft, ChevronRight, Download, LoaderCircle, MapPin, Table2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import InventoryLayout from "@/components/InventoryLayout";
import { TablePagination, usePagination } from "@/components/TablePagination";
import { styleExcelBody, styleExcelHeader, styleExcelMeta } from "@shared/excelStyle";

type Store = { storeId: string; name: string };
type LiveStockProduct = { productId: string; name: string; variation: string; unit: string; quantity: number; weightKg: number };
type StoreStock = { storeId: string; storeName: string; products: LiveStockProduct[] };
type WarehouseStock = { storeId: string; storeName: string; quantity: number; weightKg: number; unit: string };
type ProductMatrixRow = { productId: string; name: string; variation: string; unit: string; stocks: WarehouseStock[] };

function StoreNameTick({ x, y, payload }: { x?: number; y?: number; payload?: { value: string } }) {
  const words = (payload?.value ?? "").split(" ");
  return (
    <text x={x} y={y} textAnchor="middle" className="fill-black dark:fill-white" fontSize={11} fontWeight={500}>
      {words.map((word, index) => <tspan key={`${word}-${index}`} x={x} dy={index === 0 ? 12 : 11}>{word}</tspan>)}
    </text>
  );
}
type ViewMode = "chart" | "table";
type DisplayUnit = "quantity" | "weightKg";

const todayKey = () => {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
};
const formatNumber = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value);
const formatDecimal = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(value);
const formatCompact = (value: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(value);
const tooltipStyle = { backgroundColor: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: 12, color: "#0F172A", fontSize: 13, padding: "10px 14px", boxShadow: "0 8px 24px rgba(15,23,42,0.18)" };
const tooltipLabelStyle = { color: "#0F172A", fontSize: 13, fontWeight: 600, marginBottom: 4 };
const tooltipItemStyle = { color: "#0F172A", fontSize: 13, fontWeight: 500, padding: 0 };
const chartPalette = ["#2563EB", "#10B981", "#F59E0B", "#EC4899", "#8B5CF6", "#14B8A6", "#EF4444", "#84CC16"];
const inputClass = "h-11 w-full rounded-xl border border-white/[0.09] bg-[#020B1F] px-3 text-[12px] text-[#F1F5F9] outline-none transition placeholder:text-white/25 focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/[0.08]";
const labelClass = "mb-2 block text-[11px] font-semibold text-white/65";

export default function LiveStock() {
  const navigate = useNavigate();
  const [stores, setStores] = useState<Store[]>([]);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([]);
  const [stockDate, setStockDate] = useState(todayKey);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [displayUnit, setDisplayUnit] = useState<DisplayUnit>("quantity");
  const [viewMode, setViewMode] = useState<ViewMode>("chart");
  const [stockByStore, setStockByStore] = useState<StoreStock[]>([]);
  const [loadingStores, setLoadingStores] = useState(true);
  const [loadingStock, setLoadingStock] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [error, setError] = useState("");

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
        if (!response.ok) throw new Error("message" in result ? result.message ?? "Couldn't load store locations." : "Couldn't load store locations.");
        if (active) {
          setStores(result as Store[]);
          setSelectedStoreIds((result as Store[]).map((store) => store.storeId));
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load store locations.");
      } finally {
        if (active) setLoadingStores(false);
      }
    }
    void loadStores();
    return () => { active = false; };
  }, [navigate]);

  useEffect(() => {
    if (loadingStores) return;
    if (!stockDate) {
      setStockByStore([]);
      setLoadingStock(false);
      return;
    }
    let active = true;
    async function loadStock() {
      setLoadingStock(true);
      setStockByStore([]);
      setError("");
      try {
        const [year, month, day] = stockDate.split("-").map(Number);
        const asOfDate = new Date(year, month - 1, day + 1).toISOString();
        const results = await Promise.all(stores.map(async (store) => {
          const params = new URLSearchParams({ storeId: store.storeId, asOfDate });
          const response = await fetch(`/api/inventory/closing-stocks/live-stock?${params}`, { credentials: "same-origin" });
          if (response.status === 401) {
            navigate("/", { replace: true });
            throw new Error("Your session has expired.");
          }
          const result = await response.json() as LiveStockProduct[] | { message?: string };
          if (!response.ok) throw new Error("message" in result ? result.message ?? `Couldn't load stock for ${store.name}.` : `Couldn't load stock for ${store.name}.`);
          return { storeId: store.storeId, storeName: store.name, products: result as LiveStockProduct[] };
        }));
        if (active) {
          setStockByStore(results);
          setSelectedProductId((currentId) => results[0]?.products.some((product) => product.productId === currentId) ? currentId : results[0]?.products[0]?.productId ?? "");
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load live stock.");
      } finally {
        if (active) setLoadingStock(false);
      }
    }
    void loadStock();
    return () => { active = false; };
  }, [loadingStores, stockDate, stores, navigate]);

  const products = stockByStore[0]?.products ?? [];
  const productIndex = products.findIndex((product) => product.productId === selectedProductId);
  const selectedProduct = productIndex >= 0 ? products[productIndex] : undefined;
  const visibleStores = useMemo(() => stockByStore.filter((store) => selectedStoreIds.includes(store.storeId)), [stockByStore, selectedStoreIds]);
  const warehouseStock = useMemo<WarehouseStock[]>(() => visibleStores.map((store) => {
    const product = store.products.find((item) => item.productId === selectedProductId);
    return {
      storeId: store.storeId,
      storeName: store.storeName,
      quantity: product?.quantity ?? 0,
      weightKg: product?.weightKg ?? 0,
      unit: product?.unit ?? selectedProduct?.unit ?? "units",
    };
  }), [visibleStores, selectedProductId, selectedProduct?.unit]);
  const productRows = useMemo<ProductMatrixRow[]>(() => products.map((product) => ({
    productId: product.productId,
    name: product.name,
    variation: product.variation,
    unit: product.unit,
    stocks: visibleStores.map((store) => {
      const stock = store.products.find((item) => item.productId === product.productId);
      return {
        storeId: store.storeId,
        storeName: store.storeName,
        quantity: stock?.quantity ?? 0,
        weightKg: stock?.weightKg ?? 0,
        unit: stock?.unit ?? product.unit,
      };
    }),
  })), [products, visibleStores]);
  const chartStock = useMemo(() => warehouseStock.map((store) => ({
    ...store,
    value: displayUnit === "quantity" ? store.quantity : store.weightKg,
  })).sort((a, b) => b.value - a.value), [warehouseStock, displayUnit]);
  const totalQuantity = warehouseStock.reduce((total, store) => total + store.quantity, 0);
  const totalWeightKg = warehouseStock.reduce((total, store) => total + store.weightKg, 0);
  const loading = loadingStores || loadingStock;
  const warehousePagination = usePagination(warehouseStock);
  const productPagination = usePagination(productRows);

  function moveProduct(direction: -1 | 1) {
    const nextProduct = products[productIndex + direction];
    if (nextProduct) setSelectedProductId(nextProduct.productId);
  }

  function toggleStore(storeId: string) {
    setSelectedStoreIds((current) => current.includes(storeId) ? current.filter((id) => id !== storeId) : [...current, storeId]);
  }

  const selectedStoreLabel = selectedStoreIds.length === stores.length ? "All warehouses" : selectedStoreIds.length ? `${selectedStoreIds.length} warehouses selected` : "Select warehouses";
  const unitLabel = displayUnit === "quantity" ? "Qty" : "Kg";
  const formatStock = (stock: Pick<WarehouseStock, "quantity" | "weightKg" | "unit">) => displayUnit === "quantity" ? `${formatNumber(stock.quantity)} ${stock.unit}` : `${formatDecimal(stock.weightKg)} kg`;
  const allProducts = useMemo(() => {
    const productsById = new Map<string, LiveStockProduct>();
    stockByStore.forEach((store) => store.products.forEach((product) => {
      if (!productsById.has(product.productId)) productsById.set(product.productId, product);
    }));
    return [...productsById.values()];
  }, [stockByStore]);
  const canExport = !loading && stockByStore.length > 0 && allProducts.length > 0;

  async function exportLiveStock() {
    if (!canExport) return;
    setExporting(true);
    setExportError("");
    try {
      const { default: ExcelJS } = await import("exceljs");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Stockwell Inventory";
      workbook.title = "Live Stock";
      const sheet = workbook.addWorksheet("Live Stock");
      styleExcelMeta(sheet.addRow(["Date and time", stockDate]));
      const columnCount = stockByStore.length + 2;
      const headerRow = sheet.addRow(["Item name", ...stockByStore.map((store) => store.storeName), "Unit"]);
      styleExcelHeader(headerRow, columnCount);
      sheet.addRows(allProducts.map((product) => [
        product.variation ? `${product.name} · ${product.variation}` : product.name,
        ...stockByStore.map((store) => {
          const stock = store.products.find((item) => item.productId === product.productId);
          return displayUnit === "quantity" ? stock?.quantity ?? 0 : stock?.weightKg ?? 0;
        }),
        product.unit,
      ]));
      styleExcelBody(sheet, headerRow.number + 1, sheet.rowCount, (column) => (column > 1 && column < columnCount ? (displayUnit === "quantity" ? "#,##0" : "#,##0.000") : undefined), columnCount);
      sheet.getColumn(1).width = 36;
      stockByStore.forEach((_, index) => { sheet.getColumn(index + 2).width = 16; });
      sheet.getColumn(stockByStore.length + 2).width = 10;
      sheet.views = [{ state: "frozen", xSplit: 1, ySplit: headerRow.number, showGridLines: false }];
      const workbookBytes = await workbook.xlsx.writeBuffer();
      const downloadUrl = URL.createObjectURL(new Blob([workbookBytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = `live-stock-all-${stockDate}-${displayUnit === "quantity" ? "qty" : "kg"}.xlsx`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (downloadError) {
      setExportError(downloadError instanceof Error ? downloadError.message : "Couldn't create the Live Stock Excel file.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="mb-7"><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory overview</p><h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Live Stock</h1><p className="mt-2 text-[12px] text-white/40">Compare product stock across stores and warehouses.</p></div>

        <div className="mb-6 grid gap-4 rounded-[16px] border border-white/[0.07] bg-[#020B1F] p-4 sm:grid-cols-2 xl:grid-cols-4 sm:p-5">
          {viewMode === "chart" && <div>
            <label htmlFor="liveStockProduct" className={labelClass}>Product</label>
            <div className="flex gap-2">
              <select id="liveStockProduct" value={selectedProductId} onChange={(event) => setSelectedProductId(event.target.value)} disabled={loading || !products.length} className={`${inputClass} min-w-0 appearance-none disabled:opacity-60`}>
                {products.length ? products.map((product) => <option key={product.productId} value={product.productId}>{product.name}{product.variation ? ` · ${product.variation}` : ""}</option>) : <option value="">{loading ? "Loading products…" : "No products available"}</option>}
              </select>
              <button type="button" aria-label="Previous product" title="Previous product" onClick={() => moveProduct(-1)} disabled={loading || productIndex <= 0} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/[0.09] text-white/60 transition hover:border-[#2563EB]/35 hover:text-[#2563EB] disabled:cursor-not-allowed disabled:opacity-30"><ChevronLeft size={17} /></button>
              <button type="button" aria-label="Next product" title="Next product" onClick={() => moveProduct(1)} disabled={loading || productIndex < 0 || productIndex >= products.length - 1} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/[0.09] text-white/60 transition hover:border-[#2563EB]/35 hover:text-[#2563EB] disabled:cursor-not-allowed disabled:opacity-30"><ChevronRight size={17} /></button>
            </div>
          </div>}
          <div>
            <label htmlFor="liveStockWarehouses" className={labelClass}>Warehouses</label>
            <details className="group relative">
              <summary id="liveStockWarehouses" className={`${inputClass} flex cursor-pointer list-none items-center justify-between gap-2`}><span className="truncate">{selectedStoreLabel}</span><ChevronDown size={14} className="shrink-0 text-white/40 transition group-open:rotate-180" /></summary>
              <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-72 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#020B1F] p-2 shadow-2xl">
                <button type="button" onClick={() => setSelectedStoreIds(stores.map((store) => store.storeId))} className="mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[10px] text-[#2563EB] hover:bg-white/[0.05]"><Check size={13} />Select all warehouses</button>
                {stores.map((store) => <label key={store.storeId} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-[10px] text-white/75 hover:bg-white/[0.04]"><input type="checkbox" checked={selectedStoreIds.includes(store.storeId)} onChange={() => toggleStore(store.storeId)} className="accent-[#2563EB]" />{store.name}</label>)}
              </div>
            </details>
          </div>
          <div>
            <span className={labelClass}>Display</span>
            <div role="group" aria-label="Stock display unit" className="flex h-11 rounded-xl border border-white/[0.09] bg-[#020B1F] p-1">
              <button type="button" aria-pressed={displayUnit === "quantity"} onClick={() => setDisplayUnit("quantity")} className={`flex-1 rounded-lg text-[11px] font-medium transition ${displayUnit === "quantity" ? "bg-[#2563EB] text-white" : "text-white/50 hover:text-white/80"}`}>Qty</button>
              <button type="button" aria-pressed={displayUnit === "weightKg"} onClick={() => setDisplayUnit("weightKg")} className={`flex-1 rounded-lg text-[11px] font-medium transition ${displayUnit === "weightKg" ? "bg-[#2563EB] text-white" : "text-white/50 hover:text-white/80"}`}>Kg</button>
            </div>
          </div>
          <div>
            <label htmlFor="liveStockDate" className={labelClass}>Stock date</label>
            <input id="liveStockDate" required type="date" max={todayKey()} value={stockDate} onChange={(event) => setStockDate(event.target.value)} className={inputClass} />
          </div>
        </div>

        {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
        {exportError && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{exportError}</p>}
        <section className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3.5 sm:px-5">
            <div className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#2563EB]/[0.08] text-[#2563EB]">{viewMode === "chart" ? <Activity size={15} /> : <Table2 size={15} />}</span><div><h2 className="text-[12px] font-semibold">{viewMode === "chart" ? selectedProduct ? `${selectedProduct.name} · ${selectedProduct.variation}` : "Warehouse stock comparison" : `Live stock by product · ${unitLabel}`}</h2><p className="mt-1 text-[9px] text-white/35">{viewMode === "chart" ? "Each bar shows one warehouse; hover to see quantity and weight in kg." : "Each row is a product; each warehouse column shows its live stock."}</p></div></div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.07] px-2.5 py-1 text-[9px] text-white/45"><MapPin size={11} />{selectedStoreIds.length} locations</span>
              <button type="button" aria-label="Export Live Stock to Excel" onClick={() => void exportLiveStock()} disabled={!canExport || exporting} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#2563EB]/25 px-2.5 text-[9px] font-medium text-[#2563EB] transition hover:bg-[#2563EB]/[0.08] disabled:cursor-not-allowed disabled:opacity-40"><Download size={12} />{exporting ? "Preparing…" : "Export Excel"}</button>
              <div role="group" aria-label="Live stock view" className="flex rounded-lg border border-white/[0.08] bg-[#020B1F] p-0.5">
                <button type="button" aria-pressed={viewMode === "chart"} onClick={() => setViewMode("chart")} className={`inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[9px] font-medium transition ${viewMode === "chart" ? "bg-[#2563EB] text-white" : "text-white/50 hover:text-white/80"}`}><BarChart3 size={12} />Chart</button>
                <button type="button" aria-pressed={viewMode === "table"} onClick={() => setViewMode("table")} className={`inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-[9px] font-medium transition ${viewMode === "table" ? "bg-[#2563EB] text-white" : "text-white/50 hover:text-white/80"}`}><Table2 size={12} />View in table</button>
              </div>
            </div>
          </div>
          {loading ? <div className="flex min-h-[300px] items-center justify-center"><LoaderCircle size={19} className="animate-spin text-[#2563EB]" /></div> : viewMode === "chart" ? (selectedProduct && warehouseStock.length ? (
            <>
              <div className="grid gap-3 border-b border-white/[0.07] p-4 sm:grid-cols-2 sm:p-5">
                <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Total quantity · {selectedProduct.unit}</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-white/85">{formatNumber(totalQuantity)}</p></div>
                <div className="rounded-xl border border-[#2563EB]/20 bg-[#2563EB]/[0.05] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Total weight</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-[#2563EB]">{formatDecimal(totalWeightKg)} kg</p></div>
              </div>
              <div className="overflow-x-auto px-3 py-4">
                <div className="h-[360px]" style={{ minWidth: "100%", width: `${Math.max(560, chartStock.length * 88)}px` }}>
                  <ResponsiveContainer width="100%" height="100%"><BarChart data={chartStock} margin={{ top: 12, right: 16, bottom: 42, left: 4 }}><CartesianGrid stroke="rgba(255,255,255,0.07)" vertical={false} /><XAxis dataKey="storeName" interval={0} height={40} tick={<StoreNameTick />} axisLine={false} tickLine={false} /><YAxis tickFormatter={(value) => displayUnit === "quantity" ? formatCompact(Number(value)) : `${formatCompact(Number(value))} kg`} tick={{ fill: "rgba(255,255,255,0.38)", fontSize: 9 }} axisLine={false} tickLine={false} /><Tooltip cursor={false} contentStyle={tooltipStyle} labelStyle={tooltipLabelStyle} itemStyle={tooltipItemStyle} formatter={(_value, _name, item) => [`${formatNumber(item.payload.quantity)} ${item.payload.unit} · ${formatDecimal(item.payload.weightKg)} kg`, "Live stock"]} /><Bar dataKey="value" name="Live stock" fill="#2563EB" radius={[5, 5, 0, 0]} maxBarSize={44}><LabelList dataKey="value" position="top" formatter={(value: unknown) => Number(value) > 0 ? formatCompact(Number(value)) : ""} className="fill-black dark:fill-white" fontSize={10} fontWeight={600} /></Bar></BarChart></ResponsiveContainer>
                </div>
              </div>
              <div className="overflow-x-auto border-t border-white/[0.07]"><table className="w-full min-w-[540px] text-left"><thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-4 py-3">Store / Warehouse</th><th className="px-4 py-3">Quantity</th><th className="px-4 py-3">Weight</th></tr></thead><tbody>{warehousePagination.pagedItems.map((store) => <tr key={store.storeId} className="border-b border-white/[0.045] last:border-0"><td className="px-4 py-3 text-[11px] font-medium text-white/80">{store.storeName}</td><td className="px-4 py-3 font-mono text-[11px] text-white/70">{formatNumber(store.quantity)} {store.unit}</td><td className="px-4 py-3 font-mono text-[11px] text-[#2563EB]">{formatDecimal(store.weightKg)} kg</td></tr>)}</tbody></table></div><TablePagination page={warehousePagination.page} pageCount={warehousePagination.pageCount} pageSize={warehousePagination.pageSize} totalItems={warehousePagination.totalItems} onPageChange={warehousePagination.setPage} onPageSizeChange={warehousePagination.setPageSize} />
            </>
          ) : <div className="flex min-h-[280px] flex-col items-center justify-center px-5 text-center"><Activity size={20} className="mb-3 text-[#2563EB]" /><h2 className="text-[13px] font-semibold">{selectedStoreIds.length ? "No stock data available" : "Select at least one warehouse"}</h2><p className="mt-2 text-[10px] text-white/40">{selectedStoreIds.length ? "No template-enabled products were found." : "Choose warehouses from the filter above to compare their stock."}</p></div>)
          : productRows.length && visibleStores.length ? (
            <><div className="overflow-x-auto"><table className="w-full min-w-max text-left"><thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="sticky left-0 z-10 min-w-[54px] bg-[#020B1F] px-4 py-3">No.</th><th className="sticky left-[54px] z-10 min-w-[190px] bg-[#020B1F] px-4 py-3">Product name</th>{visibleStores.map((store) => <th key={store.storeId} className="min-w-[150px] px-4 py-3">{store.storeName}</th>)}</tr></thead><tbody>{productPagination.pagedItems.map((product, index) => <tr key={product.productId} className="border-b border-white/[0.045] last:border-0 hover:bg-white/[0.02]"><td className="sticky left-0 bg-[#020B1F] px-4 py-3 text-[10px] text-white/35">{(productPagination.page - 1) * productPagination.pageSize + index + 1}</td><td className="sticky left-[54px] bg-[#020B1F] px-4 py-3"><p className="text-[11px] font-medium text-white/85">{product.name}</p><p className="mt-1 text-[9px] text-white/40">{product.variation}</p></td>{product.stocks.map((stock) => <td key={stock.storeId} title={`${formatNumber(stock.quantity)} ${stock.unit} · ${formatDecimal(stock.weightKg)} kg`} className="px-4 py-3 font-mono text-[11px] text-white/70">{formatStock(stock)}</td>)}</tr>)}</tbody></table></div><TablePagination page={productPagination.page} pageCount={productPagination.pageCount} pageSize={productPagination.pageSize} totalItems={productPagination.totalItems} onPageChange={productPagination.setPage} onPageSizeChange={productPagination.setPageSize} />
            </>
          ) : <div className="flex min-h-[280px] flex-col items-center justify-center px-5 text-center"><Table2 size={20} className="mb-3 text-[#2563EB]" /><h2 className="text-[13px] font-semibold">{visibleStores.length ? "No products available" : "Select at least one warehouse"}</h2><p className="mt-2 text-[10px] text-white/40">Choose warehouses from the filter above to show their stock by product.</p></div>}
        </section>
      </section>
    </InventoryLayout>
  );
}
