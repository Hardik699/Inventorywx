import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Check, Clock3, LoaderCircle, MapPin, ShoppingCart, X } from "lucide-react";
import InventoryLayout from "@/components/InventoryLayout";
import { useDashboardTheme } from "@/components/InventoryTheme";

type ClosingStockLine = { name: string; variation: string; totalQuantity: number };
type PendingClosingStock = {
  closingStockId: string;
  storeName: string;
  closingDate: string;
  recordedBy: string;
  items: ClosingStockLine[];
  totalQuantity: number;
  totalWeightKg: number;
  status?: "pending" | "confirmed" | "rejected";
};
type PendingPurchase = {
  purchaseId: string;
  storeName: string;
  vendorName: string;
  billNumber: string;
  purchaseDate: string;
  recordedBy: string;
  items: (ClosingStockLine & { unitPrice?: number; lineAmount?: number })[];
  totalQuantity: number;
  totalWeightKg: number;
  totalAmount?: number;
  status: "pending" | "confirmed" | "rejected";
};
type PurchaseImage = { imageId: string; purchaseId: string; fileName: string; mimeType: string; size: number; createdAt: string };

function PurchaseImages({ purchaseId }: { purchaseId: string }) {
  const [images, setImages] = useState<PurchaseImage[]>([]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/inventory/purchases/${encodeURIComponent(purchaseId)}/images`, { credentials: "same-origin" })
      .then((response) => response.ok ? response.json() as Promise<PurchaseImage[]> : [])
      .then((result) => { if (active) setImages(result); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [purchaseId]);

  if (!images.length) return null;
  return <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-3 lg:grid-cols-4">{images.map((image) => {
    const imageUrl = `/api/inventory/purchases/${encodeURIComponent(purchaseId)}/images/${encodeURIComponent(image.imageId)}`;
    return <a key={image.imageId} href={imageUrl} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-white/[0.07] bg-[#020B1F]">
      <img src={imageUrl} alt={image.fileName} loading="lazy" className="h-32 w-full object-cover" />
      <span className="block truncate px-3 py-2 text-[10px] text-white/60" title={image.fileName}>{image.fileName}</span>
    </a>;
  })}</div>;
}

export default function Notifications() {
  const navigate = useNavigate();
  const { theme } = useDashboardTheme();
  const isLight = theme === "light";
  const surface = isLight ? "border-[#6A7D97]/30 bg-white" : "border-white/[0.08] bg-[#020B1F]";
  const muted = isLight ? "text-[#6A7D97]" : "text-white/45";
  const faint = isLight ? "text-[#6A7D97]" : "text-white/35";
  const [records, setRecords] = useState<PendingClosingStock[]>([]);
  const [purchases, setPurchases] = useState<PendingPurchase[]>([]);
  const [reviewingId, setReviewingId] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadNotifications() {
      try {
        const userResponse = await fetch("/api/auth/me", { credentials: "same-origin" });
        if (userResponse.status === 401) {
          navigate("/", { replace: true });
          return;
        }
        if (!userResponse.ok) throw new Error("Couldn't load notifications.");
        const user = await userResponse.json() as { role?: string };
        if (user.role !== "admin") {
          navigate("/dashboard", { replace: true });
          return;
        }
        const [closingResponse, purchaseResponse] = await Promise.all([
          fetch("/api/inventory/closing-stocks", { credentials: "same-origin" }),
          fetch("/api/inventory/purchases", { credentials: "same-origin" }),
        ]);
        if (!closingResponse.ok || !purchaseResponse.ok) throw new Error("Couldn't load notifications.");
        const closingResult = await closingResponse.json() as PendingClosingStock[];
        const purchaseResult = await purchaseResponse.json() as PendingPurchase[];
        if (active) {
          setRecords(closingResult.filter((record) => record.status === "pending"));
          setPurchases(purchaseResult.filter((purchase) => purchase.status === "pending"));
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Couldn't load notifications.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadNotifications();
    return () => { active = false; };
  }, [navigate]);

  async function reviewRecord(endpoint: string, id: string, decision: "confirm" | "reject", label: string) {
    const prompt = decision === "confirm"
      ? `Confirm this ${label} and apply it to live inventory?`
      : `Reject this ${label}? It will remain in history but won't affect inventory.`;
    if (!window.confirm(prompt)) return false;
    setError("");
    setReviewingId(id);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ decision }),
      });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        navigate("/", { replace: true });
        return false;
      }
      if (!response.ok) throw new Error(result.message ?? `Couldn't review this ${label}.`);
      return true;
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : `Couldn't review this ${label}.`);
      return false;
    } finally {
      setReviewingId("");
    }
  }

  async function decideClosingStock(closingStockId: string, decision: "confirm" | "reject") {
    const reviewed = await reviewRecord(`/api/inventory/closing-stocks/${encodeURIComponent(closingStockId)}/decision`, closingStockId, decision, "closing stock");
    if (reviewed) setRecords((current) => current.filter((record) => record.closingStockId !== closingStockId));
  }

  async function decidePurchase(purchaseId: string, decision: "confirm" | "reject") {
    const reviewed = await reviewRecord(`/api/inventory/purchases/${encodeURIComponent(purchaseId)}/decision`, purchaseId, decision, "purchase");
    if (reviewed) setPurchases((current) => current.filter((purchase) => purchase.purchaseId !== purchaseId));
  }

  const hasPending = records.length > 0 || purchases.length > 0;

  return (
    <InventoryLayout>
      <section className="flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
        <div className="mb-7">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">Administrator</p>
          <h1 className="mt-2 font-sans text-[30px] font-semibold tracking-[-0.05em] sm:text-[36px]">Notifications</h1>
          <p className={`mt-2 text-[12px] ${faint}`}>Review closing stock and purchase submissions waiting for approval.</p>
        </div>
        {error && <p role="alert" className="mb-4 rounded-xl border border-[#e58b7e]/20 bg-[#e58b7e]/[0.06] px-3.5 py-3 text-[11px] text-[#f0a297]">{error}</p>}
        {loading ? <div className={`flex min-h-[220px] items-center justify-center rounded-[18px] border ${surface}`}><LoaderCircle size={20} className="animate-spin text-[#2563EB]" /></div> : hasPending ? (
          <div className="space-y-3">
            {purchases.map((purchase) => <article key={purchase.purchaseId} className={`rounded-[16px] border p-4 sm:p-5 ${surface}`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#2563EB]/[0.08] text-[#2563EB]"><ShoppingCart size={16} /></span>
                  <div className="min-w-0">
                    <h2 className="text-[13px] font-semibold">Purchase needs review</h2>
                    <p className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] ${muted}`}><span className="inline-flex items-center gap-1"><MapPin size={11} />{purchase.storeName}</span><span className="inline-flex items-center gap-1"><Clock3 size={11} />{new Date(purchase.purchaseDate).toLocaleString()}</span><span>Vendor: {purchase.vendorName}</span><span>Bill: {purchase.billNumber}</span></p>
                    <p className={`mt-1 break-words text-[10px] ${faint}`}>Recorded by {purchase.recordedBy} · {purchase.purchaseId}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={reviewingId === purchase.purchaseId} onClick={() => void decidePurchase(purchase.purchaseId, "confirm")} className="inline-flex h-10 items-center gap-1.5 rounded-lg sm:h-9 bg-[#2563EB] px-3 text-[10px] font-semibold text-white disabled:opacity-50"><Check size={13} />Confirm</button>
                  <button type="button" disabled={reviewingId === purchase.purchaseId} onClick={() => void decidePurchase(purchase.purchaseId, "reject")} className="inline-flex h-10 items-center gap-1.5 rounded-lg sm:h-9 border border-[#e58b7e]/30 px-3 text-[10px] font-semibold text-[#f0a297] disabled:opacity-50"><X size={13} />Reject</button>
                </div>
              </div>
              <div className={`mt-4 flex flex-wrap items-end justify-between gap-4 border-t pt-4 ${isLight ? "border-[#6A7D97]/30" : "border-white/[0.07]"}`}>
                <p className={`max-w-[700px] break-words text-[10px] leading-5 ${muted}`}>{purchase.items.map((item) => `${item.name} (${item.variation}): ${item.totalQuantity} × ${item.unitPrice === undefined ? "—" : `₹${item.unitPrice.toFixed(2)}`}`).join(" · ")}</p>
                <p className="shrink-0 font-mono text-[10px] text-[#2563EB]">{purchase.totalQuantity} units · {purchase.totalWeightKg.toFixed(3)} kg{purchase.totalAmount === undefined ? "" : ` · ₹${purchase.totalAmount.toFixed(2)}`}</p>
              </div>
              <PurchaseImages purchaseId={purchase.purchaseId} />
            </article>)}
            {records.map((record) => <article key={record.closingStockId} className={`rounded-[16px] border p-4 sm:p-5 ${surface}`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#2563EB]/[0.08] text-[#2563EB]"><Bell size={16} /></span>
                  <div className="min-w-0">
                    <h2 className="text-[13px] font-semibold">Closing stock needs review</h2>
                    <p className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] ${muted}`}><span className="inline-flex items-center gap-1"><MapPin size={11} />{record.storeName}</span><span className="inline-flex items-center gap-1"><Clock3 size={11} />{new Date(record.closingDate).toLocaleString()}</span></p>
                    <p className={`mt-1 break-words text-[10px] ${faint}`}>Recorded by {record.recordedBy} · {record.closingStockId}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={reviewingId === record.closingStockId} onClick={() => void decideClosingStock(record.closingStockId, "confirm")} className="inline-flex h-10 items-center gap-1.5 rounded-lg sm:h-9 bg-[#2563EB] px-3 text-[10px] font-semibold text-white disabled:opacity-50"><Check size={13} />Confirm</button>
                  <button type="button" disabled={reviewingId === record.closingStockId} onClick={() => void decideClosingStock(record.closingStockId, "reject")} className="inline-flex h-10 items-center gap-1.5 rounded-lg sm:h-9 border border-[#e58b7e]/30 px-3 text-[10px] font-semibold text-[#f0a297] disabled:opacity-50"><X size={13} />Reject</button>
                </div>
              </div>
              <div className={`mt-4 flex flex-wrap items-end justify-between gap-4 border-t pt-4 ${isLight ? "border-[#6A7D97]/30" : "border-white/[0.07]"}`}>
                <p className={`max-w-[700px] break-words text-[10px] leading-5 ${muted}`}>{record.items.map((item) => `${item.name} (${item.variation}): ${item.totalQuantity}`).join(" · ")}</p>
                <p className="shrink-0 font-mono text-[10px] text-[#2563EB]">{record.totalQuantity} units · {record.totalWeightKg.toFixed(3)} kg</p>
              </div>
            </article>)}
          </div>
        ) : (
          <div className={`flex min-h-[300px] flex-col items-center justify-center rounded-[18px] border border-dashed px-5 text-center ${surface}`}>
            <div className={`mb-4 grid h-12 w-12 place-items-center rounded-2xl border text-[#2563EB] ${isLight ? "border-[#6A7D97]/30 bg-[#F1F5F9]" : "border-white/[0.08] bg-white/[0.025]"}`}><Bell size={20} /></div>
            <h2 className="text-[14px] font-semibold">No pending notifications</h2>
            <p className={`mt-2 max-w-[320px] text-[11px] leading-5 ${faint}`}>New closing stock and purchase submissions will appear here for admin review.</p>
          </div>
        )}
      </section>
    </InventoryLayout>
  );
}
