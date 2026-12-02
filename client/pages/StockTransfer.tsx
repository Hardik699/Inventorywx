import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowLeftRight, CalendarClock, CirclePlus, ImagePlus, LoaderCircle, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import DashboardLoader from "@/components/DashboardLoader";
import ImageAttachmentPicker from "@/components/ImageAttachmentPicker";
import { uploadImageFiles } from "@/lib/imageUpload";
import InventoryLayout from "@/components/InventoryLayout";
import { confirmWithPassword } from "@/components/DeletePasswordGate";
import { TablePagination, usePagination } from "@/components/TablePagination";

type Store = { storeId: string; name: string; address: string };
type Product = { productId: string; name: string; variation: string; unitsPerCarton: number; unit: string; weightGrams: number; addToTemplate?: boolean };
type SourceStock = { productId: string; quantity: number };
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
type StockTransferRecord = {
  transferId: string;
  fromStoreId: string;
  fromStoreName: string;
  toStoreId: string;
  toStoreName: string;
  transferDate: string;
  challanNumber: string;
  items: TransferLine[];
  totalQuantity: number;
  totalWeightKg: number;
};
type TransferDraftRow = { productId: string; cartons: string; extraQuantity: string };
type TransferImage = { imageId: string; transferId: string; fileName: string; mimeType: string; size: number; createdAt: string };

const PRODUCT_ORDER = [
  "KAJU KATLI-500GM",
  "PURE KESAR KAJU KATLI-500GM",
  "KAJU CASSATA-500GM",
  "KHAJUR DELIGHTS-500 GMS",
  "TURKISH BAKLAVA-350 GMS",
  "MOHANTHAL-500GM",
  "DODHA BARFI-500GM",
  "KOPRA PAK-500GM",
  "MOTICHOOR LADDOO-500GM",
  "BUTTON BHAKARWADI-175 GMS",
  "METHI MASALA PAKODA-200 GMS",
  "FULWADI (200 GMS)",
  "GARLIC MIX-200 GMS",
  "KAJU KATLI-300 GMS",
];

function normalizeProductName(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/S$/, "");
}

function productOrderIndex(product: Product) {
  const names = [product.name, `${product.name} ${product.variation}`, `${product.variation} ${product.name}`].map(normalizeProductName);
  const index = PRODUCT_ORDER.findIndex((item) => names.includes(normalizeProductName(item)));
  return index === -1 ? PRODUCT_ORDER.length : index;
}

const transferImageMaxBytes = 10 * 1024 * 1024;

const inputClass = "h-11 w-full rounded-xl border border-white/[0.09] bg-[#020B1F] px-3 text-[12px] text-[#F1F5F9] outline-none transition placeholder:text-white/25 focus:border-[#2563EB]/60 focus:ring-4 focus:ring-[#2563EB]/[0.08]";
const labelClass = "mb-2 block text-[11px] font-semibold text-white/65";

function currentLocalDateTime() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function quantityValue(value: string) {
  return value === "" ? 0 : Math.max(0, Number(value));
}

function localDateTime(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function localDateKey(value: string) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function StockTransfer() {
  const location = useLocation();
  const navigate = useNavigate();
  const { transferId } = useParams();
  const isAddPage = location.pathname === "/dashboard/transfers/new";
  const isEditPage = Boolean(transferId) && location.pathname.endsWith("/edit");
  const isDetailPage = Boolean(transferId) && !isEditPage && !isAddPage;
  const isFormPage = isAddPage || isEditPage;
  const [stores, setStores] = useState<Store[]>([]);
  const [userRole, setUserRole] = useState("admin");
  const [assignedStoreId, setAssignedStoreId] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [sourceStock, setSourceStock] = useState<Map<string, number>>(new Map());
  const [sourceStockLoading, setSourceStockLoading] = useState(false);
  const [transfers, setTransfers] = useState<StockTransferRecord[]>([]);
  const [filterStoreId, setFilterStoreId] = useState("");
  const [filterDateStart, setFilterDateStart] = useState("");
  const [filterDateEnd, setFilterDateEnd] = useState("");
  const [fromStoreId, setFromStoreId] = useState("");
  const [toStoreId, setToStoreId] = useState("");
  const [transferDate, setTransferDate] = useState(currentLocalDateTime);
  const [challanNumber, setChallanNumber] = useState("");
  const [rows, setRows] = useState<TransferDraftRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingImages, setPendingImages] = useState<File[]>([]);
  const [deletingTransferId, setDeletingTransferId] = useState("");
  const isStoreAdmin = userRole === "store_admin";
  const isStoreViewer = userRole === "store";

  useEffect(() => {
    let active = true;
    async function loadUserScope() {
      try {
        const response = await fetch("/api/auth/me", { credentials: "same-origin" });
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        const user = await response.json() as { role?: string; storeId?: string };
        if (active) {
          setUserRole(user.role ?? "store");
          setAssignedStoreId(user.storeId ?? "");
          if (user.role === "store_admin" && user.storeId) setFromStoreId(user.storeId);
        }
      } catch {
        if (active) setError("Couldn't load your warehouse access.");
      }
    }
    void loadUserScope();
    return () => { active = false; };
  }, [navigate]);

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      try {
        const responses = await Promise.all([
          fetch(`/api/inventory/stores${userRole === "store_admin" ? "?purpose=transfer" : ""}`, { credentials: "same-origin" }),
          fetch(isFormPage ? "/api/inventory/products" : "/api/inventory/transfers", { credentials: "same-origin" }),
          ...(isEditPage ? [fetch("/api/inventory/transfers", { credentials: "same-origin" })] : []),
        ]);
        if (responses.some((response) => response.status === 401)) {
          navigate("/", { replace: true });
          return;
        }
        if (responses.some((response) => !response.ok)) throw new Error("Couldn't load transfer information. Please try again.");
        const loadedStores = await responses[0].json() as Store[];
        const result = await responses[1].json();
        if (!active) return;
        setStores(loadedStores);
        if (isFormPage) {
          const allProducts = result as Product[];
          const loadedProducts = (isEditPage ? allProducts : allProducts.filter((product) => product.addToTemplate === true))
            .sort((a, b) => productOrderIndex(a) - productOrderIndex(b));
          setProducts(loadedProducts);
          if (isEditPage && transferId) {
            const existingTransfer = (await responses[2].json() as StockTransferRecord[]).find((transfer) => transfer.transferId === transferId);
            if (!existingTransfer) throw new Error("Stock transfer not found.");
            setFromStoreId(existingTransfer.fromStoreId);
            setToStoreId(existingTransfer.toStoreId);
            setTransferDate(localDateTime(existingTransfer.transferDate));
            setChallanNumber(existingTransfer.challanNumber);
            const itemsByProduct = new Map(existingTransfer.items.map((item) => [item.productId, item]));
            setRows(loadedProducts.map((product) => {
              const item = itemsByProduct.get(product.productId);
              return { productId: product.productId, cartons: String(item?.cartons ?? 0), extraQuantity: String(item?.extraQuantity ?? 0) };
            }));
          } else {
            setRows(loadedProducts.map((product) => ({ productId: product.productId, cartons: "0", extraQuantity: "0" })));
          }
        } else {
          setTransfers(result as StockTransferRecord[]);
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load transfer information.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadData();
    return () => { active = false; };
  }, [isEditPage, isFormPage, isAddPage, navigate, transferId, userRole]);

  useEffect(() => {
    if (!isFormPage || !fromStoreId) {
      setSourceStock(new Map());
      setSourceStockLoading(false);
      return;
    }
    let active = true;
    async function loadSourceStock() {
      setSourceStockLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ storeId: fromStoreId });
        if (isEditPage && transferId && transferDate) {
          params.set("asOfDate", new Date(transferDate).toISOString());
          params.set("excludeTransferId", transferId);
        }
        const response = await fetch(`/api/inventory/closing-stocks/live-stock?${params}`, { credentials: "same-origin" });
        if (response.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        const result = await response.json() as SourceStock[] | { message?: string };
        if (!response.ok) throw new Error("message" in result ? result.message ?? "Couldn't load source stock." : "Couldn't load source stock.");
        if (active) setSourceStock(new Map((result as SourceStock[]).map((item) => [item.productId, item.quantity])));
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load source stock.");
      } finally {
        if (active) setSourceStockLoading(false);
      }
    }
    void loadSourceStock();
    return () => { active = false; };
  }, [fromStoreId, isEditPage, isFormPage, transferDate, transferId, navigate]);

  const productsById = useMemo(() => new Map(products.map((product) => [product.productId, product])), [products]);
  const calculatedRows = useMemo(() => rows.map((row) => {
    const product = productsById.get(row.productId);
    const cartons = quantityValue(row.cartons);
    const extraQuantity = quantityValue(row.extraQuantity);
    const totalQuantity = product ? cartons * product.unitsPerCarton + extraQuantity : 0;
    return {
      ...row,
      product,
      cartons,
      extraQuantity,
      totalQuantity,
      totalWeightKg: product ? totalQuantity * product.weightGrams / 1000 : 0,
      availableStock: fromStoreId ? sourceStock.get(row.productId) ?? 0 : null,
    };
  }), [rows, productsById, fromStoreId, sourceStock]);
  const totalQuantity = calculatedRows.reduce((total, row) => total + row.totalQuantity, 0);
  const totalWeightKg = calculatedRows.reduce((total, row) => total + row.totalWeightKg, 0);
  const filteredTransfers = useMemo(() => transfers.filter((transfer) => {
    const dateKey = localDateKey(transfer.transferDate);
    const matchesStore = !filterStoreId || transfer.fromStoreId === filterStoreId || transfer.toStoreId === filterStoreId;
    const matchesStart = !filterDateStart || dateKey >= filterDateStart;
    const matchesEnd = !filterDateEnd || dateKey <= filterDateEnd;
    return matchesStore && matchesStart && matchesEnd;
  }), [transfers, filterStoreId, filterDateStart, filterDateEnd]);
  const invalidFilterRange = Boolean(filterDateStart && filterDateEnd && filterDateStart > filterDateEnd);
  const detailRecord = isDetailPage ? transfers.find((transfer) => transfer.transferId === transferId) : undefined;
  const detailPagination = usePagination(detailRecord?.items ?? []);
  const formPagination = usePagination(calculatedRows);
  const listPagination = usePagination(filteredTransfers);
  const [images, setImages] = useState<TransferImage[]>([]);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageError, setImageError] = useState("");
  const imageInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setImageError("");
    if (!isDetailPage || !transferId) {
      setImages([]);
      return;
    }
    let active = true;
    fetch(`/api/inventory/transfers/${encodeURIComponent(transferId)}/images`, { credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Couldn't load transfer images.");
        return await response.json() as TransferImage[];
      })
      .then((loaded) => { if (active) setImages(loaded); })
      .catch((loadError) => { if (active) setImageError(loadError instanceof Error ? loadError.message : "Couldn't load transfer images."); });
    return () => { active = false; };
  }, [isDetailPage, transferId]);

  async function uploadImage(file: File | undefined) {
    if (!file || !transferId) return;
    if (!file.type.startsWith("image/")) {
      setImageError("Choose an image file.");
      return;
    }
    if (file.size > transferImageMaxBytes) {
      setImageError("Image must be 10 MB or smaller.");
      return;
    }
    setImageError("");
    setImageUploading(true);
    try {
      const params = new URLSearchParams({ fileName: file.name });
      const response = await fetch(`/api/inventory/transfers/${encodeURIComponent(transferId)}/images?${params}`, {
        method: "POST",
        headers: { "Content-Type": file.type },
        credentials: "same-origin",
        body: file,
      });
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (response.status === 413) throw new Error("Image must be 10 MB or smaller.");
      const result: TransferImage | { message?: string } = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error("message" in result ? result.message ?? "Couldn't upload this image." : "Couldn't upload this image.");
      setImages((current) => [...current, result as TransferImage]);
    } catch (uploadError) {
      setImageError(uploadError instanceof Error ? uploadError.message : "Couldn't upload this image.");
    } finally {
      setImageUploading(false);
      if (imageInput.current) imageInput.current.value = "";
    }
  }

  async function deleteImage(image: TransferImage) {
    if (!transferId || !(await confirmWithPassword(`Delete image ${image.fileName}?`))) return;
    setImageError("");
    try {
      const response = await fetch(`/api/inventory/transfers/${encodeURIComponent(transferId)}/images/${encodeURIComponent(image.imageId)}`, { method: "DELETE", credentials: "same-origin" });
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      const result: { message?: string } = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete this image.");
      setImages((current) => current.filter((item) => item.imageId !== image.imageId));
    } catch (deleteError) {
      setImageError(deleteError instanceof Error ? deleteError.message : "Couldn't delete this image.");
    }
  }

  function updateRow(productId: string, field: "cartons" | "extraQuantity", value: string) {
    setRows((current) => current.map((row) => row.productId === productId ? { ...row, [field]: value } : row));
  }


  async function deleteTransfer(transfer: StockTransferRecord) {
    if (!(await confirmWithPassword(`Delete transfer ${transfer.challanNumber}? This will reverse its stock movement.`))) return;
    setError("");
    setDeletingTransferId(transfer.transferId);
    try {
      const response = await fetch(`/api/inventory/transfers/${encodeURIComponent(transfer.transferId)}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't delete this stock transfer.");
      setTransfers((current) => current.filter((item) => item.transferId !== transfer.transferId));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Couldn't delete this stock transfer.");
    } finally {
      setDeletingTransferId("");
    }
  }

  async function saveTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const transferDetails = {
        fromStoreId,
        toStoreId,
        transferDate: new Date(transferDate).toISOString(),
        challanNumber,
        items: rows.map((row) => ({ productId: row.productId, cartons: quantityValue(row.cartons), extraQuantity: quantityValue(row.extraQuantity) })),
      };
      const transferEndpoint = isEditPage && transferId ? `/api/inventory/transfers/${encodeURIComponent(transferId)}` : "/api/inventory/transfers";
      const submitTransfer = (confirmLowStock: boolean) => fetch(transferEndpoint, {
        method: isEditPage ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ ...transferDetails, confirmLowStock }),
      });
      let response = await submitTransfer(false);
      let result = await response.json() as { code?: string; message?: string };
      if (response.status === 409 && result.code === "LOW_STOCK_CONFIRMATION_REQUIRED") {
        const warning = `Low stock transfer\n\n${result.message ?? "The requested quantity exceeds the available source stock."}\n\nIf you continue, source stock may become negative. Transfer anyway?`;
        if (!window.confirm(warning)) return;
        response = await submitTransfer(true);
        result = await response.json() as { code?: string; message?: string };
      }
      if (response.status === 401) {
        navigate("/", { replace: true });
        return;
      }
      if (!response.ok) throw new Error(result.message ?? "Couldn't save this stock transfer.");
      const savedTransferId = isEditPage && transferId ? transferId : (result as { transferId: string }).transferId;
      const failedImages = await uploadImageFiles(`/api/inventory/transfers/${encodeURIComponent(savedTransferId)}/images`, pendingImages);
      if (failedImages.length) window.alert(`Transfer saved, but these images could not be uploaded: ${failedImages.join(", ")}`);
      navigate("/dashboard/transfers", { replace: true });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Couldn't save this stock transfer.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        {isDetailPage ? (
          loading ? <DashboardLoader className="min-h-[300px]" /> : error ? <p role="alert" className="mx-auto max-w-[1100px] rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p> : detailRecord ? (
            <div className="mx-auto max-w-[1100px]">
              <Link to="/dashboard/transfers" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to Stock Transfer</Link>
              <div className="mb-7 mt-6 flex flex-wrap items-end justify-between gap-4">
                <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory movement</p><h1 className="mt-2 font-sans text-[27px] font-semibold tracking-[-0.045em] sm:text-[34px]">Challan {detailRecord.challanNumber}</h1><p className="mt-2 text-[12px] text-white/40">Full stock transfer information and product quantities.</p></div>
                {!isStoreViewer && <Link to={`/dashboard/transfers/${encodeURIComponent(detailRecord.transferId)}/edit`} className="flex h-10 items-center gap-2 rounded-xl border border-white/[0.09] px-4 text-[11px] font-medium text-white/70 transition hover:border-[#2563EB]/30 hover:text-[#2563EB]"><Pencil size={14} /> Edit transfer</Link>}
              </div>
              <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-4"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Transfer ID</p><p className="mt-2 break-all font-mono text-[11px] text-[#2563EB]">{detailRecord.transferId}</p></div>
                <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-4"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Date &amp; time</p><p className="mt-2 text-[11px] text-white/80">{new Date(detailRecord.transferDate).toLocaleString()}</p></div>
                <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-4"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">From</p><p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-white/80"><MapPin size={13} className="text-white/35" />{detailRecord.fromStoreName}</p></div>
                <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] p-4"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">To</p><p className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-white/80"><MapPin size={13} className="text-white/35" />{detailRecord.toStoreName}</p></div>
              </section>
              <section className="mt-4 overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-4"><div><h2 className="text-[13px] font-semibold">Transferred products</h2><p className="mt-1 text-[10px] text-white/40">Challan {detailRecord.challanNumber}</p></div><div className="flex gap-5"><div><p className="text-[9px] uppercase tracking-[0.12em] text-white/35">Total qty</p><p className="mt-1 font-mono text-[12px] font-semibold text-[#2563EB]">{detailRecord.totalQuantity}</p></div><div><p className="text-[9px] uppercase tracking-[0.12em] text-white/35">Total weight</p><p className="mt-1 font-mono text-[12px] font-semibold text-white/80">{detailRecord.totalWeightKg.toFixed(3)} kg</p></div></div></div>
                <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left"><thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-4 py-3">Product</th><th className="px-4 py-3">Variation</th><th className="px-4 py-3">Cartons</th><th className="px-4 py-3">Qty / carton</th><th className="px-4 py-3">Extra qty</th><th className="px-4 py-3">Total qty</th><th className="px-4 py-3">Weight</th></tr></thead><tbody>{detailPagination.pagedItems.map((item) => <tr key={item.productId} className="border-b border-white/[0.045] last:border-0"><td className="px-4 py-3.5 text-[10px] font-medium text-white/85">{item.name}</td><td className="px-4 py-3.5 text-[10px] text-white/60">{item.variation || "—"}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{item.cartons}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{item.unitsPerCarton}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{item.extraQuantity}</td><td className="px-4 py-3.5 font-mono text-[10px] font-semibold text-[#2563EB]">{item.totalQuantity}</td><td className="px-4 py-3.5 font-mono text-[10px] text-white/65">{item.totalWeightKg.toFixed(3)} kg</td></tr>)}</tbody></table></div>
                <TablePagination page={detailPagination.page} pageCount={detailPagination.pageCount} pageSize={detailPagination.pageSize} totalItems={detailPagination.totalItems} onPageChange={detailPagination.setPage} onPageSizeChange={detailPagination.setPageSize} />
              </section>
              <section className="mt-4 rounded-[16px] border border-white/[0.07] bg-[#020B1F] p-4 sm:p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="text-[13px] font-semibold">Transfer images</h2><p className="mt-1 text-[10px] text-white/40">Attach challan or delivery photos. Any image up to 10 MB.</p></div>
                  {!isStoreViewer && (
                    <>
                      <input ref={imageInput} type="file" accept="image/*" className="sr-only" onChange={(event) => void uploadImage(event.target.files?.[0])} />
                      <button type="button" disabled={imageUploading} onClick={() => imageInput.current?.click()} className="flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:cursor-not-allowed disabled:opacity-50">{imageUploading ? <LoaderCircle size={14} className="animate-spin" /> : <ImagePlus size={14} />} {imageUploading ? "Uploading…" : "Upload image"}</button>
                    </>
                  )}
                </div>
                {imageError && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{imageError}</p>}
                {images.length ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {images.map((image) => {
                      const imageUrl = `/api/inventory/transfers/${encodeURIComponent(image.transferId)}/images/${encodeURIComponent(image.imageId)}`;
                      return (
                        <figure key={image.imageId} className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#020B1F]">
                          <a href={imageUrl} target="_blank" rel="noreferrer"><img src={imageUrl} alt={image.fileName} loading="lazy" className="h-40 w-full object-cover" /></a>
                          <figcaption className="flex items-center justify-between gap-2 px-3 py-2">
                            <span className="truncate text-[10px] text-white/60" title={image.fileName}>{image.fileName}</span>
                            {!isStoreViewer && <button type="button" aria-label={`Delete ${image.fileName}`} onClick={() => void deleteImage(image)} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white/40 transition hover:bg-white/[0.05] hover:text-[#f0a297]"><Trash2 size={13} /></button>}
                          </figcaption>
                        </figure>
                      );
                    })}
                  </div>
                ) : <p className="text-[11px] text-white/35">No images attached to this transfer yet.</p>}
              </section>
            </div>
          ) : <div className="mx-auto max-w-[1100px]"><Link to="/dashboard/transfers" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to Stock Transfer</Link><p className="mt-6 text-[12px] text-white/45">Stock transfer not found.</p></div>
        ) : isFormPage ? (
          <div className="mx-auto max-w-[1100px]">
            <Link to="/dashboard/transfers" className="inline-flex items-center gap-2 text-[11px] font-medium text-white/45 transition hover:text-white"><ArrowLeft size={14} /> Back to Stock Transfer</Link>
            <div className="mb-7 mt-6">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory movement</p>
              <h1 className="mt-2 font-sans text-[27px] font-semibold tracking-[-0.045em] sm:text-[34px]">{isEditPage ? "Edit Stock Transfer" : "Transfer Stock"}</h1>
              <p className="mt-2 text-[12px] text-white/40">{isEditPage ? "Update the transfer details and product quantities." : "Choose locations and quantities to record a stock transfer."}</p>
            </div>
            {loading ? <DashboardLoader className="min-h-[220px] rounded-[20px] border border-white/[0.08] bg-[#020B1F]" /> : (
              <form onSubmit={saveTransfer} className="rounded-[20px] border border-white/[0.08] bg-[#020B1F] p-4 sm:p-7">
                <div className="mb-6 flex items-center justify-between border-b border-white/[0.07] pb-4"><div><h2 className="text-[13px] font-semibold">Transfer details</h2><p className="mt-1 text-[10px] text-white/35">Select different source and destination locations.</p></div><ArrowLeftRight size={18} className="text-[#2563EB]" /></div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="fromStore" className={labelClass}>From <span className="text-[#F5C15D]">*</span></label>
                    <select id="fromStore" required value={fromStoreId} onChange={(event) => setFromStoreId(event.target.value)} disabled={isStoreAdmin} className={`${inputClass} appearance-none disabled:opacity-60`}>
                      <option value="" disabled>Select source store/warehouse</option>
                      {stores.filter((store) => store.storeId !== toStoreId && (!isStoreAdmin || store.storeId === assignedStoreId)).map((store) => <option key={store.storeId} value={store.storeId}>{store.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="toStore" className={labelClass}>To <span className="text-[#F5C15D]">*</span></label>
                    <select id="toStore" required value={toStoreId} onChange={(event) => setToStoreId(event.target.value)} className={`${inputClass} appearance-none`}>
                      <option value="" disabled>Select destination store/warehouse</option>
                      {stores.filter((store) => store.storeId !== fromStoreId).map((store) => <option key={store.storeId} value={store.storeId}>{store.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="transferDate" className={labelClass}>Transfer date &amp; time <span className="text-[#F5C15D]">*</span></label>
                    <div className="relative"><input id="transferDate" required type="datetime-local" value={transferDate} onChange={(event) => setTransferDate(event.target.value)} className={`${inputClass} pr-10`} /><CalendarClock size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/35" /></div>
                    <p className="mt-1.5 text-[10px] text-white/30">Defaults to now; change date and time if needed.</p>
                  </div>
                  <div>
                    <label htmlFor="challanNumber" className={labelClass}>Challan number <span className="text-[#F5C15D]">*</span></label>
                    <input id="challanNumber" required maxLength={80} value={challanNumber} onChange={(event) => setChallanNumber(event.target.value)} placeholder="Enter challan number" className={inputClass} />
                  </div>
                </div>
                {stores.length < 2 && <p className="mt-5 rounded-xl border border-[#F5C15D]/20 bg-[#F5C15D]/[0.06] px-3.5 py-3 text-[11px] text-[#F5C15D]">Add at least two stores or warehouses before creating a transfer.</p>}
                {!products.length && !loading && <p className="mt-5 rounded-xl border border-[#F5C15D]/20 bg-[#F5C15D]/[0.06] px-3.5 py-3 text-[11px] text-[#F5C15D]">No products are enabled for templates. Enable Add to template on a product to include it here.</p>}
                <div className="mt-7 border-t border-white/[0.07] pt-6">
                  <div className="mb-4 flex items-end justify-between gap-3"><div><h2 className="text-[13px] font-semibold">Products to transfer</h2><p className="mt-1 text-[10px] text-white/35">Totals use each product’s saved Qty per carton and gram weight.</p></div></div>
                  <div className="overflow-hidden rounded-xl border border-white/[0.07]">
                    <div className="divide-y divide-white/[0.07] sm:hidden">
                      {formPagination.pagedItems.map((row) => <article key={row.productId} className="p-3.5">
                        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[12px] font-medium text-white/85">{row.product?.name ?? "Product unavailable"}</p><p className="mt-1 text-[10px] leading-4 text-white/45">{row.product?.variation ?? ""} · {row.product?.unitsPerCarton ?? 0} {row.product?.unit ?? "units"} / carton</p></div><p className={`shrink-0 text-right font-mono text-[11px] ${row.availableStock !== null && row.totalQuantity > row.availableStock ? "text-[#f0a297]" : "text-white/70"}`}><span className="mb-1 block font-sans text-[9px] uppercase tracking-wide text-white/35">Available</span>{!fromStoreId ? "—" : sourceStockLoading ? "Loading…" : row.availableStock}</p></div>
                        <div className="mt-3 grid grid-cols-2 gap-3"><label className="text-[10px] font-medium text-white/50">Cartons<input aria-label={`${row.product?.name ?? "Product"} cartons`} type="number" min="0" step="1" value={row.cartons} onChange={(event) => updateRow(row.productId, "cartons", event.target.value)} className={`${inputClass} mt-1 h-10`} /></label><label className="text-[10px] font-medium text-white/50">Extra qty<input aria-label={`${row.product?.name ?? "Product"} extra quantity`} type="number" min="0" step="1" value={row.extraQuantity} onChange={(event) => updateRow(row.productId, "extraQuantity", event.target.value)} className={`${inputClass} mt-1 h-10`} /></label></div>
                        <div className="mt-3 grid grid-cols-2 gap-3 border-t border-white/[0.06] pt-3 text-[10px]"><div><p className="text-[9px] uppercase tracking-wide text-white/35">Total qty</p><p className="mt-1 font-mono font-semibold text-[#2563EB]">{row.totalQuantity}</p></div><div><p className="text-[9px] uppercase tracking-wide text-white/35">Total weight</p><p className="mt-1 font-mono text-white/70">{row.totalWeightKg.toFixed(3)} kg</p></div></div>
                      </article>)}
                      <TablePagination page={formPagination.page} pageCount={formPagination.pageCount} pageSize={formPagination.pageSize} totalItems={formPagination.totalItems} onPageChange={formPagination.setPage} onPageSizeChange={formPagination.setPageSize} />
                    </div>
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full min-w-[800px] text-left">
                        <thead><tr className="border-b border-white/[0.07] bg-white/[0.02] text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35"><th className="px-3 py-3">Product / variation</th><th className="w-[120px] px-3 py-3">Available</th><th className="w-[125px] px-3 py-3">Cartons</th><th className="w-[125px] px-3 py-3">Extra qty</th><th className="w-[120px] px-3 py-3">Total qty</th><th className="w-[120px] px-3 py-3">Total weight</th></tr></thead>
                        <tbody>{formPagination.pagedItems.map((row) => <tr key={row.productId} className="border-b border-white/[0.045] last:border-0">
                          <td className="px-3 py-3.5"><p className="text-[11px] font-medium text-white/85">{row.product?.name ?? "Product unavailable"}</p><p className="mt-1 text-[9px] text-white/40">{row.product?.variation ?? ""} · {row.product?.unitsPerCarton ?? 0} {row.product?.unit ?? "units"} / carton</p></td>
                          <td className={`px-3 py-3 font-mono text-[11px] ${row.availableStock !== null && row.totalQuantity > row.availableStock ? "text-[#f0a297]" : "text-white/70"}`}>{!fromStoreId ? "—" : sourceStockLoading ? "Loading…" : row.availableStock}</td>
                          <td className="px-3 py-3"><input aria-label={`${row.product?.name ?? "Product"} cartons`} type="number" min="0" step="1" value={row.cartons} onChange={(event) => updateRow(row.productId, "cartons", event.target.value)} className="h-10 w-full rounded-lg border border-white/[0.09] bg-[#020B1F] px-2.5 text-[11px] text-white outline-none focus:border-[#2563EB]/60" /></td>
                          <td className="px-3 py-3"><input aria-label={`${row.product?.name ?? "Product"} extra quantity`} type="number" min="0" step="1" value={row.extraQuantity} onChange={(event) => updateRow(row.productId, "extraQuantity", event.target.value)} className="h-10 w-full rounded-lg border border-white/[0.09] bg-[#020B1F] px-2.5 text-[11px] text-white outline-none focus:border-[#2563EB]/60" /></td>
                          <td className="px-3 py-3 font-mono text-[11px] font-semibold text-[#2563EB]">{row.totalQuantity}</td>
                          <td className="px-3 py-3 font-mono text-[11px] text-white/70">{row.totalWeightKg.toFixed(3)} kg</td>
                        </tr>)}</tbody>
                      </table>
                      <TablePagination page={formPagination.page} pageCount={formPagination.pageCount} pageSize={formPagination.pageSize} totalItems={formPagination.totalItems} onPageChange={formPagination.setPage} onPageSizeChange={formPagination.setPageSize} />
                    </div>
                    {!products.length && <p className="px-4 py-8 text-center text-[11px] text-white/35">No products with Add to template enabled.</p>}
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-white/[0.07] bg-[#020B1F] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Total quantity</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-white/85">{totalQuantity} <span className="text-[10px] font-normal text-white/40">units</span></p></div>
                    <div className="rounded-xl border border-[#2563EB]/20 bg-[#2563EB]/[0.05] px-4 py-3"><p className="text-[9px] font-semibold uppercase tracking-[0.13em] text-white/35">Total weight</p><p className="mt-1.5 font-mono text-[16px] font-semibold text-[#2563EB]">{totalWeightKg.toFixed(3)} kg</p></div>
                  </div>
                </div>
                <ImageAttachmentPicker files={pendingImages} onChange={setPendingImages} disabled={saving} />
                {error && <p role="alert" className="mt-5 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
                <div className="mt-7 flex flex-col-reverse justify-end gap-2 border-t border-white/[0.07] pt-5 sm:flex-row">
                  <Link to="/dashboard/transfers" className="flex h-11 items-center justify-center rounded-xl border border-white/10 px-5 text-[11px] font-medium text-white/55 transition hover:bg-white/[0.04] hover:text-white">Cancel</Link>
                  <button type="submit" disabled={saving || sourceStockLoading || stores.length < 2 || !products.length || totalQuantity < 1} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90 disabled:cursor-not-allowed disabled:opacity-50">{saving ? <><LoaderCircle size={14} className="animate-spin" /> Saving…</> : <><ArrowLeftRight size={14} /> {isEditPage ? "Save changes" : "Transfer Stock"}</>}</button>
                </div>
              </form>
            )}
            {!loading && error && !stores.length && <p role="alert" className="mt-4 text-[11px] text-[#f0a297]">{error}</p>}
          </div>
        ) : (
          <div>
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Inventory movement</p><h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Stock Transfer</h1><p className="mt-2 text-[12px] text-white/40">Review and record movements between your locations.</p></div>{!isStoreViewer && <Link to="/dashboard/transfers/new" className="flex h-11 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[11px] font-semibold text-white transition hover:bg-[#2563EB]/90"><CirclePlus size={16} /> Transfer Stock</Link>}</div>
            {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
            <div className="mb-4 flex flex-wrap items-end gap-3 rounded-[16px] border border-white/[0.07] bg-[#020B1F] p-4">
              <div className="w-full sm:w-56"><label htmlFor="transferStoreFilter" className="mb-2 block text-[10px] font-semibold text-white/55">Store / Warehouse</label><select id="transferStoreFilter" value={filterStoreId} onChange={(event) => setFilterStoreId(event.target.value)} className={`${inputClass} appearance-none`}><option value="">All stores / warehouses</option>{stores.map((store) => <option key={store.storeId} value={store.storeId}>{store.name}</option>)}</select></div>
              <div className="w-full sm:w-44"><label htmlFor="transferDateStart" className="mb-2 block text-[10px] font-semibold text-white/55">From date</label><input id="transferDateStart" type="date" value={filterDateStart} max={filterDateEnd || undefined} onChange={(event) => setFilterDateStart(event.target.value)} className={inputClass} /></div>
              <div className="w-full sm:w-44"><label htmlFor="transferDateEnd" className="mb-2 block text-[10px] font-semibold text-white/55">To date</label><input id="transferDateEnd" type="date" value={filterDateEnd} min={filterDateStart || undefined} onChange={(event) => setFilterDateEnd(event.target.value)} className={inputClass} /></div>
              {(filterStoreId || filterDateStart || filterDateEnd) && <button type="button" onClick={() => { setFilterStoreId(""); setFilterDateStart(""); setFilterDateEnd(""); }} className="h-11 rounded-xl border border-white/[0.09] px-4 text-[11px] font-medium text-white/60 transition hover:bg-white/[0.04] hover:text-white">Clear filters</button>}
              {invalidFilterRange && <p role="alert" className="w-full text-[10px] text-[#f0a297]">From date must be on or before To date.</p>}
            </div>
            {loading ? <DashboardLoader className="min-h-[220px] rounded-[18px] border border-white/[0.07] bg-[#020B1F]" /> : invalidFilterRange ? null : filteredTransfers.length ? (
              <div className="overflow-hidden rounded-[16px] border border-white/[0.07] bg-[#020B1F]"><div className="overflow-x-auto"><table className="w-full min-w-[800px] text-left">
                <thead><tr className="border-b border-white/[0.07] text-[9px] font-semibold uppercase tracking-[0.14em] text-white/35"><th className="px-4 py-3.5">Date / challan</th><th className="px-4 py-3.5">From</th><th className="px-4 py-3.5">To</th><th className="px-4 py-3.5">Total qty</th><th className="px-4 py-3.5">Total weight</th>{!isStoreViewer && <th className="px-4 py-3.5">Actions</th>}</tr></thead>
                <tbody>{listPagination.pagedItems.map((transfer) => <tr key={transfer.transferId} className="border-b border-white/[0.045] last:border-0 hover:bg-white/[0.02]"><td className="px-4 py-4"><Link to={`/dashboard/transfers/${encodeURIComponent(transfer.transferId)}`} aria-label={`View transfer ${transfer.challanNumber}`} className="group block"><span className="text-[10px] text-white/75 transition group-hover:text-[#2563EB]">{new Date(transfer.transferDate).toLocaleString()}</span><span className="mt-1 block font-mono text-[9px] text-white/35 transition group-hover:text-[#2563EB]">{transfer.challanNumber}</span></Link></td><td className="px-4 py-4 text-[10px] text-white/60"><span className="inline-flex items-center gap-1.5"><MapPin size={12} className="text-white/30" />{transfer.fromStoreName}</span></td><td className="px-4 py-4 text-[10px] text-white/60"><span className="inline-flex items-center gap-1.5"><MapPin size={12} className="text-white/30" />{transfer.toStoreName}</span></td><td className="px-4 py-4 font-mono text-[10px] text-[#2563EB]">{transfer.totalQuantity}</td><td className="px-4 py-4 font-mono text-[10px] text-white/65">{transfer.totalWeightKg.toFixed(3)} kg</td>{!isStoreViewer && <td className="px-4 py-4"><div className="flex items-center gap-2"><Link to={`/dashboard/transfers/${encodeURIComponent(transfer.transferId)}/edit`} aria-label={`Edit transfer ${transfer.challanNumber}`} className="grid h-10 w-10 place-items-center rounded-lg border border-white/[0.08] text-white/55 transition hover:border-[#2563EB]/30 hover:text-[#2563EB]"><Pencil size={14} /></Link><button type="button" aria-label={`Delete transfer ${transfer.challanNumber}`} disabled={deletingTransferId === transfer.transferId} onClick={() => void deleteTransfer(transfer)} className="grid h-10 w-10 place-items-center rounded-lg border border-white/[0.08] text-white/45 transition hover:border-[#e58b7e]/30 hover:text-[#f0a297] disabled:opacity-40"><Trash2 size={14} /></button></div></td>}</tr>)}</tbody>
              </table></div>
                <TablePagination page={listPagination.page} pageCount={listPagination.pageCount} pageSize={listPagination.pageSize} totalItems={listPagination.totalItems} onPageChange={listPagination.setPage} onPageSizeChange={listPagination.setPageSize} />
              </div>
            ) : (
              <div className="flex min-h-[300px] flex-col items-center justify-center rounded-[18px] border border-dashed border-white/[0.1] bg-[#020B1F]/60 px-5 text-center"><div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-white/[0.08] bg-white/[0.025] text-[#2563EB]"><ArrowLeftRight size={20} /></div><h2 className="text-[14px] font-semibold">{transfers.length ? "No transfers match these filters" : "No stock transfers yet"}</h2><p className="mt-2 max-w-[320px] text-[11px] leading-5 text-white/40">{transfers.length ? "Try another store or date range, or clear the filters." : "Create a transfer to record products moving between stores or warehouses."}</p>{transfers.length ? <button type="button" onClick={() => { setFilterStoreId(""); setFilterDateStart(""); setFilterDateEnd(""); }} className="mt-5 inline-flex h-10 items-center rounded-xl border border-white/10 px-4 text-[10px] font-semibold text-white/70 transition hover:bg-white/[0.04]">Clear filters</button> : !isStoreViewer && <Link to="/dashboard/transfers/new" className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[10px] font-semibold text-white transition hover:bg-[#2563EB]/90"><Plus size={14} /> Create first transfer</Link>}</div>
            )}
          </div>
        )}
      </section>
    </InventoryLayout>
  );
}
