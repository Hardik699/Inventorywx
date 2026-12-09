import { randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import ExcelJS from "exceljs";
import { Binary, type ClientSession, type Db, type Filter } from "mongodb";
import { getAuthenticatedSession, getDatabase, hasAllWarehouses } from "./auth";

type OptionKind = "category" | "variation" | "unit" | "vendor";

type InventoryOption = {
  kind: OptionKind;
  value: string;
  normalizedValue: string;
  createdAt: Date;
};

type InventoryStore = {
  storeId: string;
  storeNumber?: number;
  name: string;
  address: string;
  createdAt: Date;
  stockRevision?: number;
};

type InventoryTransferLine = {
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

type SaleReportValue = string | number | boolean | null;

type InventorySaleMovement = {
  saleDate: Date;
  storeId: string;
  productId: string;
  netQuantity?: number;
  quantity?: number;
};

type InventorySale = InventorySaleMovement & {
  saleImportId: string;
  saleDateKey?: string;
  rowNumber: number;
  storeNumber: number;
  storeName: string;
  productNumber: number;
  productName: string;
  weightGrams?: number;
  netSales: number;
  reportRow: Record<string, SaleReportValue>;
};

type DailyVariationRow = {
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

type SalesImportBatch = {
  saleImportId: string;
  importKey: string;
  fileName: string;
  saleDate: Date;
  saleDateKey?: string;
  importedBy: string;
  rowCount: number;
  totalQuantity: number;
  totalNetSales: number;
  createdAt: Date;
};

type InventoryTransfer = {
  transferId: string;
  fromStoreId: string;
  fromStoreName: string;
  toStoreId: string;
  toStoreName: string;
  transferDate: Date;
  challanNumber: string;
  items: InventoryTransferLine[];
  totalQuantity: number;
  totalWeightKg: number;
  createdAt: Date;
};
type TransferImage = {
  imageId: string;
  transferId: string;
  fileName: string;
  mimeType: string;
  size: number;
  data: Binary;
  createdAt: Date;
};
type TransferImageSummary = Omit<TransferImage, "data">;
type ClosingStockImage = {
  imageId: string;
  closingStockId: string;
  fileName: string;
  mimeType: string;
  size: number;
  data: Binary;
  createdAt: Date;
};
type ClosingStockImageSummary = Omit<ClosingStockImage, "data">;
type TransferChallanDetail = Pick<InventoryTransfer, "transferId" | "fromStoreId" | "fromStoreName" | "toStoreId" | "toStoreName" | "transferDate" | "challanNumber" | "items" | "totalQuantity" | "totalWeightKg">;

type TransferSubmissionLine = { productId: string; cartons: number; extraQuantity: number };
type TransferSubmission = {
  fromStoreId: string;
  toStoreId: string;
  transferDate: string;
  challanNumber: string;
  items: TransferSubmissionLine[];
  confirmLowStock?: boolean;
};
type ClosingStockSubmissionLine = TransferSubmissionLine & { testingQuantity?: number };
type ClosingStockSubmission = {
  closingStockId: string;
  storeId: string;
  closingDate: string;
  recordedBy: string;
  items: ClosingStockSubmissionLine[];
};

type ClosingStockStatus = "pending" | "confirmed" | "rejected";

type InventoryClosingLine = InventoryTransferLine & { testingQuantity?: number };

type InventoryClosingStock = {
  closingStockId: string;
  storeId: string;
  storeName: string;
  closingDate: Date;
  recordedBy: string;
  items: InventoryClosingLine[];
  totalQuantity: number;
  totalWeightKg: number;
  status?: ClosingStockStatus;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
};

type PurchaseStatus = "pending" | "confirmed" | "rejected";

type InventoryPurchaseLine = InventoryTransferLine & { unitPrice: number; lineAmount: number };
type InventoryPurchase = {
  purchaseId: string;
  storeId: string;
  storeName: string;
  vendorName: string;
  billNumber: string;
  purchaseDate: Date;
  recordedBy: string;
  items: InventoryPurchaseLine[];
  totalQuantity: number;
  totalWeightKg: number;
  totalAmount: number;
  status: PurchaseStatus;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
};
type PurchaseImage = {
  imageId: string;
  purchaseId: string;
  fileName: string;
  mimeType: string;
  size: number;
  data: Binary;
  createdAt: Date;
};
type PurchaseImageSummary = Omit<PurchaseImage, "data">;

type PurchaseSubmissionLine = TransferSubmissionLine & { unitPrice: number; newVariation?: { variation: string; weightGrams: number } };
type PurchaseSubmission = {
  storeId: string;
  vendorName: string;
  billNumber: string;
  purchaseDate: string;
  items: PurchaseSubmissionLine[];
};

type StockQuantityLine = Pick<InventoryTransferLine, "productId" | "totalQuantity">;
type StockMovement = Pick<InventoryTransfer, "fromStoreId" | "toStoreId"> & { items: StockQuantityLine[] };

export function appliedClosingStockFilter(storeId: string): Filter<InventoryClosingStock> {
  return { storeId, $or: [{ status: "confirmed" }, { status: { $exists: false } }] };
}

export function transferSummaryMatch(storeId: string, direction: "inbound" | "outbound", start: Date, end: Date) {
  return {
    [direction === "inbound" ? "toStoreId" : "fromStoreId"]: storeId,
    transferDate: { $gte: start, $lt: end },
  };
}

export function isAppliedClosingStock(status?: ClosingStockStatus) {
  return status === "confirmed" || status === undefined;
}

export function calculateStoreStock(storeId: string, closingItems: StockQuantityLine[], transfers: StockMovement[], sales: InventorySaleMovement[] = [], purchases: { items: StockQuantityLine[] }[] = []) {
  const stockByProduct = new Map<string, number>();
  for (const item of closingItems) stockByProduct.set(item.productId, item.totalQuantity);
  for (const transfer of transfers) {
    const direction = transfer.toStoreId === storeId ? 1 : -1;
    for (const item of transfer.items) {
      stockByProduct.set(item.productId, (stockByProduct.get(item.productId) ?? 0) + direction * item.totalQuantity);
    }
  }
  for (const purchase of purchases) {
    for (const item of purchase.items) {
      stockByProduct.set(item.productId, (stockByProduct.get(item.productId) ?? 0) + item.totalQuantity);
    }
  }
  for (const sale of sales) {
    if (sale.storeId === storeId) stockByProduct.set(sale.productId, (stockByProduct.get(sale.productId) ?? 0) - (sale.netQuantity ?? sale.quantity ?? 0));
  }
  return stockByProduct;
}

export function calculateDailyVariation(opening: number, received: number, sold: number, sent: number, countedClosing: number | null) {
  const expectedClosing = opening + received - sold - sent;
  return { expectedClosing, variation: countedClosing === null ? null : countedClosing - expectedClosing };
}

export function aggregateVariationRows<T extends {
  productId: string;
  openingQuantity: number;
  receivedQuantity: number;
  soldQuantity: number;
  sentQuantity: number;
  weightGrams: number;
  countedClosingQuantity: number | null;
  testingQuantity?: number | null;
}>(days: Array<{ rows: T[] }>) {
  if (!days.length) return [];
  const rowsByProduct = new Map<string, T[]>();
  for (const day of days) {
    for (const row of day.rows) {
      const dailyRows = rowsByProduct.get(row.productId) ?? [];
      dailyRows.push(row);
      rowsByProduct.set(row.productId, dailyRows);
    }
  }
  const lastRows = new Map(days[days.length - 1].rows.map((row) => [row.productId, row]));
  return days[0].rows.map((firstRow) => {
    const dailyRows = rowsByProduct.get(firstRow.productId) ?? [];
    const receivedQuantity = dailyRows.reduce((total, row) => total + row.receivedQuantity, 0);
    const soldQuantity = dailyRows.reduce((total, row) => total + row.soldQuantity, 0);
    const sentQuantity = dailyRows.reduce((total, row) => total + row.sentQuantity, 0);
    const countedClosingQuantity = lastRows.get(firstRow.productId)?.countedClosingQuantity ?? null;
    const result = calculateDailyVariation(firstRow.openingQuantity, receivedQuantity, soldQuantity, sentQuantity, countedClosingQuantity);
    const weightKg = firstRow.weightGrams / 1000;
    return {
      ...firstRow,
      receivedQuantity,
      soldQuantity,
      sentQuantity,
      expectedClosingQuantity: result.expectedClosing,
      countedClosingQuantity,
      testingQuantity: lastRows.get(firstRow.productId)?.testingQuantity ?? null,
      variation: result.variation,
      expectedClosingWeightKg: result.expectedClosing * weightKg,
      countedClosingWeightKg: countedClosingQuantity === null ? null : countedClosingQuantity * weightKg,
      variationWeightKg: result.variation === null ? null : result.variation * weightKg,
    };
  });
}

export function insufficientStockItems<T extends StockQuantityLine>(items: T[], stockByProduct: Map<string, number>) {
  return items.filter((item) => item.totalQuantity > (stockByProduct.get(item.productId) ?? 0));
}

export function requiresLowStockConfirmation<T extends StockQuantityLine>(items: T[], stockByProduct: Map<string, number>, confirmed: boolean) {
  return !confirmed && insufficientStockItems(items, stockByProduct).length > 0;
}

export function transferIncludedInClosing(transferDate: Date, latestClosingDate?: Date) {
  return latestClosingDate !== undefined && transferDate <= latestClosingDate;
}

async function getStoreStock(database: Db, storeId: string, session?: ClientSession, beforeDate?: Date, excludedTransferId?: string, excludedPurchaseId?: string) {
  const options = session ? { session } : {};
  const latestClosing = await database.collection<InventoryClosingStock>("closingStocks")
    .find({
      ...appliedClosingStockFilter(storeId),
      ...(beforeDate ? { closingDate: { $lt: beforeDate } } : {}),
    }, options)
    .sort({ closingDate: -1, createdAt: -1 })
    .limit(1)
    .next();
  const movementDateRange: { $gt?: Date; $lt?: Date } = {};
  if (latestClosing) movementDateRange.$gt = latestClosing.closingDate;
  if (beforeDate) movementDateRange.$lt = beforeDate;
  const hasMovementDateRange = Object.keys(movementDateRange).length > 0;
  const [transfers, sales, purchases] = await Promise.all([
    database.collection<InventoryTransfer>("stockTransfers").find({
      $or: [{ fromStoreId: storeId }, { toStoreId: storeId }],
      ...(hasMovementDateRange ? { transferDate: movementDateRange } : {}),
      ...(excludedTransferId ? { transferId: { $ne: excludedTransferId } } : {}),
    }, options).toArray(),
    database.collection<InventorySaleMovement>("sales").find({
      storeId,
      ...(hasMovementDateRange ? { saleDate: movementDateRange } : {}),
    }, options).toArray(),
    database.collection<InventoryPurchase>("purchases").find({
      storeId,
      status: "confirmed",
      ...(hasMovementDateRange ? { purchaseDate: movementDateRange } : {}),
      ...(excludedPurchaseId ? { purchaseId: { $ne: excludedPurchaseId } } : {}),
    }, options).toArray(),
  ]);
  const movementDates = [
    ...transfers.map((transfer) => transfer.transferDate),
    ...sales.map((sale) => sale.saleDate),
    ...purchases.map((purchase) => purchase.purchaseDate),
  ];
  return {
    latestClosingDate: latestClosing?.closingDate,
    latestMovementDate: movementDates.reduce<Date | undefined>((latest, date) => !latest || date > latest ? date : latest, undefined),
    stockByProduct: calculateStoreStock(storeId, latestClosing?.items ?? [], transfers, sales, purchases),
  };
}

async function assertLatestAppliedClosing(database: Db, record: InventoryClosingStock, session: ClientSession) {
  const later = await database.collection<InventoryClosingStock>("closingStocks").findOne({
    ...appliedClosingStockFilter(record.storeId),
    closingDate: { $gt: record.closingDate },
  }, { session });
  if (later) throw new StockValidationError("Only the latest confirmed closing stock can be changed.");
}

function assertClosingDateAfterStock(stock: { latestClosingDate?: Date; latestMovementDate?: Date }, closingDate: Date) {
  if ((stock.latestClosingDate && closingDate <= stock.latestClosingDate) || (stock.latestMovementDate && closingDate <= stock.latestMovementDate)) {
    throw new StockValidationError("Closing date must be after the latest confirmed closing stock or transfer.");
  }
}

class StockValidationError extends Error {}
class LowStockConfirmationRequiredError extends Error {}
class TransferNotFoundError extends Error {}
class SalesImportNotFoundError extends Error {}
class SalesImportAccessError extends Error {}
class AccessDeniedError extends Error {}
class ClosingStockNotFoundError extends Error {}
class PurchaseNotFoundError extends Error {}
class AdministratorRequiredError extends Error {}

function validTransferSubmission(value: unknown): value is TransferSubmission {
  if (!value || typeof value !== "object") return false;
  const body = value as Record<string, unknown>;
  return typeof body.fromStoreId === "string" && typeof body.toStoreId === "string" &&
    typeof body.transferDate === "string" && Number.isFinite(new Date(body.transferDate).getTime()) &&
    typeof body.challanNumber === "string" && body.challanNumber.trim().length >= 1 && body.challanNumber.trim().length <= 80 &&
    Array.isArray(body.items) && body.items.length > 0 && body.items.every((item: unknown) => {
      if (!item || typeof item !== "object") return false;
      const line = item as Record<string, unknown>;
      return typeof line.productId === "string" && Number.isInteger(line.cartons) && (line.cartons as number) >= 0 &&
        Number.isInteger(line.extraQuantity) && (line.extraQuantity as number) >= 0;
    });
}

function validClosingStockSubmission(value: unknown): value is ClosingStockSubmission {
  if (!value || typeof value !== "object") return false;
  const body = value as Record<string, unknown>;
  return typeof body.closingStockId === "string" && /^CLS-\d{4}-[A-F0-9]{12}$/.test(body.closingStockId) &&
    typeof body.storeId === "string" && typeof body.closingDate === "string" && Number.isFinite(new Date(body.closingDate).getTime()) &&
    typeof body.recordedBy === "string" && body.recordedBy.trim().length >= 1 && body.recordedBy.trim().length <= 100 &&
    Array.isArray(body.items) && body.items.length > 0 && body.items.every((item: unknown) => {
      if (!item || typeof item !== "object") return false;
      const line = item as Record<string, unknown>;
      return typeof line.productId === "string" && Number.isInteger(line.cartons) && (line.cartons as number) >= 0 &&
        Number.isInteger(line.extraQuantity) && (line.extraQuantity as number) >= 0 &&
        (line.testingQuantity === undefined || (Number.isInteger(line.testingQuantity) && (line.testingQuantity as number) >= 0));
    });
}

function purchaseSubmissionHasDuplicates(items: PurchaseSubmissionLine[]) {
  const keys = items.map((item) => item.newVariation ? `${item.productId}\u0000${item.newVariation.variation.trim().toLocaleLowerCase()}` : item.productId);
  return new Set(keys).size !== keys.length;
}

function validNewPurchaseVariation(value: unknown): value is { variation: string; weightGrams: number } {
  if (!value || typeof value !== "object") return false;
  const variation = value as Record<string, unknown>;
  return typeof variation.variation === "string" && variation.variation.trim().length > 0 && variation.variation.trim().length <= 40 &&
    typeof variation.weightGrams === "number" && Number.isFinite(variation.weightGrams) && variation.weightGrams >= 0;
}

function validPurchaseSubmission(value: unknown): value is PurchaseSubmission {
  if (!value || typeof value !== "object") return false;
  const body = value as Record<string, unknown>;
  return typeof body.storeId === "string" &&
    typeof body.vendorName === "string" && body.vendorName.trim().length >= 1 && body.vendorName.trim().length <= 40 &&
    typeof body.billNumber === "string" && body.billNumber.trim().length >= 1 && body.billNumber.trim().length <= 80 &&
    typeof body.purchaseDate === "string" && Number.isFinite(new Date(body.purchaseDate).getTime()) &&
    Array.isArray(body.items) && body.items.length > 0 && body.items.every((item: unknown) => {
      if (!item || typeof item !== "object") return false;
      const line = item as Record<string, unknown>;
      return typeof line.productId === "string" && Number.isInteger(line.cartons) && (line.cartons as number) >= 0 &&
        Number.isInteger(line.extraQuantity) && (line.extraQuantity as number) >= 0 &&
        typeof line.unitPrice === "number" && Number.isFinite(line.unitPrice) && line.unitPrice >= 0 &&
        (line.newVariation === undefined || validNewPurchaseVariation(line.newVariation));
    });
}

function buildInventoryLines(submittedItems: TransferSubmissionLine[], productById: Map<string, InventoryProduct>) {
  return submittedItems.map((item) => {
    const product = productById.get(item.productId)!;
    const totalQuantity = item.cartons * product.unitsPerCarton + item.extraQuantity;
    return {
      productId: product.productId,
      name: product.name,
      variation: product.variation,
      cartons: item.cartons,
      extraQuantity: item.extraQuantity,
      unitsPerCarton: product.unitsPerCarton,
      weightGrams: product.weightGrams,
      totalQuantity,
      totalWeightKg: totalQuantity * product.weightGrams / 1000,
    };
  }).filter((item) => item.totalQuantity > 0);
}

function buildPurchaseLines(submittedItems: PurchaseSubmissionLine[], productById: Map<string, InventoryProduct>) {
  const priceByProductId = new Map(submittedItems.map((item) => [item.productId, item.unitPrice]));
  return buildInventoryLines(submittedItems, productById).map((item) => {
    const unitPrice = priceByProductId.get(item.productId)!;
    return { ...item, unitPrice, lineAmount: Math.round(item.totalQuantity * unitPrice * 100) / 100 };
  });
}

function testingExceedsCount(submittedItems: ClosingStockSubmissionLine[], productById: Map<string, InventoryProduct>) {
  return submittedItems.some((item) => {
    const product = productById.get(item.productId)!;
    return (item.testingQuantity ?? 0) > item.cartons * product.unitsPerCarton + item.extraQuantity;
  });
}

function buildClosingLines(submittedItems: ClosingStockSubmissionLine[], productById: Map<string, InventoryProduct>): InventoryClosingLine[] {
  return submittedItems.map((item) => {
    const product = productById.get(item.productId)!;
    const testingQuantity = item.testingQuantity ?? 0;
    const totalQuantity = item.cartons * product.unitsPerCarton + item.extraQuantity - testingQuantity;
    return {
      productId: product.productId,
      name: product.name,
      variation: product.variation,
      cartons: item.cartons,
      extraQuantity: item.extraQuantity,
      unitsPerCarton: product.unitsPerCarton,
      weightGrams: product.weightGrams,
      testingQuantity,
      totalQuantity,
      totalWeightKg: totalQuantity * product.weightGrams / 1000,
    };
  }).filter((item) => item.totalQuantity + (item.testingQuantity ?? 0) > 0);
}

type InventoryProduct = {
  productId: string;
  productNumber?: number;
  name: string;
  category: string;
  price: number;
  variation: string;
  unitsPerCarton: number;
  unit: string;
  quantity: number;
  weightGrams: number;
  weightKg: number;
  addToTemplate?: boolean;
  createdAt: Date;
};

const defaultOptions: Record<OptionKind, string[]> = {
  category: ["General", "Electronics", "Grocery", "Apparel", "Home & kitchen"],
  variation: ["Standard", "Small", "Medium", "Large"],
  unit: ["piece", "box", "pack", "kg", "litre"],
  vendor: [],
};

let inventoryIndexes: Promise<void> | undefined;

async function getInventoryDatabase() {
  const { database, client, ready } = getDatabase();
  inventoryIndexes ??= ready.then(async () => {
    await database.collection("sales").dropIndex("importId_1_rowNumber_1").catch((error: { codeName?: string }) => {
      if (error.codeName !== "IndexNotFound" && error.codeName !== "NamespaceNotFound") throw error;
    });
    await Promise.all([
      database.collection<InventoryProduct>("products").createIndex({ productId: 1 }, { unique: true }),
      database.collection<InventoryProduct>("products").createIndex({ productNumber: 1 }, { unique: true, sparse: true }),
      database.collection<InventoryOption>("inventoryOptions").createIndex({ kind: 1, normalizedValue: 1 }, { unique: true }),
      database.collection<InventoryStore>("stores").createIndex({ storeId: 1 }, { unique: true }),
      database.collection<InventoryStore>("stores").createIndex({ storeNumber: 1 }, { unique: true, sparse: true }),
      database.collection<InventoryTransfer>("stockTransfers").createIndex({ transferId: 1 }, { unique: true }),
      database.collection<InventoryTransfer>("stockTransfers").createIndex({ fromStoreId: 1, transferDate: 1 }),
      database.collection<InventoryTransfer>("stockTransfers").createIndex({ toStoreId: 1, transferDate: 1 }),
      database.collection<TransferImage>("transferImages").createIndex({ imageId: 1 }, { unique: true }),
      database.collection<TransferImage>("transferImages").createIndex({ transferId: 1, createdAt: 1 }),
      database.collection<ClosingStockImage>("closingStockImages").createIndex({ imageId: 1 }, { unique: true }),
      database.collection<ClosingStockImage>("closingStockImages").createIndex({ closingStockId: 1, createdAt: 1 }),
      database.collection<SalesImportBatch>("salesImports").createIndex({ importKey: 1 }, { unique: true }),
      database.collection("sales").createIndex({ saleImportId: 1, rowNumber: 1 }, { name: "saleImportId_1_rowNumber_1", unique: true }),
      database.collection("sales").createIndex({ storeId: 1, saleDate: 1 }),
      database.collection<InventorySale>("sales").createIndex({ storeId: 1, productId: 1, saleDateKey: 1 }, { name: "store_product_sale_day_unique", unique: true, partialFilterExpression: { saleDateKey: { $type: "string" } } }),
      database.collection<InventoryClosingStock>("closingStocks").createIndex({ closingStockId: 1 }, { unique: true }),
      database.collection<InventoryClosingStock>("closingStocks").createIndex({ storeId: 1, closingDate: -1, createdAt: -1 }),
      database.collection<InventoryPurchase>("purchases").createIndex({ purchaseId: 1 }, { unique: true }),
      database.collection<InventoryPurchase>("purchases").createIndex({ storeId: 1, status: 1, purchaseDate: 1 }),
      database.collection<PurchaseImage>("purchaseImages").createIndex({ imageId: 1 }, { unique: true }),
      database.collection<PurchaseImage>("purchaseImages").createIndex({ purchaseId: 1, createdAt: 1 }),
      database.collection<AuditLogRecord>("auditLogs").createIndex({ entityId: 1, createdAt: -1 }),
      database.collection<AuditLogRecord>("auditLogs").createIndex({ createdAt: -1 }),
    ]);
    const options = database.collection<InventoryOption>("inventoryOptions");
    await options.bulkWrite((Object.entries(defaultOptions) as [OptionKind, string[]][]).flatMap(([kind, values]) => values.map((value) => ({
      updateOne: {
        filter: { kind, normalizedValue: value.toLowerCase() },
        update: { $setOnInsert: { kind, value, normalizedValue: value.toLowerCase(), createdAt: new Date() } },
        upsert: true,
      },
    }))));
  });
  await inventoryIndexes;
  return { database, client };
}

type InventoryRole = "admin" | "store_admin" | "account" | "co" | "store";

export async function authorize(request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1], allowedRoles: InventoryRole[] = ["admin"]) {
  const user = await getAuthenticatedSession(request);
  if (!user) {
    response.status(401).json({ message: "Please sign in to access inventory." });
    return null;
  }
  if (!allowedRoles.includes(user.role)) {
    response.status(403).json({ message: "Your account does not have access to this feature." });
    return null;
  }
  return { ...await getInventoryDatabase(), user };
}

function handleDatabaseError(response: Parameters<RequestHandler>[1]) {
  response.status(503).json({ message: "Inventory is temporarily unavailable. Please try again." });
}

function productId() {
  return `PRD-${new Date().getUTCFullYear()}-${randomBytes(6).toString("hex").toUpperCase()}`;
}

function storeId() {
  return `STR-${new Date().getUTCFullYear()}-${randomBytes(6).toString("hex").toUpperCase()}`;
}

function canViewTransfer(user: { role: string; storeId?: string }, transfer: Pick<InventoryTransfer, "fromStoreId" | "toStoreId">) {
  if (user.role === "admin") return true;
  if (user.role === "store_admin") return transfer.fromStoreId === user.storeId;
  return transfer.fromStoreId === user.storeId || transfer.toStoreId === user.storeId;
}

function canChangeTransfer(user: { role: string; storeId?: string }, transfer: Pick<InventoryTransfer, "fromStoreId">) {
  return user.role === "admin" || (user.role === "store_admin" && transfer.fromStoreId === user.storeId);
}

function canAccessPurchase(user: { role: string; storeId?: string }, purchase: Pick<InventoryPurchase, "storeId">) {
  return user.role === "admin" || purchase.storeId === user.storeId;
}

type AuditLogAction =
  | "product.create"
  | "product.update"
  | "product.delete"
  | "stock_transfer.create"
  | "stock_transfer.update"
  | "stock_transfer.delete"
  | "closing_stock.create"
  | "closing_stock.update"
  | "closing_stock.confirm"
  | "closing_stock.reject"
  | "closing_stock.delete"
  | "purchase.update"
  | "purchase.delete";

type AuditLogRecord = {
  auditLogId: string;
  action: AuditLogAction;
  entityId: string;
  actorUserId: string;
  actorRole: string;
  details: Record<string, unknown>;
  createdAt: Date;
};

async function recordAuditLog(database: Db, session: ClientSession | undefined, actor: { userId: string; role: string }, entry: Pick<AuditLogRecord, "action" | "entityId" | "details">) {
  await database.collection<AuditLogRecord>("auditLogs").insertOne({
    auditLogId: `AUD-${randomBytes(9).toString("hex").toUpperCase()}`,
    ...entry,
    actorUserId: actor.userId,
    actorRole: actor.role,
    createdAt: new Date(),
  }, { session });
}

function imageId() {
  return `IMG-${randomBytes(9).toString("hex").toUpperCase()}`;
}

function transferId() {
  return `TRF-${new Date().getUTCFullYear()}-${randomBytes(6).toString("hex").toUpperCase()}`;
}

function closingStockId() {
  return `CLS-${new Date().getUTCFullYear()}-${randomBytes(6).toString("hex").toUpperCase()}`;
}

function validProduct(body: Record<string, unknown>) {
  return (
    typeof body.productId === "string" && /^PRD-\d{4}-[A-F0-9]{12}$/.test(body.productId) &&
    (body.productNumber === undefined || body.productNumber === null || (typeof body.productNumber === "number" && Number.isSafeInteger(body.productNumber) && body.productNumber > 0)) &&
    typeof body.name === "string" && body.name.trim().length > 0 && body.name.trim().length <= 100 &&
    typeof body.category === "string" && body.category.trim().length > 0 &&
    typeof body.variation === "string" && body.variation.trim().length > 0 &&
    typeof body.unit === "string" && body.unit.trim().length > 0 &&
    typeof body.price === "number" && Number.isFinite(body.price) && body.price >= 0 &&
    typeof body.unitsPerCarton === "number" && Number.isInteger(body.unitsPerCarton) && body.unitsPerCarton > 0 &&
    (body.quantity === undefined || (typeof body.quantity === "number" && Number.isInteger(body.quantity) && body.quantity >= 0)) &&
    typeof body.weightGrams === "number" && Number.isFinite(body.weightGrams) && body.weightGrams >= 0 &&
    (body.addToTemplate === undefined || typeof body.addToTemplate === "boolean")
  );
}

function validProductCreation(body: Record<string, unknown>) {
  if (typeof body.productId !== "string" || !/^PRD-\d{4}-[A-F0-9]{12}$/.test(body.productId) ||
      typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 100 ||
      typeof body.category !== "string" || !body.category.trim() ||
      (body.addToTemplate !== undefined && typeof body.addToTemplate !== "boolean") ||
      !Array.isArray(body.variations) || !body.variations.length) return false;
  const seenVariations = new Set<string>();
  return body.variations.every((value: unknown) => {
    if (!value || typeof value !== "object") return false;
    const variation = value as Record<string, unknown>;
    if (typeof variation.variation !== "string" || !variation.variation.trim() ||
        typeof variation.unit !== "string" || !variation.unit.trim() ||
        typeof variation.price !== "number" || !Number.isFinite(variation.price) || variation.price < 0 ||
        typeof variation.weightGrams !== "number" || !Number.isFinite(variation.weightGrams) || variation.weightGrams < 0) return false;
    const key = variation.variation.trim().toLocaleLowerCase();
    if (seenVariations.has(key)) return false;
    seenVariations.add(key);
    return true;
  });
}

async function productOptionsExist(database: Db, product: Record<string, unknown>) {
  const matches = await database.collection<InventoryOption>("inventoryOptions").find({
    $or: [
      { kind: "category", normalizedValue: (product.category as string).trim().toLowerCase() },
      { kind: "variation", normalizedValue: (product.variation as string).trim().toLowerCase() },
      { kind: "unit", normalizedValue: (product.unit as string).trim().toLowerCase() },
    ],
  }).project({ kind: 1 }).toArray();
  return new Set(matches.map((option) => option.kind)).size === 3;
}

export const nextProductId: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response);
    if (!context) return;
    response.status(200).json({ productId: productId() });
  } catch {
    handleDatabaseError(response);
  }
};

export const listProducts: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const products = await context.database.collection<InventoryProduct>("products").find().sort({ createdAt: -1 }).toArray();
    response.status(200).json(products);
  } catch {
    handleDatabaseError(response);
  }
};

export const listProductChangeLog: RequestHandler = async (request, response) => {
  const requestedProductId = String(request.params.productId ?? "");
  if (!/^PRD-\d{4}-[A-F0-9]{12}$/.test(requestedProductId)) {
    response.status(400).json({ message: "Invalid product ID." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const changes = await context.database.collection<AuditLogRecord>("auditLogs").find({
      entityId: requestedProductId,
      action: { $in: ["product.create", "product.update", "product.delete"] },
    }, { projection: { _id: 0, auditLogId: 1, action: 1, actorUserId: 1, actorRole: 1, details: 1, createdAt: 1 } }).sort({ createdAt: -1 }).limit(100).toArray();
    response.status(200).json(changes);
  } catch {
    handleDatabaseError(response);
  }
};

function productAuditSnapshot(product: InventoryProduct) {
  return {
    productId: product.productId,
    productNumber: product.productNumber ?? null,
    name: product.name,
    category: product.category,
    price: product.price,
    variation: product.variation,
    unitsPerCarton: product.unitsPerCarton,
    unit: product.unit,
    weightGrams: product.weightGrams,
    addToTemplate: product.addToTemplate === true,
  };
}

function duplicateProductMessage(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error) || error.code !== 11000) return undefined;
  const keyPattern = "keyPattern" in error && error.keyPattern && typeof error.keyPattern === "object" ? error.keyPattern : {};
  return "productNumber" in keyPattern ? "This product number is already in use." : "This product ID is already in use. Generate a new ID and try again.";
}

export const createProduct: RequestHandler = async (request, response) => {
  const body = request.body as Record<string, unknown>;
  if (!body || typeof body !== "object" || !validProductCreation(body)) {
    response.status(400).json({ message: "Check the product name and each variation's price, unit, and weight." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const variationInputs = body.variations as Record<string, unknown>[];
    const savedOptions = await Promise.all(variationInputs.map((variation) => productOptionsExist(context.database, {
      category: body.category,
      variation: variation.variation,
      unit: variation.unit,
    })));
    if (savedOptions.some((valid) => !valid)) {
      response.status(400).json({ message: "Select a saved category, variation, and unit for every variation." });
      return;
    }
    const createdAt = new Date();
    const products: InventoryProduct[] = variationInputs.map((variation, index) => ({
      productId: index === 0 ? body.productId as string : productId(),
      name: (body.name as string).trim(),
      category: (body.category as string).trim(),
      price: variation.price as number,
      variation: (variation.variation as string).trim(),
      unitsPerCarton: 1,
      unit: (variation.unit as string).trim(),
      quantity: 0,
      weightGrams: variation.weightGrams as number,
      weightKg: (variation.weightGrams as number) / 1000,
      addToTemplate: body.addToTemplate === true,
      createdAt,
    }));
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        await context.database.collection<InventoryProduct>("products").insertMany(products, { session });
        for (const product of products) {
          await recordAuditLog(context.database, session, context.user, { action: "product.create", entityId: product.productId, details: { product: productAuditSnapshot(product) } });
        }
      });
    } finally {
      await session.endSession();
    }
    response.status(201).json({ products });
  } catch (error) {
    const duplicateMessage = duplicateProductMessage(error);
    if (duplicateMessage) {
      response.status(409).json({ message: duplicateMessage });
      return;
    }
    handleDatabaseError(response);
  }
};

export const updateProduct: RequestHandler = async (request, response) => {
  const body = request.body as Record<string, unknown>;
  const routeId = String(request.params.productId ?? "");
  if (!body || typeof body !== "object" || !validProduct(body) || body.productId !== routeId) {
    response.status(400).json({ message: "Check the product details and try again." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    if (!(await productOptionsExist(context.database, body))) {
      response.status(400).json({ message: "Select a saved category, variation, and unit." });
      return;
    }
    const products = context.database.collection<InventoryProduct>("products");
    const session = context.client.startSession();
    let productFound = false;
    try {
      await session.withTransaction(async () => {
        const existing = await products.findOne({ productId: routeId }, { session });
        if (!existing) return;
        productFound = true;
        const changes = {
          ...(typeof body.productNumber === "number" ? { productNumber: body.productNumber } : {}),
          name: (body.name as string).trim(),
          category: (body.category as string).trim(),
          price: body.price as number,
          variation: (body.variation as string).trim(),
          unitsPerCarton: body.unitsPerCarton as number,
          unit: (body.unit as string).trim(),
          weightGrams: body.weightGrams as number,
          weightKg: (body.weightGrams as number) / 1000,
          addToTemplate: body.addToTemplate === true,
        };
        const before = productAuditSnapshot(existing);
        const after = productAuditSnapshot({ ...existing, ...changes, ...(body.productNumber === null ? { productNumber: undefined } : {}) });
        const changed = Object.keys(after).some((key) => before[key as keyof typeof before] !== after[key as keyof typeof after]);
        await products.updateOne(
          { productId: routeId },
          { $set: changes, ...(body.productNumber === null ? { $unset: { productNumber: "" } } : {}) },
          { session },
        );
        if (changed) await recordAuditLog(context.database, session, context.user, { action: "product.update", entityId: routeId, details: { before, after } });
      });
    } finally {
      await session.endSession();
    }
    if (!productFound) {
      response.status(404).json({ message: "Product not found." });
      return;
    }
    response.status(200).json({ message: "Product updated." });
  } catch (error) {
    const duplicateMessage = duplicateProductMessage(error);
    if (duplicateMessage) {
      response.status(409).json({ message: duplicateMessage });
      return;
    }
    handleDatabaseError(response);
  }
};

export const deleteProduct: RequestHandler = async (request, response) => {
  const routeId = String(request.params.productId ?? "");
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const products = context.database.collection<InventoryProduct>("products");
    const session = context.client.startSession();
    let deletedProduct: InventoryProduct | null = null;
    try {
      await session.withTransaction(async () => {
        deletedProduct = await products.findOne({ productId: routeId }, { session });
        if (!deletedProduct) return;
        await products.deleteOne({ productId: routeId }, { session });
        await recordAuditLog(context.database, session, context.user, { action: "product.delete", entityId: routeId, details: { product: productAuditSnapshot(deletedProduct) } });
      });
    } finally {
      await session.endSession();
    }
    if (!deletedProduct) {
      response.status(404).json({ message: "Product not found." });
      return;
    }
    response.status(200).json({ message: "Product deleted." });
  } catch {
    handleDatabaseError(response);
  }
};

export const listOptions: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const options = await context.database.collection<InventoryOption>("inventoryOptions").find({}, { projection: { kind: 1, value: 1, _id: 0 } }).sort({ value: 1 }).toArray();
    response.status(200).json(options);
  } catch {
    handleDatabaseError(response);
  }
};

export const updateOption: RequestHandler = async (request, response) => {
  const { kind, oldValue, value } = request.body ?? {};
  if (!(Object.keys(defaultOptions) as string[]).includes(kind) || typeof oldValue !== "string" || typeof value !== "string" || value.trim().length < 1 || value.trim().length > 40) {
    response.status(400).json({ message: "Enter a valid option name." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const options = context.database.collection<InventoryOption>("inventoryOptions");
    const normalizedValue = value.trim().toLowerCase();
    const oldNormalizedValue = oldValue.trim().toLowerCase();
    const existing = await options.findOne({ kind: kind as OptionKind, normalizedValue: oldNormalizedValue });
    if (!existing) {
      response.status(404).json({ message: "Option not found." });
      return;
    }
    const duplicate = await options.findOne({ kind: kind as OptionKind, normalizedValue, _id: { $ne: existing._id } });
    if (duplicate) {
      response.status(409).json({ message: "That option already exists." });
      return;
    }
    await options.updateOne({ _id: existing._id }, { $set: { value: value.trim(), normalizedValue } });
    if (existing.value !== value.trim()) {
      await context.database.collection<InventoryProduct>("products").updateMany(
        { [kind as OptionKind]: existing.value },
        { $set: { [kind as OptionKind]: value.trim() } },
      );
    }
    response.status(200).json({ kind, value: value.trim() });
  } catch {
    handleDatabaseError(response);
  }
};

export const deleteOption: RequestHandler = async (request, response) => {
  const { kind, value } = request.body ?? {};
  if (!(Object.keys(defaultOptions) as string[]).includes(kind) || typeof value !== "string") {
    response.status(400).json({ message: "Enter a valid option." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const normalizedValue = value.trim().toLowerCase();
    const options = context.database.collection<InventoryOption>("inventoryOptions");
    const existing = await options.findOne({ kind: kind as OptionKind, normalizedValue });
    if (!existing) {
      response.status(404).json({ message: "Option not found." });
      return;
    }
    const inUse = await context.database.collection<InventoryProduct>("products").findOne({ [kind as OptionKind]: existing.value });
    if (inUse) {
      response.status(409).json({ message: "This option is used by a product. Edit or remove that product first." });
      return;
    }
    await options.deleteOne({ _id: existing._id });
    response.status(200).json({ message: "Option deleted." });
  } catch {
    handleDatabaseError(response);
  }
};

const requiredSalesColumns = ["storeid", "productid", "netquantity", "netsales"];
const maxSalesWorkbookBytes = 10 * 1024 * 1024;
const maxSalesRows = 5000;

function saleCellValue(value: unknown): SaleReportValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part && typeof part === "object" && "text" in part ? String(part.text) : "").join("");
    }
    if ("result" in value) return saleCellValue(value.result);
  }
  return null;
}

function saleNumber(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseSingleReportDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d{1,2})\s+([a-z]{3,9})\s+(\d{4})$/i);
  if (!match) return null;
  const monthIndex = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(match[2].slice(0, 3).toLowerCase());
  const day = Number(match[1]);
  const year = Number(match[3]);
  if (monthIndex < 0) return null;
  const date = new Date(Date.UTC(year, monthIndex, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== monthIndex || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

export function parseSingleWorkbookDateRange(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const [start, end, ...extra] = value.split(" - ");
  if (!start || !end || extra.length || start.trim() !== end.trim()) return null;
  return parseSingleReportDate(start);
}

export function salesDuplicateKey(storeId: string, productId: string, saleDateKey: string) {
  return `${storeId}\u0000${productId}\u0000${saleDateKey}`;
}

export function findDuplicateSales<T extends { storeId: string; productId: string; saleDateKey: string }>(rows: T[], importedKeys: Set<string>) {
  const seen = new Set(importedKeys);
  return rows.filter((row) => {
    const key = salesDuplicateKey(row.storeId, row.productId, row.saleDateKey);
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
}

export function zonedDateAt(dateKey: string, timeZone: string, hour: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const targetUtc = Date.UTC(year, month - 1, day, hour);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(targetUtc));
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const localAsUtc = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute), Number(values.second));
  return new Date(targetUtc - (localAsUtc - targetUtc));
}

export function isSaleDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function nextSaleDateKey(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function dateKeyInTimeZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function parseSalesDateWindow(dateStartValue: unknown, dateEndValue: unknown, timeZoneValue: unknown) {
  if (typeof dateStartValue !== "string" || typeof dateEndValue !== "string" || typeof timeZoneValue !== "string" || !isSaleDateKey(dateStartValue) || !isSaleDateKey(dateEndValue) || dateEndValue < dateStartValue) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timeZoneValue }).format();
  } catch {
    return null;
  }
  return {
    dateStart: dateStartValue,
    dateEnd: dateEndValue,
    start: zonedDateAt(dateStartValue, timeZoneValue, 0),
    end: zonedDateAt(nextSaleDateKey(dateEndValue), timeZoneValue, 0),
    timeZone: timeZoneValue,
  };
}

export const listSalesImports: RequestHandler = async (request, response) => {
  const hasDateFilter = request.query.dateStart !== undefined || request.query.dateEnd !== undefined;
  const dateWindow = hasDateFilter ? parseSalesDateWindow(request.query.dateStart, request.query.dateEnd, request.query.timeZone) : null;
  if (hasDateFilter && !dateWindow) {
    response.status(400).json({ message: "Choose a valid import date range and time zone." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "account"]);
    if (!context) return;
    const sales = context.database.collection<InventorySale>("sales");
    const match: Filter<InventorySale> = {};
    if (context.user.role === "account") match.storeId = context.user.storeId;
    if (dateWindow) match.saleDate = { $gte: dateWindow.start, $lt: dateWindow.end };
    const summaries = await sales.aggregate<{
      _id: string;
      rowCount: number;
      totalQuantity: number;
      totalNetSales: number;
      storeIds: string[];
    }>([
      { $match: match },
      { $group: {
        _id: "$saleImportId",
        rowCount: { $sum: 1 },
        totalQuantity: { $sum: { $ifNull: ["$netQuantity", { $ifNull: ["$quantity", 0] }] } },
        totalNetSales: { $sum: "$netSales" },
        storeIds: { $addToSet: "$storeId" },
      } },
    ]).toArray();
    const importIds = summaries.map((summary) => summary._id);
    if (!importIds.length) {
      response.status(200).json([]);
      return;
    }
    const summaryById = new Map(summaries.map((summary) => [summary._id, summary]));
    const [batches, storeSets] = await Promise.all([
      context.database.collection<SalesImportBatch>("salesImports")
        .find({ saleImportId: { $in: importIds } })
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray(),
      sales.aggregate<{ _id: string; storeIds: string[] }>([
        { $match: { saleImportId: { $in: importIds } } },
        { $group: { _id: "$saleImportId", storeIds: { $addToSet: "$storeId" } } },
      ]).toArray(),
    ]);
    const storesByImport = new Map(storeSets.map((item) => [item._id, item.storeIds]));
    response.status(200).json(batches.map((batch) => {
      const summary = summaryById.get(batch.saleImportId)!;
      return {
        ...batch,
        rowCount: summary.rowCount,
        totalQuantity: summary.totalQuantity,
        totalNetSales: summary.totalNetSales,
        ...(context.user.role === "account" ? { canDelete: storesByImport.get(batch.saleImportId)?.length === 1 } : {}),
      };
    }));
  } catch {
    handleDatabaseError(response);
  }
};

export const deleteSalesImport: RequestHandler = async (request, response) => {
  const saleImportId = request.params.saleImportId;
  if (typeof saleImportId !== "string" || !/^SLI-\d{4}-[A-F0-9]{12}$/.test(saleImportId)) {
    response.status(400).json({ message: "Choose a valid sales import." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "account"]);
    if (!context) return;
    const imports = context.database.collection<SalesImportBatch>("salesImports");
    const sales = context.database.collection<InventorySale>("sales");
    const stores = context.database.collection<InventoryStore>("stores");
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        const batch = await imports.findOne({ saleImportId }, { session });
        if (!batch) throw new SalesImportNotFoundError();
        const importedRows = await sales.find({ saleImportId }, { session, projection: { storeId: 1 } }).toArray();
        if (context.user.role === "account" && importedRows.some((row) => row.storeId !== context.user.storeId)) throw new SalesImportAccessError();
        const storeIds = [...new Set(importedRows.map((row) => row.storeId))].sort();
        for (const storeId of storeIds) {
          await stores.updateOne({ storeId }, { $inc: { stockRevision: 1 } }, { session });
        }
        await sales.deleteMany({ saleImportId }, { session });
        const result = await imports.deleteOne({ saleImportId }, { session });
        if (!result.deletedCount) throw new SalesImportNotFoundError();
      });
      response.status(200).json({ message: "Sales import and its rows deleted." });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof SalesImportNotFoundError) {
      response.status(404).json({ message: "Sales import not found." });
      return;
    }
    if (error instanceof SalesImportAccessError) {
      response.status(403).json({ message: "This import includes sales from another warehouse and cannot be deleted by this account." });
      return;
    }
    handleDatabaseError(response);
  }
};

type SalesReportRow = {
  storeId: string;
  storeNumber: number;
  storeName: string;
  productId: string;
  productNumber: number;
  productName: string;
  category: string;
  netQuantity: number;
  totalWeightKg: number;
  totalNetSales: number;
  rowCount: number;
};

type DailySalesSummary = { date: string; netQuantity: number; totalNetSales: number; rowCount: number };

function queryValues(value: unknown): string[] {
  if (typeof value === "string") return [value];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export const listSalesReport: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, ["admin", "account", "co"]);
    if (!context) return;

    const storeIds = context.user.role === "account" || (context.user.role === "co" && !hasAllWarehouses(context.user)) ? [context.user.storeId!] : [...new Set(queryValues(request.query.storeId))];
    const categories = [...new Set(queryValues(request.query.category))];
    const timeZoneValue = request.query.timeZone;
    if (timeZoneValue !== undefined && typeof timeZoneValue !== "string") {
      response.status(400).json({ message: "Choose a valid sales report time zone." });
      return;
    }
    const timeZone = typeof timeZoneValue === "string" ? timeZoneValue : "UTC";
    try {
      new Intl.DateTimeFormat("en-US", { timeZone }).format();
    } catch {
      response.status(400).json({ message: "Choose a valid sales report time zone." });
      return;
    }
    const dateStarts = queryValues(request.query.dateStart);
    const dateEnds = queryValues(request.query.dateEnd);
    if (dateStarts.length !== dateEnds.length || dateStarts.length > 366) {
      response.status(400).json({ message: "Choose valid sales report filters." });
      return;
    }

    const dateRanges = dateStarts.map((startValue, index) => ({
      start: new Date(startValue),
      end: new Date(dateEnds[index]),
    }));
    if (dateRanges.some(({ start, end }) => !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end)) {
      response.status(400).json({ message: "Choose valid sales report filters." });
      return;
    }

    const match: Filter<InventorySale> = {};
    if (storeIds.length) match.storeId = { $in: storeIds };
    if (dateRanges.length) match.$or = dateRanges.map(({ start, end }) => ({ saleDate: { $gte: start, $lt: end } }));

    const sales = context.database.collection<InventorySale>("sales");
    const [rows, dates, dailySales, productCategories] = await Promise.all([
      sales.aggregate<SalesReportRow>([
        { $match: match },
        { $lookup: { from: "products", localField: "productId", foreignField: "productId", as: "product" } },
        { $set: { weightGrams: { $ifNull: ["$weightGrams", { $arrayElemAt: ["$product.weightGrams", 0] }] }, category: { $arrayElemAt: ["$product.category", 0] } } },
        ...(categories.length ? [{ $match: { category: { $in: categories } } }] : []),
        { $group: {
          _id: { storeId: "$storeId", productId: "$productId" },
          storeNumber: { $first: "$storeNumber" },
          storeName: { $first: "$storeName" },
          productNumber: { $first: "$productNumber" },
          productName: { $first: "$productName" },
          category: { $first: "$category" },
          netQuantity: { $sum: { $ifNull: ["$netQuantity", { $ifNull: ["$quantity", 0] }] } },
          totalWeightKg: { $sum: { $divide: [{ $multiply: [{ $ifNull: ["$netQuantity", { $ifNull: ["$quantity", 0] }] }, { $ifNull: ["$weightGrams", 0] }] }, 1000] } },
          totalNetSales: { $sum: "$netSales" },
          rowCount: { $sum: 1 },
        } },
        { $project: {
          _id: 0,
          storeId: "$_id.storeId",
          storeNumber: 1,
          storeName: 1,
          productId: "$_id.productId",
          productNumber: 1,
          productName: 1,
          category: 1,
          netQuantity: 1,
          totalWeightKg: 1,
          totalNetSales: 1,
          rowCount: 1,
        } },
        { $sort: { storeName: 1, productName: 1 } },
      ]).toArray(),
      sales.distinct("saleDate", match) as Promise<Date[]>,
      sales.aggregate<DailySalesSummary>([
        { $match: match },
        { $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$saleDate", timezone: timeZone } },
          netQuantity: { $sum: { $ifNull: ["$netQuantity", { $ifNull: ["$quantity", 0] }] } },
          totalNetSales: { $sum: "$netSales" },
          rowCount: { $sum: 1 },
        } },
        { $project: { _id: 0, date: "$_id", netQuantity: 1, totalNetSales: 1, rowCount: 1 } },
        { $sort: { date: 1 } },
      ]).toArray(),
      context.database.collection<InventoryProduct>("products").distinct("category") as Promise<string[]>,
    ]);
    response.status(200).json({ rows, dates: dates.map((date) => date.toISOString()), dailySales, categories: productCategories.sort() });
  } catch {
    handleDatabaseError(response);
  }
};

export const importSalesWorkbook: RequestHandler = async (request, response) => {
  const dateStartValue = request.query.dateStart;
  const dateEndValue = request.query.dateEnd;
  const timeZoneValue = request.query.timeZone;
  const dateWindow = parseSalesDateWindow(dateStartValue, dateEndValue, timeZoneValue);
  const fileNameValue = request.query.fileName;
  const skipUnmatched = request.query.skipUnmatched === "true";
  if (!dateWindow || !Buffer.isBuffer(request.body) || request.body.length === 0 || request.body.length > maxSalesWorkbookBytes) {
    response.status(400).json({ message: "Choose a valid date range and an Excel file under 10 MB." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "account"]);
    if (!context) return;
    const workbook = new ExcelJS.Workbook();
    try {
      const workbookBytes = Buffer.from(request.body) as unknown as Parameters<typeof workbook.xlsx.load>[0];
      await workbook.xlsx.load(workbookBytes);
    } catch {
      response.status(400).json({ message: "The uploaded file is not a readable .xlsx workbook." });
      return;
    }
    const worksheet = workbook.worksheets[0];
    if (!worksheet || worksheet.rowCount < 3) {
      response.status(400).json({ message: "The workbook must contain a date range, header row, and at least one sales row." });
      return;
    }
    if (worksheet.rowCount > maxSalesRows + 2) {
      response.status(413).json({ message: `The workbook exceeds the ${maxSalesRows.toLocaleString()}-row import limit.` });
      return;
    }
    let workbookDateRange: unknown = null;
    const dateInfoRow = worksheet.getRow(1);
    for (let column = 1; column < worksheet.columnCount; column += 1) {
      const label = saleCellValue(dateInfoRow.getCell(column).value);
      if (typeof label === "string" && label.trim().toLowerCase() === "date range") {
        workbookDateRange = saleCellValue(dateInfoRow.getCell(column + 1).value);
        break;
      }
    }
    const saleDateKey = parseSingleWorkbookDateRange(workbookDateRange);
    if (!saleDateKey) {
      response.status(422).json({ message: "The workbook must contain a single-day Date Range, for example 26 Aug 2026 - 26 Aug 2026." });
      return;
    }
    if (saleDateKey < dateWindow.dateStart || saleDateKey > dateWindow.dateEnd) {
      response.status(422).json({
        message: `Workbook date ${saleDateKey} is outside the selected range ${dateWindow.dateStart} to ${dateWindow.dateEnd}. Include the workbook date in the range and try again.`,
      });
      return;
    }
    const columns = new Map<string, { header: string; index: number }>();
    const headerRow = worksheet.getRow(2);
    for (let column = 1; column <= worksheet.columnCount; column += 1) {
      const rawHeader = saleCellValue(headerRow.getCell(column).value);
      if (typeof rawHeader !== "string" || !rawHeader.trim()) continue;
      const normalizedHeader = rawHeader.trim().toLowerCase();
      if (columns.has(normalizedHeader)) {
        response.status(400).json({ message: `The workbook contains a duplicate column: ${rawHeader.trim()}.` });
        return;
      }
      columns.set(normalizedHeader, { header: rawHeader.trim(), index: column });
    }
    const missingColumns = requiredSalesColumns.filter((column) => !columns.has(column));
    if (missingColumns.length) {
      response.status(400).json({ message: `Missing required columns: ${missingColumns.join(", ")}.` });
      return;
    }

    const errors: string[] = [];
    const parsedRows: { rowNumber: number; storeNumber: number; productNumber: number; netQuantity: number; netSales: number; reportRow: Record<string, SaleReportValue> }[] = [];
    const column = (name: string) => columns.get(name)!.index;
    for (let rowNumber = 3; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      const reportRow = Object.fromEntries([...columns.values()].map(({ header, index }) => [header, saleCellValue(row.getCell(index).value)]));
      if (Object.values(reportRow).every((value) => value === null || value === "")) continue;
      const rawStoreNumber = saleNumber(row.getCell(column("storeid")).value);
      const rawProductNumber = saleNumber(row.getCell(column("productid")).value);
      const netQuantity = saleNumber(row.getCell(column("netquantity")).value);
      const netSales = saleNumber(row.getCell(column("netsales")).value);
      if (rawStoreNumber === null || !Number.isSafeInteger(rawStoreNumber) || rawStoreNumber < 1) errors.push(`Row ${rowNumber}: storeID must be a positive whole number.`);
      if (rawProductNumber === null || !Number.isSafeInteger(rawProductNumber) || rawProductNumber < 1) errors.push(`Row ${rowNumber}: productID must be a positive whole number.`);
      if (netQuantity === null) errors.push(`Row ${rowNumber}: netQuantity must be a valid number.`);
      if (netSales === null) errors.push(`Row ${rowNumber}: netSales must be a valid number.`);
      if (rawStoreNumber !== null && Number.isSafeInteger(rawStoreNumber) && rawStoreNumber > 0 && rawProductNumber !== null && Number.isSafeInteger(rawProductNumber) && rawProductNumber > 0 && netQuantity !== null && netSales !== null) {
        parsedRows.push({ rowNumber, storeNumber: rawStoreNumber, productNumber: rawProductNumber, netQuantity, netSales, reportRow });
      }
      if (errors.length >= 100) break;
    }
    if (errors.length) {
      response.status(422).json({ message: "Fix the workbook rows and upload it again.", errors });
      return;
    }
    if (!parsedRows.length) {
      response.status(400).json({ message: "The workbook does not contain any sales rows." });
      return;
    }

    const storeNumbers = [...new Set(parsedRows.map((row) => row.storeNumber))];
    const productNumbers = [...new Set(parsedRows.map((row) => row.productNumber))];
    const [stores, products] = await Promise.all([
      context.database.collection<InventoryStore>("stores").find({ storeNumber: { $in: storeNumbers } }).toArray(),
      context.database.collection<InventoryProduct>("products").find({ productNumber: { $in: productNumbers } }).toArray(),
    ]);
    const storesByNumber = new Map(stores.map((store) => [store.storeNumber!, store]));
    const productsByNumber = new Map(products.map((product) => [product.productNumber!, product]));
    const salesErrors: string[] = [];
    for (const row of parsedRows) {
      if (!storesByNumber.has(row.storeNumber)) salesErrors.push(`Row ${row.rowNumber}: storeID ${row.storeNumber} was not found.`);
      if (!productsByNumber.has(row.productNumber)) salesErrors.push(`Row ${row.rowNumber}: productID ${row.productNumber} was not found.`);
      if (salesErrors.length >= 100) break;
    }
    if (salesErrors.length && !skipUnmatched) {
      response.status(422).json({ message: "Some report IDs do not match saved Store / Warehouse pain leb id or Product pain leb id values.", errors: salesErrors, canSkipUnmatched: true });
      return;
    }
    const importRows = parsedRows.filter((row) => storesByNumber.has(row.storeNumber) && productsByNumber.has(row.productNumber));
    if (!importRows.length) {
      response.status(422).json({ message: "None of the sales rows match saved stores and products.", errors: salesErrors });
      return;
    }
    const skippedRowCount = parsedRows.length - importRows.length;

    const saleDate = zonedDateAt(saleDateKey, dateWindow.timeZone, 12);
    const saleImportId = `SLI-${new Date().getUTCFullYear()}-${randomBytes(6).toString("hex").toUpperCase()}`;
    const fileName = typeof fileNameValue === "string" ? fileNameValue.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 160) : "sales.xlsx";
    const batch: SalesImportBatch = {
      saleImportId,
      importKey: saleImportId,
      fileName: fileName || "sales.xlsx",
      saleDate,
      saleDateKey,
      importedBy: context.user.userId,
      rowCount: importRows.length,
      totalQuantity: importRows.reduce((total, row) => total + row.netQuantity, 0),
      totalNetSales: importRows.reduce((total, row) => total + row.netSales, 0),
      createdAt: new Date(),
    };
    const sales: InventorySale[] = importRows.map((row) => {
      const store = storesByNumber.get(row.storeNumber)!;
      const product = productsByNumber.get(row.productNumber)!;
      return {
        saleImportId,
        saleDateKey,
        rowNumber: row.rowNumber,
        saleDate,
        storeId: store.storeId,
        storeNumber: row.storeNumber,
        storeName: store.name,
        productId: product.productId,
        productNumber: row.productNumber,
        productName: product.name,
        weightGrams: product.weightGrams,
        netQuantity: row.netQuantity,
        netSales: row.netSales,
        reportRow: row.reportRow,
      };
    });
    if (context.user.role === "account" && sales.some((sale) => sale.storeId !== context.user.storeId)) {
      response.status(403).json({ message: "Your account can import sales only for its assigned warehouse." });
      return;
    }
    const existingSales = await context.database.collection<InventorySale>("sales").find({
      storeId: { $in: [...new Set(sales.map((sale) => sale.storeId))] },
      productId: { $in: [...new Set(sales.map((sale) => sale.productId))] },
      saleDate: { $gte: dateWindow.start, $lt: dateWindow.end },
    }, { projection: { storeId: 1, productId: 1, saleDate: 1, saleDateKey: 1 } }).toArray();
    const importedKeys = new Set(existingSales.map((sale) => salesDuplicateKey(
      sale.storeId,
      sale.productId,
      sale.saleDateKey ?? dateKeyInTimeZone(sale.saleDate, dateWindow.timeZone),
    )));
    const duplicateRows = findDuplicateSales(sales.map(({ storeId, productId, saleDateKey: rowDateKey, rowNumber, productNumber }) => ({ storeId, productId, saleDateKey: rowDateKey!, rowNumber, productNumber })), importedKeys);
    if (duplicateRows.length) {
      response.status(409).json({
        message: "Some products already have sales for this store and date.",
        errors: duplicateRows.map((row) => `Row ${row.rowNumber}: productID ${row.productNumber} was already imported for this store and date.`),
      });
      return;
    }
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        await context.database.collection<SalesImportBatch>("salesImports").insertOne(batch, { session });
        await context.database.collection<InventorySale>("sales").insertMany(sales, { session });
      });
      response.status(201).json({ ...batch, skippedRowCount });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      response.status(409).json({ message: "A sale already exists for this store, product, and calendar date." });
      return;
    }
    handleDatabaseError(response);
  }
};

export const summarizeStoreTransfers: RequestHandler = async (request, response) => {
  const dateStartValue = request.query.dateStart;
  const dateEndValue = request.query.dateEnd;
  if (typeof dateStartValue !== "string" || typeof dateEndValue !== "string") {
    response.status(400).json({ message: "Choose a valid transfer date range." });
    return;
  }
  const dateStart = new Date(dateStartValue);
  const dateEnd = new Date(dateEndValue);
  if (!Number.isFinite(dateStart.getTime()) || !Number.isFinite(dateEnd.getTime()) || dateStart >= dateEnd) {
    response.status(400).json({ message: "Choose a valid transfer date range." });
    return;
  }
  try {
    const context = await authorize(request, response, ["store"]);
    if (!context) return;
    const storeId = context.user.storeId;
    const transfers = context.database.collection<InventoryTransfer>("stockTransfers");
    const summarize = (direction: "inbound" | "outbound") => transfers.aggregate<{
      _id: null;
      transferCount: number;
      totalQuantity: number;
      totalWeightKg: number;
    }>([
      { $match: transferSummaryMatch(storeId, direction, dateStart, dateEnd) },
      { $group: {
        _id: null,
        transferCount: { $sum: 1 },
        totalQuantity: { $sum: { $ifNull: ["$totalQuantity", 0] } },
        totalWeightKg: { $sum: { $ifNull: ["$totalWeightKg", 0] } },
      } },
    ]).next().then((result) => result ?? { _id: null, transferCount: 0, totalQuantity: 0, totalWeightKg: 0 });
    const [inbound, outbound] = await Promise.all([summarize("inbound"), summarize("outbound")]);
    response.status(200).json({ inbound, outbound });
  } catch {
    handleDatabaseError(response);
  }
};

export const listStockTransfers: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const storeId = context.user.storeId;
    const filter = context.user.role === "store_admin" ? { fromStoreId: storeId }
      : context.user.role === "store" ? { $or: [{ fromStoreId: storeId }, { toStoreId: storeId }] }
      : {};
    const transfers = await context.database.collection<InventoryTransfer>("stockTransfers").find(filter).sort({ transferDate: -1, createdAt: -1 }).toArray();
    response.status(200).json(transfers);
  } catch {
    handleDatabaseError(response);
  }
};

export const createStockTransfer: RequestHandler = async (request, response) => {
  if (!validTransferSubmission(request.body)) {
    response.status(400).json({ message: "Enter valid transfer details and at least one product row." });
    return;
  }
  const body = request.body;
  if (body.fromStoreId === body.toStoreId || new Set(body.items.map((item) => item.productId)).size !== body.items.length) {
    response.status(400).json({ message: "Choose different locations and unique products." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin"]);
    if (!context) return;
    if (context.user.role === "store_admin" && body.fromStoreId !== context.user.storeId) {
      response.status(403).json({ message: "Transfers must leave your assigned warehouse." });
      return;
    }
    const stores = context.database.collection<InventoryStore>("stores");
    const [fromStore, toStore] = await Promise.all([
      stores.findOne({ storeId: body.fromStoreId }),
      stores.findOne({ storeId: body.toStoreId }),
    ]);
    if (!fromStore || !toStore) {
      response.status(400).json({ message: "Select existing stores or warehouses for both locations." });
      return;
    }
    const productById = new Map((await context.database.collection<InventoryProduct>("products").find({
      productId: { $in: body.items.map((item) => item.productId) },
      addToTemplate: true,
    }).toArray()).map((product) => [product.productId, product]));
    if (productById.size !== body.items.length) {
      response.status(400).json({ message: "One or more selected products are unavailable or not enabled for templates." });
      return;
    }
    const items = buildInventoryLines(body.items, productById);
    if (!items.length) {
      response.status(400).json({ message: "Enter cartons or extra quantity for at least one product." });
      return;
    }
    const transfer: InventoryTransfer = {
      transferId: transferId(),
      fromStoreId: fromStore.storeId,
      fromStoreName: fromStore.name,
      toStoreId: toStore.storeId,
      toStoreName: toStore.name,
      transferDate: new Date(body.transferDate),
      challanNumber: body.challanNumber.trim(),
      items,
      totalQuantity: items.reduce((total, item) => total + item.totalQuantity, 0),
      totalWeightKg: items.reduce((total, item) => total + item.totalWeightKg, 0),
      createdAt: new Date(),
    };
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        for (const lockedStoreId of [fromStore.storeId, toStore.storeId].sort()) {
          const lockResult = await stores.updateOne({ storeId: lockedStoreId }, { $inc: { stockRevision: 1 } }, { session });
          if (!lockResult.matchedCount) throw new StockValidationError("A selected location no longer exists.");
        }
        const fromStock = await getStoreStock(context.database, fromStore.storeId, session);
        const toStock = await getStoreStock(context.database, toStore.storeId, session);
        if ((fromStock.latestClosingDate && transfer.transferDate <= fromStock.latestClosingDate) || (toStock.latestClosingDate && transfer.transferDate <= toStock.latestClosingDate)) {
          throw new StockValidationError("Transfer date must be after the latest closing stock date for both locations.");
        }
        if ([fromStock.latestMovementDate, toStock.latestMovementDate].some((latestDate) => latestDate && transfer.transferDate < latestDate)) {
          throw new StockValidationError("Transfer date cannot be before a saved stock movement at either location.");
        }
        const insufficientItems = insufficientStockItems(items, fromStock.stockByProduct);
        if (requiresLowStockConfirmation(items, fromStock.stockByProduct, body.confirmLowStock === true)) {
          const details = insufficientItems.map((item) => `${item.name}: available ${fromStock.stockByProduct.get(item.productId) ?? 0}, requested ${item.totalQuantity}`).join("; ");
          throw new LowStockConfirmationRequiredError(`Low stock transfer: ${details}.`);
        }
        await context.database.collection<InventoryTransfer>("stockTransfers").insertOne(transfer, { session });
        await recordAuditLog(context.database, session, context.user, { action: "stock_transfer.create", entityId: transfer.transferId, details: { fromStoreId: transfer.fromStoreId, toStoreId: transfer.toStoreId, challanNumber: transfer.challanNumber, totalQuantity: transfer.totalQuantity, totalWeightKg: transfer.totalWeightKg } });
      });
      response.status(201).json(transfer);
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof LowStockConfirmationRequiredError) {
      response.status(409).json({ code: "LOW_STOCK_CONFIRMATION_REQUIRED", message: error.message });
      return;
    }
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    handleDatabaseError(response);
  }
};

export const updateStockTransfer: RequestHandler = async (request, response) => {
  const requestedTransferId = request.params.transferId;
  if (typeof requestedTransferId !== "string" || !validTransferSubmission(request.body)) {
    response.status(400).json({ message: "Enter valid transfer details and at least one product row." });
    return;
  }
  const body = request.body;
  if (body.fromStoreId === body.toStoreId || new Set(body.items.map((item) => item.productId)).size !== body.items.length) {
    response.status(400).json({ message: "Choose different locations and unique products." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin"]);
    if (!context) return;
    if (context.user.role === "store_admin" && body.fromStoreId !== context.user.storeId) {
      response.status(403).json({ message: "Transfers must leave your assigned warehouse." });
      return;
    }
    const stores = context.database.collection<InventoryStore>("stores");
    const [fromStore, toStore] = await Promise.all([
      stores.findOne({ storeId: body.fromStoreId }),
      stores.findOne({ storeId: body.toStoreId }),
    ]);
    if (!fromStore || !toStore) {
      response.status(400).json({ message: "Select existing stores or warehouses for both locations." });
      return;
    }
    const productById = new Map((await context.database.collection<InventoryProduct>("products").find({
      productId: { $in: body.items.map((item) => item.productId) },
      addToTemplate: true,
    }).toArray()).map((product) => [product.productId, product]));
    if (productById.size !== body.items.length) {
      response.status(400).json({ message: "One or more selected products are unavailable or not enabled for templates." });
      return;
    }
    const items = buildInventoryLines(body.items, productById);
    if (!items.length) {
      response.status(400).json({ message: "Enter cartons or extra quantity for at least one product." });
      return;
    }

    const collection = context.database.collection<InventoryTransfer>("stockTransfers");
    const session = context.client.startSession();
    let updatedTransfer: InventoryTransfer | null = null;
    try {
      await session.withTransaction(async () => {
        const existing = await collection.findOne({ transferId: requestedTransferId }, { session });
        if (!existing) throw new TransferNotFoundError();
        if (context.user.role === "store_admin" && existing.fromStoreId !== context.user.storeId) throw new AccessDeniedError();
        const lockedStoreIds = [...new Set([existing.fromStoreId, existing.toStoreId, fromStore.storeId, toStore.storeId])].sort();
        for (const lockedStoreId of lockedStoreIds) {
          const lockResult = await stores.updateOne({ storeId: lockedStoreId }, { $inc: { stockRevision: 1 } }, { session });
          if (!lockResult.matchedCount) throw new StockValidationError("A selected location no longer exists.");
        }

        const stockByStore = new Map<string, Awaited<ReturnType<typeof getStoreStock>>>();
        for (const storeId of new Set([existing.fromStoreId, existing.toStoreId, fromStore.storeId, toStore.storeId])) {
          stockByStore.set(storeId, await getStoreStock(context.database, storeId, session, undefined, requestedTransferId));
        }
        const oldFromStock = stockByStore.get(existing.fromStoreId)!;
        const oldToStock = stockByStore.get(existing.toStoreId)!;
        const fromStock = stockByStore.get(fromStore.storeId)!;
        const toStock = stockByStore.get(toStore.storeId)!;
        if (transferIncludedInClosing(existing.transferDate, oldFromStock.latestClosingDate) || transferIncludedInClosing(existing.transferDate, oldToStock.latestClosingDate)) {
          throw new StockValidationError("This transfer is included in a confirmed closing stock and can no longer be edited.");
        }
        const transferDate = new Date(body.transferDate);
        if (transferIncludedInClosing(transferDate, fromStock.latestClosingDate) || transferIncludedInClosing(transferDate, toStock.latestClosingDate)) {
          throw new StockValidationError("Transfer date must be after the latest closing stock date for both locations.");
        }
        if ([fromStock.latestMovementDate, toStock.latestMovementDate].some((latestDate) => latestDate && transferDate < latestDate)) {
          throw new StockValidationError("Transfer date cannot be before a saved stock movement at either location.");
        }
        if ([oldFromStock.latestMovementDate, oldToStock.latestMovementDate].some((latestDate) => latestDate && existing.transferDate < latestDate)) {
          throw new StockValidationError("This transfer cannot be edited because a later stock movement already exists.");
        }
        const insufficientItems = insufficientStockItems(items, fromStock.stockByProduct);
        if (requiresLowStockConfirmation(items, fromStock.stockByProduct, body.confirmLowStock === true)) {
          const details = insufficientItems.map((item) => `${item.name}: available ${fromStock.stockByProduct.get(item.productId) ?? 0}, requested ${item.totalQuantity}`).join("; ");
          throw new LowStockConfirmationRequiredError(`Low stock transfer: ${details}.`);
        }

        updatedTransfer = {
          ...existing,
          fromStoreId: fromStore.storeId,
          fromStoreName: fromStore.name,
          toStoreId: toStore.storeId,
          toStoreName: toStore.name,
          transferDate,
          challanNumber: body.challanNumber.trim(),
          items,
          totalQuantity: items.reduce((total, item) => total + item.totalQuantity, 0),
          totalWeightKg: items.reduce((total, item) => total + item.totalWeightKg, 0),
        };
        const result = await collection.replaceOne({ transferId: requestedTransferId }, updatedTransfer, { session });
        if (!result.matchedCount) throw new TransferNotFoundError();
        await recordAuditLog(context.database, session, context.user, { action: "stock_transfer.update", entityId: requestedTransferId, details: { fromStoreId: updatedTransfer.fromStoreId, toStoreId: updatedTransfer.toStoreId, challanNumber: updatedTransfer.challanNumber, totalQuantity: updatedTransfer.totalQuantity, totalWeightKg: updatedTransfer.totalWeightKg } });
      });
      response.status(200).json(updatedTransfer);
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof TransferNotFoundError) {
      response.status(404).json({ message: "Stock transfer not found." });
      return;
    }
    if (error instanceof AccessDeniedError) {
      response.status(403).json({ message: "This transfer is outside your assigned warehouse." });
      return;
    }
    if (error instanceof LowStockConfirmationRequiredError) {
      response.status(409).json({ code: "LOW_STOCK_CONFIRMATION_REQUIRED", message: error.message });
      return;
    }
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    handleDatabaseError(response);
  }
};

export const deleteStockTransfer: RequestHandler = async (request, response) => {
  const requestedTransferId = request.params.transferId;
  if (typeof requestedTransferId !== "string") {
    response.status(400).json({ message: "Choose a valid stock transfer." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin"]);
    if (!context) return;
    const stores = context.database.collection<InventoryStore>("stores");
    const transfers = context.database.collection<InventoryTransfer>("stockTransfers");
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        const existing = await transfers.findOne({ transferId: requestedTransferId }, { session });
        if (!existing) throw new TransferNotFoundError();
        if (context.user.role === "store_admin" && existing.fromStoreId !== context.user.storeId) throw new AccessDeniedError();
        for (const storeId of [...new Set([existing.fromStoreId, existing.toStoreId])].sort()) {
          const lockResult = await stores.updateOne({ storeId }, { $inc: { stockRevision: 1 } }, { session });
          if (!lockResult.matchedCount) throw new StockValidationError("A selected location no longer exists.");
        }
        const [fromStock, toStock] = await Promise.all([
          getStoreStock(context.database, existing.fromStoreId, session, undefined, requestedTransferId),
          getStoreStock(context.database, existing.toStoreId, session, undefined, requestedTransferId),
        ]);
        if (transferIncludedInClosing(existing.transferDate, fromStock.latestClosingDate) || transferIncludedInClosing(existing.transferDate, toStock.latestClosingDate)) {
          throw new StockValidationError("This transfer is included in a confirmed closing stock and can no longer be deleted.");
        }
        const result = await transfers.deleteOne({ transferId: requestedTransferId }, { session });
        if (!result.deletedCount) throw new TransferNotFoundError();
        await context.database.collection<TransferImage>("transferImages").deleteMany({ transferId: requestedTransferId }, { session });
        await recordAuditLog(context.database, session, context.user, { action: "stock_transfer.delete", entityId: requestedTransferId, details: { fromStoreId: existing.fromStoreId, toStoreId: existing.toStoreId, challanNumber: existing.challanNumber, totalQuantity: existing.totalQuantity, totalWeightKg: existing.totalWeightKg } });
      });
      response.status(200).json({ message: "Stock transfer deleted." });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof TransferNotFoundError) {
      response.status(404).json({ message: "Stock transfer not found." });
      return;
    }
    if (error instanceof AccessDeniedError) {
      response.status(403).json({ message: "This transfer is outside your assigned warehouse." });
      return;
    }
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    handleDatabaseError(response);
  }
};

export const listTransferImages: RequestHandler = async (request, response) => {
  const requestedTransferId = request.params.transferId;
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const transfer = await context.database.collection<InventoryTransfer>("stockTransfers").findOne({ transferId: requestedTransferId }, { projection: { _id: 0, fromStoreId: 1, toStoreId: 1 } });
    if (!transfer) {
      response.status(404).json({ message: "Stock transfer not found." });
      return;
    }
    if (!canViewTransfer(context.user, transfer)) {
      response.status(403).json({ message: "This transfer is outside your assigned warehouse." });
      return;
    }
    const images = await context.database.collection<TransferImage>("transferImages").find({ transferId: requestedTransferId }, { projection: { _id: 0, data: 0 } }).sort({ createdAt: 1 }).toArray();
    response.status(200).json(images);
  } catch {
    handleDatabaseError(response);
  }
};

export const uploadTransferImage: RequestHandler = async (request, response) => {
  const requestedTransferId = request.params.transferId;
  const fileNameValue = request.query.fileName;
  const fileName = typeof fileNameValue === "string" ? fileNameValue.trim().slice(0, 255) : "";
  const mimeType = (request.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (typeof requestedTransferId !== "string" || !fileName || !mimeType.startsWith("image/") || !Buffer.isBuffer(request.body) || request.body.length === 0) {
    response.status(400).json({ message: "Choose a valid image file." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin"]);
    if (!context) return;
    const transfer = await context.database.collection<InventoryTransfer>("stockTransfers").findOne({ transferId: requestedTransferId }, { projection: { _id: 0, fromStoreId: 1 } });
    if (!transfer) {
      response.status(404).json({ message: "Stock transfer not found." });
      return;
    }
    if (!canChangeTransfer(context.user, transfer)) {
      response.status(403).json({ message: "This transfer is outside your assigned warehouse." });
      return;
    }
    const summary: TransferImageSummary = { imageId: imageId(), transferId: requestedTransferId, fileName, mimeType, size: request.body.length, createdAt: new Date() };
    await context.database.collection<TransferImage>("transferImages").insertOne({ ...summary, data: new Binary(request.body) });
    response.status(201).json(summary);
  } catch {
    handleDatabaseError(response);
  }
};

export const getTransferImage: RequestHandler = async (request, response) => {
  const requestedTransferId = request.params.transferId;
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const transfer = await context.database.collection<InventoryTransfer>("stockTransfers").findOne({ transferId: requestedTransferId }, { projection: { _id: 0, fromStoreId: 1, toStoreId: 1 } });
    if (!transfer) {
      response.status(404).json({ message: "Stock transfer not found." });
      return;
    }
    if (!canViewTransfer(context.user, transfer)) {
      response.status(403).json({ message: "This transfer is outside your assigned warehouse." });
      return;
    }
    const image = await context.database.collection<TransferImage>("transferImages").findOne({ transferId: requestedTransferId, imageId: request.params.imageId });
    if (!image) {
      response.status(404).json({ message: "Image not found." });
      return;
    }
    response.setHeader("Content-Type", image.mimeType);
    response.setHeader("Cache-Control", "private, max-age=3600");
    response.status(200).send(Buffer.from(image.data.buffer).subarray(0, image.data.length()));
  } catch {
    handleDatabaseError(response);
  }
};

export const deleteTransferImage: RequestHandler = async (request, response) => {
  const requestedTransferId = request.params.transferId;
  try {
    const context = await authorize(request, response, ["admin", "store_admin"]);
    if (!context) return;
    const transfer = await context.database.collection<InventoryTransfer>("stockTransfers").findOne({ transferId: requestedTransferId }, { projection: { _id: 0, fromStoreId: 1 } });
    if (!transfer) {
      response.status(404).json({ message: "Stock transfer not found." });
      return;
    }
    if (!canChangeTransfer(context.user, transfer)) {
      response.status(403).json({ message: "This transfer is outside your assigned warehouse." });
      return;
    }
    const result = await context.database.collection<TransferImage>("transferImages").deleteOne({ transferId: requestedTransferId, imageId: request.params.imageId });
    if (!result.deletedCount) {
      response.status(404).json({ message: "Image not found." });
      return;
    }
    response.status(200).json({ message: "Image deleted." });
  } catch {
    handleDatabaseError(response);
  }
};

function canAccessClosingStock(user: { role: string; storeId?: string }, closing: Pick<InventoryClosingStock, "storeId">) {
  return user.role === "admin" || closing.storeId === user.storeId;
}

export const listClosingStockImages: RequestHandler = async (request, response) => {
  const closingStockId = request.params.closingStockId;
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const closing = await context.database.collection<InventoryClosingStock>("closingStocks").findOne({ closingStockId }, { projection: { _id: 0, storeId: 1 } });
    if (!closing) {
      response.status(404).json({ message: "Closing stock record not found." });
      return;
    }
    if (!canAccessClosingStock(context.user, closing)) {
      response.status(403).json({ message: "This closing stock is outside your assigned warehouse." });
      return;
    }
    const images = await context.database.collection<ClosingStockImage>("closingStockImages").find({ closingStockId }, { projection: { _id: 0, data: 0 } }).sort({ createdAt: 1 }).toArray();
    response.status(200).json(images);
  } catch {
    handleDatabaseError(response);
  }
};

export const uploadClosingStockImage: RequestHandler = async (request, response) => {
  const closingStockId = request.params.closingStockId;
  const fileNameValue = request.query.fileName;
  const fileName = typeof fileNameValue === "string" ? fileNameValue.trim().slice(0, 255) : "";
  const mimeType = (request.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (typeof closingStockId !== "string" || !fileName || !mimeType.startsWith("image/") || !Buffer.isBuffer(request.body) || request.body.length === 0) {
    response.status(400).json({ message: "Choose a valid image file." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin"]);
    if (!context) return;
    const closing = await context.database.collection<InventoryClosingStock>("closingStocks").findOne({ closingStockId }, { projection: { _id: 0, storeId: 1 } });
    if (!closing) {
      response.status(404).json({ message: "Closing stock record not found." });
      return;
    }
    if (!canAccessClosingStock(context.user, closing)) {
      response.status(403).json({ message: "This closing stock is outside your assigned warehouse." });
      return;
    }
    const summary: ClosingStockImageSummary = { imageId: imageId(), closingStockId, fileName, mimeType, size: request.body.length, createdAt: new Date() };
    await context.database.collection<ClosingStockImage>("closingStockImages").insertOne({ ...summary, data: new Binary(request.body) });
    response.status(201).json(summary);
  } catch {
    handleDatabaseError(response);
  }
};

export const getClosingStockImage: RequestHandler = async (request, response) => {
  const closingStockId = request.params.closingStockId;
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const closing = await context.database.collection<InventoryClosingStock>("closingStocks").findOne({ closingStockId }, { projection: { _id: 0, storeId: 1 } });
    if (!closing) {
      response.status(404).json({ message: "Closing stock record not found." });
      return;
    }
    if (!canAccessClosingStock(context.user, closing)) {
      response.status(403).json({ message: "This closing stock is outside your assigned warehouse." });
      return;
    }
    const image = await context.database.collection<ClosingStockImage>("closingStockImages").findOne({ closingStockId, imageId: request.params.imageId });
    if (!image) {
      response.status(404).json({ message: "Image not found." });
      return;
    }
    response.setHeader("Content-Type", image.mimeType);
    response.setHeader("Cache-Control", "private, max-age=3600");
    response.status(200).send(Buffer.from(image.data.buffer).subarray(0, image.data.length()));
  } catch {
    handleDatabaseError(response);
  }
};

export const deleteClosingStockImage: RequestHandler = async (request, response) => {
  const closingStockId = request.params.closingStockId;
  try {
    const context = await authorize(request, response, ["admin", "store_admin"]);
    if (!context) return;
    const closing = await context.database.collection<InventoryClosingStock>("closingStocks").findOne({ closingStockId }, { projection: { _id: 0, storeId: 1 } });
    if (!closing) {
      response.status(404).json({ message: "Closing stock record not found." });
      return;
    }
    if (!canAccessClosingStock(context.user, closing)) {
      response.status(403).json({ message: "This closing stock is outside your assigned warehouse." });
      return;
    }
    const result = await context.database.collection<ClosingStockImage>("closingStockImages").deleteOne({ closingStockId, imageId: request.params.imageId });
    if (!result.deletedCount) {
      response.status(404).json({ message: "Image not found." });
      return;
    }
    response.status(200).json({ message: "Image deleted." });
  } catch {
    handleDatabaseError(response);
  }
};

export const liveClosingStock: RequestHandler = async (request, response) => {
  const storeId = request.query.storeId;
  const asOfDateValue = request.query.asOfDate;
  const excludeTransferIdValue = request.query.excludeTransferId;
  if (typeof storeId !== "string" || !storeId.trim()) {
    response.status(400).json({ message: "Select a store or warehouse." });
    return;
  }
  if (asOfDateValue !== undefined && (typeof asOfDateValue !== "string" || !Number.isFinite(new Date(asOfDateValue).getTime()))) {
    response.status(400).json({ message: "Choose a valid stock date." });
    return;
  }
  if (excludeTransferIdValue !== undefined && (typeof excludeTransferIdValue !== "string" || !/^TRF-\d{4}-[A-F0-9]{12}$/.test(excludeTransferIdValue))) {
    response.status(400).json({ message: "Choose a valid stock transfer." });
    return;
  }
  const asOfDate = typeof asOfDateValue === "string" ? new Date(asOfDateValue) : undefined;
  const excludeTransferId = typeof excludeTransferIdValue === "string" ? excludeTransferIdValue : undefined;
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "co", "store"]);
    if (!context) return;
    if (context.user.role !== "admin" && !hasAllWarehouses(context.user) && storeId !== context.user.storeId) {
      response.status(403).json({ message: "Live stock is limited to your assigned warehouse." });
      return;
    }
    const store = await context.database.collection<InventoryStore>("stores").findOne({ storeId });
    if (!store) {
      response.status(404).json({ message: "Store or warehouse not found." });
      return;
    }
    if (excludeTransferId) {
      const transfer = await context.database.collection<InventoryTransfer>("stockTransfers").findOne({
        transferId: excludeTransferId,
        $or: [{ fromStoreId: storeId }, { toStoreId: storeId }],
      });
      if (!transfer) {
        response.status(404).json({ message: "Stock transfer not found for this store." });
        return;
      }
    }
    const { stockByProduct } = await getStoreStock(context.database, storeId, undefined, asOfDate, excludeTransferId);
    const products = await context.database.collection<InventoryProduct>("products").find({ addToTemplate: true }).sort({ name: 1 }).toArray();
    response.status(200).json(products.map((product) => {
      const quantity = stockByProduct.get(product.productId) ?? 0;
      return {
        productId: product.productId,
        name: product.name,
        variation: product.variation,
        unit: product.unit,
        quantity,
        weightKg: quantity * product.weightGrams / 1000,
      };
    }));
  } catch {
    handleDatabaseError(response);
  }
};

export const dailyVariationReport: RequestHandler = async (request, response) => {
  const storeId = request.query.storeId;
  const dateStartValue = request.query.dateStart;
  const dateEndValue = request.query.dateEnd;
  const timeZoneValue = request.query.timeZone;
  const dateWindow = parseSalesDateWindow(dateStartValue, dateEndValue, timeZoneValue);
  if (typeof storeId !== "string" || !storeId.trim() || !dateWindow) {
    response.status(400).json({ message: "Choose a valid store and date range." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const store = await context.database.collection<InventoryStore>("stores").findOne({ storeId });
    if (!store) {
      response.status(404).json({ message: "Store or warehouse not found." });
      return;
    }
    const range = { $gte: dateWindow.start, $lt: dateWindow.end };
    const [openingSnapshot, closingRecords, products, transfers, sales, purchases] = await Promise.all([
      getStoreStock(context.database, storeId, undefined, dateWindow.start),
      context.database.collection<InventoryClosingStock>("closingStocks").find({ storeId, closingDate: range, status: { $ne: "rejected" } }).sort({ closingDate: -1, createdAt: -1 }).toArray(),
      context.database.collection<InventoryProduct>("products").find({ addToTemplate: true }).sort({ name: 1 }).toArray(),
      context.database.collection<InventoryTransfer>("stockTransfers").find({ $or: [{ fromStoreId: storeId }, { toStoreId: storeId }], transferDate: range }).toArray(),
      context.database.collection<InventorySale>("sales").find({ storeId, saleDate: range }).toArray(),
      context.database.collection<InventoryPurchase>("purchases").find({ storeId, status: "confirmed", purchaseDate: range }).toArray(),
    ]);
    const purchasesByDay = new Map<string, InventoryPurchase[]>();
    for (const purchase of purchases) {
      const dateKey = dateKeyInTimeZone(purchase.purchaseDate, dateWindow.timeZone);
      const dayPurchases = purchasesByDay.get(dateKey) ?? [];
      dayPurchases.push(purchase);
      purchasesByDay.set(dateKey, dayPurchases);
    }
    const transfersByDay = new Map<string, InventoryTransfer[]>();
    for (const transfer of transfers) {
      const dateKey = dateKeyInTimeZone(transfer.transferDate, dateWindow.timeZone);
      const dayTransfers = transfersByDay.get(dateKey) ?? [];
      dayTransfers.push(transfer);
      transfersByDay.set(dateKey, dayTransfers);
    }
    const salesByDay = new Map<string, InventorySale[]>();
    for (const sale of sales) {
      const dateKey = sale.saleDateKey ?? dateKeyInTimeZone(sale.saleDate, dateWindow.timeZone);
      const daySales = salesByDay.get(dateKey) ?? [];
      daySales.push(sale);
      salesByDay.set(dateKey, daySales);
    }
    const closingByDay = new Map<string, InventoryClosingStock>();
    for (const closing of closingRecords) {
      const dateKey = dateKeyInTimeZone(closing.closingDate, dateWindow.timeZone);
      if (!closingByDay.has(dateKey)) closingByDay.set(dateKey, closing);
    }
    let openingByProduct = new Map(openingSnapshot.stockByProduct);
    let openingClosingDate = openingSnapshot.latestClosingDate;
    const days: { dateKey: string; openingClosingDate: string | null; closingStockId: string | null; closingStatus: ClosingStockStatus | null; rows: DailyVariationRow[]; receivedChallans: TransferChallanDetail[]; sentChallans: TransferChallanDetail[] }[] = [];
    for (let dateKey = dateWindow.dateStart; dateKey <= dateWindow.dateEnd; dateKey = nextSaleDateKey(dateKey)) {
      const dayTransfers = transfersByDay.get(dateKey) ?? [];
      const dayPurchases = purchasesByDay.get(dateKey) ?? [];
      const daySales = salesByDay.get(dateKey) ?? [];
      const closing = closingByDay.get(dateKey);
      const countedByProduct = new Map((closing?.items ?? []).map((item) => [item.productId, item.totalQuantity]));
      const testingByProduct = new Map((closing?.items ?? []).map((item) => [item.productId, item.testingQuantity ?? 0]));
      const receivedByProduct = new Map<string, number>();
      const sentByProduct = new Map<string, number>();
      for (const transfer of dayTransfers) {
        const target = transfer.toStoreId === storeId ? receivedByProduct : sentByProduct;
        for (const item of transfer.items) target.set(item.productId, (target.get(item.productId) ?? 0) + item.totalQuantity);
      }
      for (const purchase of dayPurchases) {
        for (const item of purchase.items) receivedByProduct.set(item.productId, (receivedByProduct.get(item.productId) ?? 0) + item.totalQuantity);
      }
      const soldByProduct = new Map<string, number>();
      for (const sale of daySales) soldByProduct.set(sale.productId, (soldByProduct.get(sale.productId) ?? 0) + (sale.netQuantity ?? sale.quantity ?? 0));
      const expectedStockByProduct = calculateStoreStock(
        storeId,
        [...openingByProduct].map(([productId, totalQuantity]) => ({ productId, totalQuantity })),
        dayTransfers,
        daySales,
        dayPurchases,
      );
      const rows = products.map((product) => {
        const openingQuantity = openingByProduct.get(product.productId) ?? 0;
        const receivedQuantity = receivedByProduct.get(product.productId) ?? 0;
        const soldQuantity = soldByProduct.get(product.productId) ?? 0;
        const sentQuantity = sentByProduct.get(product.productId) ?? 0;
        const countedClosingQuantity = closing ? countedByProduct.get(product.productId) ?? 0 : null;
        const testingQuantity = closing ? testingByProduct.get(product.productId) ?? 0 : null;
        const variation = calculateDailyVariation(openingQuantity, receivedQuantity, soldQuantity, sentQuantity, countedClosingQuantity);
        const weightKg = product.weightGrams / 1000;
        return {
          productId: product.productId,
          name: product.name,
          variationName: product.variation,
          unit: product.unit,
          weightGrams: product.weightGrams,
          openingQuantity,
          receivedQuantity,
          soldQuantity,
          sentQuantity,
          expectedClosingQuantity: variation.expectedClosing,
          countedClosingQuantity,
          testingQuantity,
          variation: variation.variation,
          expectedClosingWeightKg: variation.expectedClosing * weightKg,
          countedClosingWeightKg: countedClosingQuantity === null ? null : countedClosingQuantity * weightKg,
          variationWeightKg: variation.variation === null ? null : variation.variation * weightKg,
        };
      });
      days.push({
        dateKey,
        openingClosingDate: openingClosingDate?.toISOString() ?? null,
        closingStockId: closing?.closingStockId ?? null,
        closingStatus: closing ? closing.status ?? "confirmed" : null,
        rows,
        receivedChallans: dayTransfers.filter((transfer) => transfer.toStoreId === storeId).map(({ transferId, fromStoreId, fromStoreName, toStoreId, toStoreName, transferDate, challanNumber, items, totalQuantity, totalWeightKg }) => ({ transferId, fromStoreId, fromStoreName, toStoreId, toStoreName, transferDate, challanNumber, items, totalQuantity, totalWeightKg })),
        sentChallans: dayTransfers.filter((transfer) => transfer.fromStoreId === storeId).map(({ transferId, fromStoreId, fromStoreName, toStoreId, toStoreName, transferDate, challanNumber, items, totalQuantity, totalWeightKg }) => ({ transferId, fromStoreId, fromStoreName, toStoreId, toStoreName, transferDate, challanNumber, items, totalQuantity, totalWeightKg })),
      });
      if (closing && (closing.status ?? "confirmed") === "confirmed") {
        openingByProduct = calculateStoreStock(
          storeId,
          closing.items,
          dayTransfers.filter((transfer) => transfer.transferDate > closing.closingDate),
          daySales.filter((sale) => sale.saleDate > closing.closingDate),
        );
        openingClosingDate = closing.closingDate;
      } else {
        openingByProduct = expectedStockByProduct;
      }
    }
    response.status(200).json({ storeId, storeName: store.name, days, rangeRows: aggregateVariationRows(days) });
  } catch {
    handleDatabaseError(response);
  }
};

export const storeInOutReport: RequestHandler = async (request, response) => {
  const dateWindow = parseSalesDateWindow(request.query.dateStart, request.query.dateEnd, request.query.timeZone);
  if (!dateWindow) {
    response.status(400).json({ message: "Choose a valid date range." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "co"]);
    if (!context) return;
    const range = { $gte: dateWindow.start, $lt: dateWindow.end };
    const [stores, products, transfers, sales, purchases] = await Promise.all([
      context.database.collection<InventoryStore>("stores").find({}, { projection: { _id: 0, storeId: 1, name: 1 } }).sort({ name: 1 }).toArray(),
      context.database.collection<InventoryProduct>("products").find({ addToTemplate: true }).sort({ name: 1 }).toArray(),
      context.database.collection<InventoryTransfer>("stockTransfers").find({ transferDate: range }).toArray(),
      context.database.collection<InventorySale>("sales").find({ saleDate: range }).toArray(),
      context.database.collection<InventoryPurchase>("purchases").find({ status: "confirmed", purchaseDate: range }).toArray(),
    ]);
    const liveStocks = await Promise.all(stores.map((store) => getStoreStock(context.database, store.storeId)));
    const inByStoreProduct = new Map<string, number>();
    const outByStoreProduct = new Map<string, number>();
    const soldByProduct = new Map<string, number>();
    const add = (map: Map<string, number>, key: string, quantity: number) => map.set(key, (map.get(key) ?? 0) + quantity);
    for (const purchase of purchases) {
      for (const item of purchase.items) add(inByStoreProduct, `${purchase.storeId}\u0000${item.productId}`, item.totalQuantity);
    }
    for (const transfer of transfers) {
      for (const item of transfer.items) {
        add(inByStoreProduct, `${transfer.toStoreId}\u0000${item.productId}`, item.totalQuantity);
        add(outByStoreProduct, `${transfer.fromStoreId}\u0000${item.productId}`, item.totalQuantity);
      }
    }
    for (const sale of sales) {
      const quantity = sale.netQuantity ?? sale.quantity ?? 0;
      add(outByStoreProduct, `${sale.storeId}\u0000${sale.productId}`, quantity);
      add(soldByProduct, sale.productId, quantity);
    }
    const storeColumns = stores.map((store, index) => ({ storeId: store.storeId, name: store.name, liveStockByProduct: liveStocks[index].stockByProduct }));
    response.status(200).json({
      stores: storeColumns.map(({ storeId, name }) => ({ storeId, name })),
      rows: products.map((product) => {
        const storeValues = storeColumns.map((store) => {
          const key = `${store.storeId}\u0000${product.productId}`;
          return {
            storeId: store.storeId,
            inQuantity: inByStoreProduct.get(key) ?? 0,
            outQuantity: outByStoreProduct.get(key) ?? 0,
            liveStock: store.liveStockByProduct.get(product.productId) ?? 0,
          };
        });
        return {
          productId: product.productId,
          name: product.name,
          variation: product.variation,
          unit: product.unit,
          stores: storeValues,
          totalLiveStock: storeValues.reduce((total, value) => total + value.liveStock, 0),
          totalSale: soldByProduct.get(product.productId) ?? 0,
        };
      }),
    });
  } catch {
    handleDatabaseError(response);
  }
};

export const nextClosingStockId: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    response.status(200).json({ closingStockId: closingStockId() });
  } catch {
    handleDatabaseError(response);
  }
};

export const listClosingStocks: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const filter = context.user.role === "admin" ? {} : { storeId: context.user.storeId };
    const records = await context.database.collection<InventoryClosingStock>("closingStocks").find(filter).sort({ closingDate: -1, createdAt: -1 }).toArray();
    response.status(200).json(records);
  } catch {
    handleDatabaseError(response);
  }
};

export const createClosingStock: RequestHandler = async (request, response) => {
  if (!validClosingStockSubmission(request.body)) {
    response.status(400).json({ message: "Enter valid closing stock details and at least one product row." });
    return;
  }
  const body = request.body;
  if (new Set(body.items.map((item) => item.productId)).size !== body.items.length) {
    response.status(400).json({ message: "Choose each product only once." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    if (context.user.role !== "admin" && body.storeId !== context.user.storeId) {
      response.status(403).json({ message: "Closing stock is limited to your assigned warehouse." });
      return;
    }
    const store = await context.database.collection<InventoryStore>("stores").findOne({ storeId: body.storeId });
    if (!store) {
      response.status(400).json({ message: "Select an existing store or warehouse." });
      return;
    }
    const products = await context.database.collection<InventoryProduct>("products").find({
      productId: { $in: body.items.map((item) => item.productId) },
      addToTemplate: true,
    }).toArray();
    const productById = new Map(products.map((product) => [product.productId, product]));
    if (productById.size !== body.items.length) {
      response.status(400).json({ message: "One or more selected products are unavailable or not enabled for templates." });
      return;
    }
    if (testingExceedsCount(body.items, productById)) {
      response.status(400).json({ message: "Testing quantity cannot be more than the counted quantity." });
      return;
    }
    const items = buildClosingLines(body.items, productById);
    if (!items.length) {
      response.status(400).json({ message: "Enter cartons or extra quantity for at least one product." });
      return;
    }
    const record: InventoryClosingStock = {
      closingStockId: body.closingStockId,
      storeId: store.storeId,
      storeName: store.name,
      closingDate: new Date(body.closingDate),
      recordedBy: body.recordedBy.trim(),
      items,
      totalQuantity: items.reduce((total, item) => total + item.totalQuantity, 0),
      totalWeightKg: items.reduce((total, item) => total + item.totalWeightKg, 0),
      status: "pending",
      createdAt: new Date(),
    };
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        const lockResult = await context.database.collection<InventoryStore>("stores").updateOne(
          { storeId: store.storeId },
          { $inc: { stockRevision: 1 } },
          { session },
        );
        if (!lockResult.matchedCount) throw new StockValidationError("The selected location no longer exists.");
        const currentStock = await getStoreStock(context.database, store.storeId, session);
        if ((currentStock.latestClosingDate && record.closingDate <= currentStock.latestClosingDate) || (currentStock.latestMovementDate && record.closingDate <= currentStock.latestMovementDate)) {
          throw new StockValidationError("Closing date must be after the latest confirmed closing stock or transfer.");
        }
        await context.database.collection<InventoryClosingStock>("closingStocks").insertOne(record, { session });
        await recordAuditLog(context.database, session, context.user, { action: "closing_stock.create", entityId: record.closingStockId, details: { storeId: record.storeId, closingDate: record.closingDate, totalQuantity: record.totalQuantity, totalWeightKg: record.totalWeightKg } });
      });
      response.status(201).json(record);
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      response.status(409).json({ message: "This closing stock ID is already in use. Refresh the form to generate another." });
      return;
    }
    handleDatabaseError(response);
  }
};

export const updateClosingStock: RequestHandler = async (request, response) => {
  const closingStockId = request.params.closingStockId;
  if (typeof closingStockId !== "string" || !validClosingStockSubmission({ ...request.body, closingStockId })) {
    response.status(400).json({ message: "Enter valid closing stock details and at least one product row." });
    return;
  }
  const body = { ...request.body, closingStockId } as ClosingStockSubmission;
  if (new Set(body.items.map((item) => item.productId)).size !== body.items.length) {
    response.status(400).json({ message: "Choose each product only once." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    if (context.user.role !== "admin" && !context.user.canEditClosingStock) {
      response.status(403).json({ message: "Your account is not allowed to edit closing stock." });
      return;
    }
    if (context.user.role !== "admin" && body.storeId !== context.user.storeId) {
      response.status(403).json({ message: "Closing stock is limited to your assigned warehouse." });
      return;
    }
    const store = await context.database.collection<InventoryStore>("stores").findOne({ storeId: body.storeId });
    if (!store) {
      response.status(400).json({ message: "Select an existing store or warehouse." });
      return;
    }
    const products = await context.database.collection<InventoryProduct>("products").find({
      productId: { $in: body.items.map((item) => item.productId) },
    }).toArray();
    const productById = new Map(products.map((product) => [product.productId, product]));
    if (productById.size !== body.items.length) {
      response.status(400).json({ message: "One or more selected products are unavailable." });
      return;
    }
    if (testingExceedsCount(body.items, productById)) {
      response.status(400).json({ message: "Testing quantity cannot be more than the counted quantity." });
      return;
    }
    const items = buildClosingLines(body.items, productById);
    if (!items.length) {
      response.status(400).json({ message: "Enter cartons or extra quantity for at least one product." });
      return;
    }

    const closings = context.database.collection<InventoryClosingStock>("closingStocks");
    const session = context.client.startSession();
    let updatedRecord: InventoryClosingStock | null = null;
    try {
      await session.withTransaction(async () => {
        const existing = await closings.findOne({ closingStockId }, { session });
        if (!existing) throw new ClosingStockNotFoundError();
        if (context.user.role !== "admin" && existing.storeId !== context.user.storeId) throw new AccessDeniedError();
        const applied = isAppliedClosingStock(existing.status);
        if (applied && context.user.role !== "admin") throw new AdministratorRequiredError();
        if (applied && store.storeId !== existing.storeId) throw new StockValidationError("Confirmed closing stock stays with its original location.");
        for (const storeId of [...new Set([existing.storeId, store.storeId])].sort()) {
          const lockResult = await context.database.collection<InventoryStore>("stores").updateOne(
            { storeId },
            { $inc: { stockRevision: 1 } },
            { session },
          );
          if (!lockResult.matchedCount) throw new StockValidationError("The selected location no longer exists.");
        }
        const closingDate = new Date(body.closingDate);
        if (applied) {
          await assertLatestAppliedClosing(context.database, existing, session);
          assertClosingDateAfterStock(await getStoreStock(context.database, existing.storeId, session, existing.closingDate), closingDate);
        } else {
          assertClosingDateAfterStock(await getStoreStock(context.database, store.storeId, session), closingDate);
        }
        const reopened = existing.status === "rejected";
        const changes = {
          storeId: store.storeId,
          storeName: store.name,
          closingDate,
          recordedBy: body.recordedBy.trim(),
          items,
          totalQuantity: items.reduce((total, item) => total + item.totalQuantity, 0),
          totalWeightKg: items.reduce((total, item) => total + item.totalWeightKg, 0),
        };
        const result = await closings.updateOne({ closingStockId }, reopened
          ? { $set: { ...changes, status: "pending" }, $unset: { reviewedBy: "", reviewedAt: "" } }
          : { $set: changes }, { session });
        if (!result.matchedCount) throw new ClosingStockNotFoundError();
        await recordAuditLog(context.database, session, context.user, { action: "closing_stock.update", entityId: closingStockId, details: { storeId: store.storeId, closingDate, totalQuantity: changes.totalQuantity, totalWeightKg: changes.totalWeightKg, reopened } });
        updatedRecord = { ...existing, ...changes, status: reopened ? "pending" : existing.status };
      });
      response.status(200).json(updatedRecord);
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof ClosingStockNotFoundError) {
      response.status(404).json({ message: "Closing stock record not found." });
      return;
    }
    if (error instanceof AccessDeniedError) {
      response.status(403).json({ message: "This closing stock is outside your assigned warehouse." });
      return;
    }
    if (error instanceof AdministratorRequiredError) {
      response.status(403).json({ message: "Only an administrator can change confirmed closing stock." });
      return;
    }
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    handleDatabaseError(response);
  }
};

export const deleteClosingStock: RequestHandler = async (request, response) => {
  const closingStockId = request.params.closingStockId;
  if (typeof closingStockId !== "string" || !/^CLS-\d{4}-[A-F0-9]{12}$/.test(closingStockId)) {
    response.status(400).json({ message: "Choose a valid closing stock record." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    if (context.user.role !== "admin") {
      response.status(403).json({ message: "Only an administrator can delete closing stock." });
      return;
    }
    const closings = context.database.collection<InventoryClosingStock>("closingStocks");
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        const record = await closings.findOne({ closingStockId }, { session });
        if (!record) throw new ClosingStockNotFoundError();
        const applied = isAppliedClosingStock(record.status);
        const lockResult = await context.database.collection<InventoryStore>("stores").updateOne(
          { storeId: record.storeId },
          { $inc: { stockRevision: 1 } },
          { session },
        );
        if (!lockResult.matchedCount) throw new StockValidationError("The selected location no longer exists.");
        if (applied) await assertLatestAppliedClosing(context.database, record, session);
        const result = await closings.deleteOne({ closingStockId }, { session });
        if (!result.deletedCount) throw new ClosingStockNotFoundError();
        await context.database.collection<ClosingStockImage>("closingStockImages").deleteMany({ closingStockId }, { session });
        await recordAuditLog(context.database, session, context.user, { action: "closing_stock.delete", entityId: closingStockId, details: { storeId: record.storeId, closingDate: record.closingDate, totalQuantity: record.totalQuantity, totalWeightKg: record.totalWeightKg } });
      });
      response.status(200).json({ message: "Closing stock deleted." });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof ClosingStockNotFoundError) {
      response.status(404).json({ message: "Closing stock record not found." });
      return;
    }
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    handleDatabaseError(response);
  }
};

export const decideClosingStock: RequestHandler = async (request, response) => {
  const closingStockId = request.params.closingStockId;
  const { decision } = request.body ?? {};
  if (typeof closingStockId !== "string" || !/^CLS-\d{4}-[A-F0-9]{12}$/.test(closingStockId) || typeof decision !== "string" || (decision !== "confirm" && decision !== "reject")) {
    response.status(400).json({ message: "Choose a valid closing stock record and decision." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    if (context.user.role !== "admin") {
      response.status(403).json({ message: "Only an administrator can review closing stock." });
      return;
    }
    const closings = context.database.collection<InventoryClosingStock>("closingStocks");
    const closing = await closings.findOne({ closingStockId });
    if (!closing) {
      response.status(404).json({ message: "Closing stock record not found." });
      return;
    }
    if (closing.status !== "pending") {
      response.status(409).json({ message: "This closing stock record has already been reviewed." });
      return;
    }
    const reviewedAt = new Date();
    if (decision === "reject") {
      const result = await closings.updateOne(
        { closingStockId, status: "pending" },
        { $set: { status: "rejected", reviewedBy: context.user.userId, reviewedAt } },
      );
      if (!result.matchedCount) {
        response.status(409).json({ message: "This closing stock record has already been reviewed." });
        return;
      }
      await recordAuditLog(context.database, undefined, context.user, { action: "closing_stock.reject", entityId: closingStockId, details: { storeId: closing.storeId, closingDate: closing.closingDate } });
      response.status(200).json({ status: "rejected" });
      return;
    }

    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        const pendingClosing = await closings.findOne({ closingStockId, status: "pending" }, { session });
        if (!pendingClosing) throw new StockValidationError("This closing stock record has already been reviewed.");
        const stores = context.database.collection<InventoryStore>("stores");
        const lockResult = await stores.updateOne(
          { storeId: pendingClosing.storeId },
          { $inc: { stockRevision: 1 } },
          { session },
        );
        if (!lockResult.matchedCount) throw new StockValidationError("The selected location no longer exists.");
        const currentStock = await getStoreStock(context.database, pendingClosing.storeId, session);
        if ((currentStock.latestClosingDate && pendingClosing.closingDate <= currentStock.latestClosingDate) || (currentStock.latestMovementDate && pendingClosing.closingDate <= currentStock.latestMovementDate)) {
          throw new StockValidationError("Closing date must be after the latest confirmed closing stock or transfer.");
        }
        const result = await closings.updateOne(
          { closingStockId, status: "pending" },
          { $set: { status: "confirmed", reviewedBy: context.user.userId, reviewedAt } },
          { session },
        );
        if (!result.matchedCount) throw new StockValidationError("This closing stock record has already been reviewed.");
        await recordAuditLog(context.database, session, context.user, { action: "closing_stock.confirm", entityId: closingStockId, details: { storeId: pendingClosing.storeId, closingDate: pendingClosing.closingDate, totalQuantity: pendingClosing.totalQuantity, totalWeightKg: pendingClosing.totalWeightKg } });
      });
      response.status(200).json({ status: "confirmed" });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    handleDatabaseError(response);
  }
};

function purchaseId() {
  return `PUR-${new Date().getUTCFullYear()}-${randomBytes(6).toString("hex").toUpperCase()}`;
}

export const listPurchases: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const filter = context.user.role === "admin" ? {} : { storeId: context.user.storeId };
    const records = await context.database.collection<InventoryPurchase>("purchases").find(filter).sort({ purchaseDate: -1, createdAt: -1 }).toArray();
    response.status(200).json(records);
  } catch {
    handleDatabaseError(response);
  }
};

export const countPendingApprovals: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const [closingStocks, purchases] = await Promise.all([
      context.database.collection<InventoryClosingStock>("closingStocks").countDocuments({ status: "pending" }),
      context.database.collection<InventoryPurchase>("purchases").countDocuments({ status: "pending" }),
    ]);
    response.status(200).json({ count: closingStocks + purchases });
  } catch {
    handleDatabaseError(response);
  }
};

export const createPurchase: RequestHandler = async (request, response) => {
  if (!validPurchaseSubmission(request.body)) {
    response.status(400).json({ message: "Enter valid purchase details and at least one product row." });
    return;
  }
  const body = request.body;
  if (purchaseSubmissionHasDuplicates(body.items)) {
    response.status(400).json({ message: "Choose each product variation only once." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    if (context.user.role !== "admin" && body.storeId !== context.user.storeId) {
      response.status(403).json({ message: "Purchases are limited to your assigned warehouse." });
      return;
    }
    const vendorName = body.vendorName.trim();
    const vendor = await context.database.collection<InventoryOption>("inventoryOptions").findOne({ kind: "vendor", normalizedValue: vendorName.toLocaleLowerCase() });
    if (!vendor) {
      response.status(400).json({ message: "Select an existing vendor or create a new one." });
      return;
    }
    const store = await context.database.collection<InventoryStore>("stores").findOne({ storeId: body.storeId });
    if (!store) {
      response.status(400).json({ message: "Select an existing store or warehouse." });
      return;
    }
    const productCollection = context.database.collection<InventoryProduct>("products");
    const baseProducts = await productCollection.find({ productId: { $in: body.items.map((item) => item.productId) } }).toArray();
    const productById = new Map<string, InventoryProduct>(baseProducts.map((product) => [product.productId, product]));
    if (body.items.some((item) => !productById.has(item.productId))) {
      response.status(400).json({ message: "One or more selected products are unavailable." });
      return;
    }
    const variationValues = [...new Set(body.items.flatMap((item) => item.newVariation ? [item.newVariation.variation.trim().toLocaleLowerCase()] : []))];
    if (variationValues.length) {
      const savedVariations = await context.database.collection<InventoryOption>("inventoryOptions").find({ kind: "variation", normalizedValue: { $in: variationValues } }).toArray();
      const savedVariationNames = new Set(savedVariations.map((option) => option.normalizedValue));
      if (variationValues.some((variation) => !savedVariationNames.has(variation))) {
        response.status(400).json({ message: "Choose a saved variation option." });
        return;
      }
    }
    const createdProducts: InventoryProduct[] = [];
    const resolvedItems: PurchaseSubmissionLine[] = [];
    const variantCache = new Map<string, InventoryProduct[]>();
    for (const item of body.items) {
      const baseProduct = productById.get(item.productId)!;
      if (!item.newVariation) {
        resolvedItems.push(item);
        continue;
      }
      const variation = item.newVariation.variation.trim();
      const cacheKey = `${baseProduct.name}\u0000${baseProduct.category}`;
      let variants = variantCache.get(cacheKey);
      if (!variants) {
        variants = await productCollection.find({ name: baseProduct.name, category: baseProduct.category }).toArray();
        variantCache.set(cacheKey, variants);
      }
      const existingVariant = variants.find((product) => product.variation.toLocaleLowerCase() === variation.toLocaleLowerCase());
      let selectedProduct = existingVariant;
      if (!selectedProduct) {
        selectedProduct = {
          productId: productId(),
          name: baseProduct.name,
          category: baseProduct.category,
          price: baseProduct.price,
          variation,
          unitsPerCarton: baseProduct.unitsPerCarton,
          unit: baseProduct.unit,
          quantity: 0,
          weightGrams: item.newVariation.weightGrams,
          weightKg: item.newVariation.weightGrams / 1000,
          addToTemplate: baseProduct.addToTemplate === true,
          createdAt: new Date(),
        };
        createdProducts.push(selectedProduct);
        variants.push(selectedProduct);
      }
      productById.set(selectedProduct.productId, selectedProduct);
      const { newVariation: _newVariation, ...resolvedItem } = item;
      resolvedItems.push({ ...resolvedItem, productId: selectedProduct.productId });
    }
    if (new Set(resolvedItems.map((item) => item.productId)).size !== resolvedItems.length) {
      response.status(400).json({ message: "Choose each product variation only once." });
      return;
    }
    const items = buildPurchaseLines(resolvedItems, productById);
    if (!items.length) {
      response.status(400).json({ message: "Enter a quantity of at least one for a product." });
      return;
    }
    const record: InventoryPurchase = {
      purchaseId: purchaseId(),
      storeId: store.storeId,
      storeName: store.name,
      vendorName: vendor.value,
      billNumber: body.billNumber.trim(),
      purchaseDate: new Date(body.purchaseDate),
      recordedBy: context.user.userId,
      items,
      totalQuantity: items.reduce((total, item) => total + item.totalQuantity, 0),
      totalWeightKg: items.reduce((total, item) => total + item.totalWeightKg, 0),
      totalAmount: Math.round(items.reduce((total, item) => total + item.lineAmount, 0) * 100) / 100,
      status: "pending",
      createdAt: new Date(),
    };
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        if (createdProducts.length) {
          await productCollection.insertMany(createdProducts, { session });
          for (const product of createdProducts) {
            await recordAuditLog(context.database, session, context.user, { action: "product.create", entityId: product.productId, details: { product: productAuditSnapshot(product), source: "purchase", purchaseId: record.purchaseId, billNumber: record.billNumber } });
          }
        }
        await context.database.collection<InventoryPurchase>("purchases").insertOne(record, { session });
      });
    } finally {
      await session.endSession();
    }
    response.status(201).json(record);
  } catch {
    handleDatabaseError(response);
  }
};

export const updatePurchase: RequestHandler = async (request, response) => {
  const requestedPurchaseId = request.params.purchaseId;
  if (typeof requestedPurchaseId !== "string" || !/^PUR-\d{4}-[A-F0-9]{12}$/.test(requestedPurchaseId) || !validPurchaseSubmission(request.body)) {
    response.status(400).json({ message: "Enter valid purchase details." });
    return;
  }
  const body = request.body;
  if (purchaseSubmissionHasDuplicates(body.items)) {
    response.status(400).json({ message: "Choose each product variation only once." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const purchases = context.database.collection<InventoryPurchase>("purchases");
    const existing = await purchases.findOne({ purchaseId: requestedPurchaseId });
    if (!existing) {
      response.status(404).json({ message: "Purchase record not found." });
      return;
    }
    if (context.user.role !== "admin" && (existing.storeId !== context.user.storeId || body.storeId !== context.user.storeId)) {
      response.status(403).json({ message: "Purchases are limited to your assigned warehouse." });
      return;
    }
    const vendorName = body.vendorName.trim();
    const vendor = await context.database.collection<InventoryOption>("inventoryOptions").findOne({ kind: "vendor", normalizedValue: vendorName.toLocaleLowerCase() });
    if (!vendor) {
      response.status(400).json({ message: "Select an existing vendor or create a new one." });
      return;
    }
    const store = await context.database.collection<InventoryStore>("stores").findOne({ storeId: body.storeId });
    if (!store) {
      response.status(400).json({ message: "Select an existing store or warehouse." });
      return;
    }
    const productIds = body.items.map((item) => item.productId);
    const products = await context.database.collection<InventoryProduct>("products").find({
      productId: { $in: productIds },
    }).toArray();
    const productById = new Map(products.map((product) => [product.productId, product]));
    if (productById.size !== body.items.length) {
      response.status(400).json({ message: "One or more selected products are unavailable or not enabled for templates." });
      return;
    }
    const items = buildPurchaseLines(body.items, productById);
    if (!items.length) {
      response.status(400).json({ message: "Enter cartons or extra quantity for at least one product." });
      return;
    }
    const purchaseDate = new Date(body.purchaseDate);
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        const current = await purchases.findOne({ purchaseId: requestedPurchaseId }, { session });
        if (!current) throw new PurchaseNotFoundError();
        if (context.user.role !== "admin" && (current.storeId !== context.user.storeId || store.storeId !== context.user.storeId)) throw new AccessDeniedError();
        if (current.status === "confirmed") {
          const stores = context.database.collection<InventoryStore>("stores");
          for (const storeId of [...new Set([current.storeId, store.storeId])].sort()) {
            const lockResult = await stores.updateOne({ storeId }, { $inc: { stockRevision: 1 } }, { session });
            if (!lockResult.matchedCount) throw new StockValidationError("A selected warehouse no longer exists.");
          }
          const stockByStore = new Map<string, Awaited<ReturnType<typeof getStoreStock>>>();
          for (const storeId of new Set([current.storeId, store.storeId])) {
            stockByStore.set(storeId, await getStoreStock(context.database, storeId, session, undefined, undefined, requestedPurchaseId));
          }
          const oldStock = stockByStore.get(current.storeId)!;
          const newStock = stockByStore.get(store.storeId)!;
          if (transferIncludedInClosing(current.purchaseDate, oldStock.latestClosingDate)) throw new StockValidationError("This purchase is included in a confirmed closing stock and can no longer be edited.");
          if (transferIncludedInClosing(purchaseDate, newStock.latestClosingDate)) throw new StockValidationError("Purchase date must be after the latest confirmed closing stock.");
          if (oldStock.latestMovementDate && current.purchaseDate < oldStock.latestMovementDate) throw new StockValidationError("This purchase cannot be edited because a later stock movement already exists.");
          if (newStock.latestMovementDate && purchaseDate < newStock.latestMovementDate) throw new StockValidationError("Purchase date cannot be before a saved stock movement.");
        }
        const updatedFields = {
          storeId: store.storeId,
          storeName: store.name,
          vendorName: vendor.value,
          billNumber: body.billNumber.trim(),
          purchaseDate,
          items,
          totalQuantity: items.reduce((total, item) => total + item.totalQuantity, 0),
          totalWeightKg: items.reduce((total, item) => total + item.totalWeightKg, 0),
          totalAmount: Math.round(items.reduce((total, item) => total + item.lineAmount, 0) * 100) / 100,
          status: (current.status === "confirmed" ? "confirmed" : "pending") as PurchaseStatus,
        };
        const updateResult = await purchases.updateOne(
          { purchaseId: requestedPurchaseId, status: current.status },
          { $set: updatedFields, ...(current.status === "confirmed" ? {} : { $unset: { reviewedBy: "", reviewedAt: "" } }) },
          { session },
        );
        if (!updateResult.matchedCount) throw new StockValidationError("This purchase changed while it was being edited. Please try again.");
        if (current.status === "confirmed") {
          const productsCollection = context.database.collection<InventoryProduct>("products");
          const oldPriceByProductId = new Map(current.items.map((item) => [item.productId, item.unitPrice]));
          for (const item of items) {
            const oldPrice = oldPriceByProductId.get(item.productId);
            if (oldPrice !== undefined && oldPrice === item.unitPrice) continue;
            const currentProduct = await productsCollection.findOne({ productId: item.productId }, { session });
            if (!currentProduct || (oldPrice !== undefined && currentProduct.price !== oldPrice) || currentProduct.price === item.unitPrice) continue;
            const before = productAuditSnapshot(currentProduct);
            const after = productAuditSnapshot({ ...currentProduct, price: item.unitPrice });
            const priceUpdate = await productsCollection.updateOne({ productId: item.productId, price: currentProduct.price }, { $set: { price: item.unitPrice } }, { session });
            if (!priceUpdate.matchedCount) throw new StockValidationError("A product price changed while this purchase was being edited. Please try again.");
            await recordAuditLog(context.database, session, context.user, { action: "product.update", entityId: item.productId, details: { before, after, source: "purchase_correction", purchaseId: requestedPurchaseId, billNumber: body.billNumber.trim() } });
          }
        }
        await recordAuditLog(context.database, session, context.user, {
          action: "purchase.update",
          entityId: requestedPurchaseId,
          details: { status: current.status, before: { storeId: current.storeId, billNumber: current.billNumber, purchaseDate: current.purchaseDate, items: current.items }, after: updatedFields },
        });
      });
      response.status(200).json({ message: existing.status === "confirmed" ? "Confirmed purchase corrected; warehouse stock has been updated." : "Purchase updated and submitted for approval." });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof PurchaseNotFoundError) {
      response.status(404).json({ message: "Purchase record not found." });
      return;
    }
    if (error instanceof AccessDeniedError) {
      response.status(403).json({ message: "This purchase is outside your assigned warehouse." });
      return;
    }
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    handleDatabaseError(response);
  }
};

export const deletePurchase: RequestHandler = async (request, response) => {
  const requestedPurchaseId = request.params.purchaseId;
  if (typeof requestedPurchaseId !== "string" || !/^PUR-\d{4}-[A-F0-9]{12}$/.test(requestedPurchaseId)) {
    response.status(400).json({ message: "Choose a valid purchase." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const purchases = context.database.collection<InventoryPurchase>("purchases");
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        const purchase = await purchases.findOne({ purchaseId: requestedPurchaseId }, { session });
        if (!purchase) throw new PurchaseNotFoundError();
        if (context.user.role !== "admin" && purchase.storeId !== context.user.storeId) throw new AccessDeniedError();
        if (purchase.status === "confirmed") {
          const lockResult = await context.database.collection<InventoryStore>("stores").updateOne({ storeId: purchase.storeId }, { $inc: { stockRevision: 1 } }, { session });
          if (!lockResult.matchedCount) throw new StockValidationError("The purchase warehouse no longer exists.");
          const stock = await getStoreStock(context.database, purchase.storeId, session, undefined, undefined, requestedPurchaseId);
          if (transferIncludedInClosing(purchase.purchaseDate, stock.latestClosingDate)) throw new StockValidationError("This purchase is included in a confirmed closing stock and can no longer be deleted.");
          if (stock.latestMovementDate && purchase.purchaseDate < stock.latestMovementDate) throw new StockValidationError("This purchase cannot be deleted because a later stock movement already exists.");
        }
        const result = await purchases.deleteOne({ purchaseId: requestedPurchaseId, status: purchase.status }, { session });
        if (!result.deletedCount) throw new StockValidationError("This purchase changed while it was being deleted. Please try again.");
        await context.database.collection<PurchaseImage>("purchaseImages").deleteMany({ purchaseId: requestedPurchaseId }, { session });
        await recordAuditLog(context.database, session, context.user, {
          action: "purchase.delete",
          entityId: requestedPurchaseId,
          details: { status: purchase.status, storeId: purchase.storeId, billNumber: purchase.billNumber, purchaseDate: purchase.purchaseDate, items: purchase.items },
        });
      });
      response.status(200).json({ message: "Purchase deleted; confirmed warehouse stock has been corrected." });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof PurchaseNotFoundError) {
      response.status(404).json({ message: "Purchase record not found." });
      return;
    }
    if (error instanceof AccessDeniedError) {
      response.status(403).json({ message: "This purchase is outside your assigned warehouse." });
      return;
    }
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    handleDatabaseError(response);
  }
};

export const listPurchaseImages: RequestHandler = async (request, response) => {
  const requestedPurchaseId = request.params.purchaseId;
  if (typeof requestedPurchaseId !== "string" || !/^PUR-\d{4}-[A-F0-9]{12}$/.test(requestedPurchaseId)) {
    response.status(400).json({ message: "Choose a valid purchase." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const purchase = await context.database.collection<InventoryPurchase>("purchases").findOne({ purchaseId: requestedPurchaseId }, { projection: { _id: 0, storeId: 1 } });
    if (!purchase) {
      response.status(404).json({ message: "Purchase record not found." });
      return;
    }
    if (!canAccessPurchase(context.user, purchase)) {
      response.status(403).json({ message: "This purchase is outside your assigned warehouse." });
      return;
    }
    const images = await context.database.collection<PurchaseImage>("purchaseImages").find({ purchaseId: requestedPurchaseId }, { projection: { _id: 0, data: 0 } }).sort({ createdAt: 1 }).toArray();
    response.status(200).json(images);
  } catch {
    handleDatabaseError(response);
  }
};

export const uploadPurchaseImage: RequestHandler = async (request, response) => {
  const requestedPurchaseId = request.params.purchaseId;
  const fileNameValue = request.query.fileName;
  const fileName = typeof fileNameValue === "string" ? fileNameValue.trim().slice(0, 255) : "";
  const mimeType = (request.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (typeof requestedPurchaseId !== "string" || !/^PUR-\d{4}-[A-F0-9]{12}$/.test(requestedPurchaseId) || !fileName || !mimeType.startsWith("image/") || !Buffer.isBuffer(request.body) || request.body.length === 0) {
    response.status(400).json({ message: "Choose a valid image file." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const purchase = await context.database.collection<InventoryPurchase>("purchases").findOne({ purchaseId: requestedPurchaseId }, { projection: { _id: 0, storeId: 1 } });
    if (!purchase) {
      response.status(404).json({ message: "Purchase record not found." });
      return;
    }
    if (!canAccessPurchase(context.user, purchase)) {
      response.status(403).json({ message: "This purchase is outside your assigned warehouse." });
      return;
    }
    const summary: PurchaseImageSummary = { imageId: imageId(), purchaseId: requestedPurchaseId, fileName, mimeType, size: request.body.length, createdAt: new Date() };
    await context.database.collection<PurchaseImage>("purchaseImages").insertOne({ ...summary, data: new Binary(request.body) });
    response.status(201).json(summary);
  } catch {
    handleDatabaseError(response);
  }
};

export const getPurchaseImage: RequestHandler = async (request, response) => {
  const requestedPurchaseId = request.params.purchaseId;
  if (typeof requestedPurchaseId !== "string" || !/^PUR-\d{4}-[A-F0-9]{12}$/.test(requestedPurchaseId)) {
    response.status(400).json({ message: "Choose a valid purchase." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const purchase = await context.database.collection<InventoryPurchase>("purchases").findOne({ purchaseId: requestedPurchaseId }, { projection: { _id: 0, storeId: 1 } });
    if (!purchase) {
      response.status(404).json({ message: "Purchase record not found." });
      return;
    }
    if (!canAccessPurchase(context.user, purchase)) {
      response.status(403).json({ message: "This purchase is outside your assigned warehouse." });
      return;
    }
    const image = await context.database.collection<PurchaseImage>("purchaseImages").findOne({ purchaseId: requestedPurchaseId, imageId: request.params.imageId });
    if (!image) {
      response.status(404).json({ message: "Image not found." });
      return;
    }
    response.setHeader("Content-Type", image.mimeType);
    response.setHeader("Cache-Control", "private, max-age=3600");
    response.status(200).send(Buffer.from(image.data.buffer).subarray(0, image.data.length()));
  } catch {
    handleDatabaseError(response);
  }
};

export const deletePurchaseImage: RequestHandler = async (request, response) => {
  const requestedPurchaseId = request.params.purchaseId;
  if (typeof requestedPurchaseId !== "string" || !/^PUR-\d{4}-[A-F0-9]{12}$/.test(requestedPurchaseId)) {
    response.status(400).json({ message: "Choose a valid purchase." });
    return;
  }
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "store"]);
    if (!context) return;
    const purchase = await context.database.collection<InventoryPurchase>("purchases").findOne({ purchaseId: requestedPurchaseId }, { projection: { _id: 0, storeId: 1 } });
    if (!purchase) {
      response.status(404).json({ message: "Purchase record not found." });
      return;
    }
    if (!canAccessPurchase(context.user, purchase)) {
      response.status(403).json({ message: "This purchase is outside your assigned warehouse." });
      return;
    }
    const result = await context.database.collection<PurchaseImage>("purchaseImages").deleteOne({ purchaseId: requestedPurchaseId, imageId: request.params.imageId });
    if (!result.deletedCount) {
      response.status(404).json({ message: "Image not found." });
      return;
    }
    response.status(200).json({ message: "Image deleted." });
  } catch {
    handleDatabaseError(response);
  }
};

export const decidePurchase: RequestHandler = async (request, response) => {
  const requestedPurchaseId = request.params.purchaseId;
  const { decision } = request.body ?? {};
  if (typeof requestedPurchaseId !== "string" || !/^PUR-\d{4}-[A-F0-9]{12}$/.test(requestedPurchaseId) || (decision !== "confirm" && decision !== "reject")) {
    response.status(400).json({ message: "Choose a valid purchase and decision." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    if (context.user.role !== "admin") {
      response.status(403).json({ message: "Only an administrator can review purchases." });
      return;
    }
    const purchases = context.database.collection<InventoryPurchase>("purchases");
    const purchase = await purchases.findOne({ purchaseId: requestedPurchaseId });
    if (!purchase) {
      response.status(404).json({ message: "Purchase record not found." });
      return;
    }
    if (purchase.status !== "pending") {
      response.status(409).json({ message: "This purchase has already been reviewed." });
      return;
    }
    const reviewedAt = new Date();
    if (decision === "reject") {
      const result = await purchases.updateOne(
        { purchaseId: requestedPurchaseId, status: "pending" },
        { $set: { status: "rejected", reviewedBy: context.user.userId, reviewedAt } },
      );
      if (!result.matchedCount) {
        response.status(409).json({ message: "This purchase has already been reviewed." });
        return;
      }
      response.status(200).json({ status: "rejected" });
      return;
    }

    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        const pendingPurchase = await purchases.findOne({ purchaseId: requestedPurchaseId, status: "pending" }, { session });
        if (!pendingPurchase) throw new StockValidationError("This purchase has already been reviewed.");
        const lockResult = await context.database.collection<InventoryStore>("stores").updateOne(
          { storeId: pendingPurchase.storeId },
          { $inc: { stockRevision: 1 } },
          { session },
        );
        if (!lockResult.matchedCount) throw new StockValidationError("The selected location no longer exists.");
        const currentStock = await getStoreStock(context.database, pendingPurchase.storeId, session);
        if ((currentStock.latestClosingDate && pendingPurchase.purchaseDate <= currentStock.latestClosingDate) || (currentStock.latestMovementDate && pendingPurchase.purchaseDate < currentStock.latestMovementDate)) {
          throw new StockValidationError("Purchase date must be after the latest confirmed closing stock and not before a saved stock movement.");
        }
        const productCollection = context.database.collection<InventoryProduct>("products");
        const currentProducts = await productCollection.find({ productId: { $in: pendingPurchase.items.map((item) => item.productId) } }, { session }).toArray();
        const currentProductsById = new Map(currentProducts.map((product) => [product.productId, product]));
        for (const item of pendingPurchase.items) {
          const currentProduct = currentProductsById.get(item.productId);
          if (!currentProduct || item.unitPrice === undefined || currentProduct.price === item.unitPrice) continue;
          const before = productAuditSnapshot(currentProduct);
          const after = productAuditSnapshot({ ...currentProduct, price: item.unitPrice });
          const priceUpdate = await productCollection.updateOne({ productId: item.productId, price: currentProduct.price }, { $set: { price: item.unitPrice } }, { session });
          if (!priceUpdate.matchedCount) throw new StockValidationError("A product price changed while this purchase was being confirmed. Please try again.");
          await recordAuditLog(context.database, session, context.user, { action: "product.update", entityId: item.productId, details: { before, after, source: "purchase", purchaseId: pendingPurchase.purchaseId, billNumber: pendingPurchase.billNumber } });
        }
        const result = await purchases.updateOne(
          { purchaseId: requestedPurchaseId, status: "pending" },
          { $set: { status: "confirmed", reviewedBy: context.user.userId, reviewedAt } },
          { session },
        );
        if (!result.matchedCount) throw new StockValidationError("This purchase has already been reviewed.");
      });
      response.status(200).json({ status: "confirmed" });
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (error instanceof StockValidationError) {
      response.status(409).json({ message: error.message });
      return;
    }
    handleDatabaseError(response);
  }
};

export const nextStoreId: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response);
    if (!context) return;
    response.status(200).json({ storeId: storeId() });
  } catch {
    handleDatabaseError(response);
  }
};

export const listStores: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "account", "co", "store"]);
    if (!context) return;
    const allStores = context.user.role === "admin" || hasAllWarehouses(context.user) || (context.user.role === "store_admin" && request.query.purpose === "transfer");
    const filter = allStores ? {} : { storeId: context.user.storeId };
    const stores = await context.database.collection<InventoryStore>("stores").find(filter, { projection: { stockRevision: 0 } }).sort({ createdAt: -1 }).toArray();
    response.status(200).json(stores);
  } catch {
    handleDatabaseError(response);
  }
};

type LastStockUpdate = { key: "lastStockUpdate"; date: string; time: string; updatedAt: Date; updatedBy: string };

export const getLastStockUpdate: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, ["admin", "store_admin", "account", "co", "store"]);
    if (!context) return;
    const record = await context.database.collection<LastStockUpdate>("dashboardSettings").findOne({ key: "lastStockUpdate" }, { projection: { _id: 0, date: 1, time: 1 } });
    response.status(200).json(record ?? null);
  } catch {
    handleDatabaseError(response);
  }
};

export const saveLastStockUpdate: RequestHandler = async (request, response) => {
  const body = request.body as Record<string, unknown> | undefined;
  const date = typeof body?.date === "string" ? body.date : "";
  const time = typeof body?.time === "string" ? body.time : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    response.status(400).json({ message: "Enter a valid time." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    await context.database.collection<LastStockUpdate>("dashboardSettings").updateOne(
      { key: "lastStockUpdate" },
      { $set: { date, time, updatedAt: new Date(), updatedBy: context.user.userId } },
      { upsert: true },
    );
    response.status(200).json({ date, time });
  } catch {
    handleDatabaseError(response);
  }
};

function duplicateStoreMessage(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error) || error.code !== 11000) return undefined;
  const keyPattern = "keyPattern" in error && error.keyPattern && typeof error.keyPattern === "object" ? error.keyPattern : {};
  return "storeNumber" in keyPattern ? "This Store/Warehouse number is already in use." : "This Store ID is already in use. Enter a different ID.";
}

export const createStore: RequestHandler = async (request, response) => {
  const body = request.body as Record<string, unknown>;
  if (!body || typeof body !== "object" || typeof body.storeId !== "string" || body.storeId.trim().length < 1 || body.storeId.trim().length > 40 || (body.storeNumber !== undefined && body.storeNumber !== null && (typeof body.storeNumber !== "number" || !Number.isSafeInteger(body.storeNumber) || body.storeNumber < 1)) || typeof body.name !== "string" || body.name.trim().length < 1 || body.name.trim().length > 100 || typeof body.address !== "string" || body.address.trim().length < 1 || body.address.trim().length > 500) {
    response.status(400).json({ message: "Enter a valid store name, ID, and address." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const store: InventoryStore = {
      storeId: body.storeId.trim(),
      ...(typeof body.storeNumber === "number" ? { storeNumber: body.storeNumber } : {}),
      name: body.name.trim(),
      address: body.address.trim(),
      createdAt: new Date(),
    };
    await context.database.collection<InventoryStore>("stores").insertOne(store);
    response.status(201).json(store);
  } catch (error) {
    const duplicateMessage = duplicateStoreMessage(error);
    if (duplicateMessage) {
      response.status(409).json({ message: duplicateMessage });
      return;
    }
    handleDatabaseError(response);
  }
};

export const updateStore: RequestHandler = async (request, response) => {
  const body = request.body as Record<string, unknown>;
  if (!body || typeof body !== "object" || (body.storeNumber !== undefined && body.storeNumber !== null && (typeof body.storeNumber !== "number" || !Number.isSafeInteger(body.storeNumber) || body.storeNumber < 1)) || typeof body.name !== "string" || body.name.trim().length < 1 || body.name.trim().length > 100 || typeof body.address !== "string" || body.address.trim().length < 1 || body.address.trim().length > 500) {
    response.status(400).json({ message: "Enter a valid store number, name, and address." });
    return;
  }
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const result = await context.database.collection<InventoryStore>("stores").updateOne(
      { storeId: request.params.storeId },
      {
        $set: {
          ...(typeof body.storeNumber === "number" ? { storeNumber: body.storeNumber } : {}),
          name: body.name.trim(),
          address: body.address.trim(),
        },
        ...(body.storeNumber === null ? { $unset: { storeNumber: "" } } : {}),
      },
    );
    if (!result.matchedCount) {
      response.status(404).json({ message: "Store or warehouse not found." });
      return;
    }
    response.status(200).json({ message: "Store or warehouse updated." });
  } catch (error) {
    const duplicateMessage = duplicateStoreMessage(error);
    if (duplicateMessage) {
      response.status(409).json({ message: duplicateMessage });
      return;
    }
    handleDatabaseError(response);
  }
};

export const deleteStore: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response);
    if (!context) return;
    const database = context.database;
    const stores = database.collection<InventoryStore>("stores");
    const sales = database.collection<InventorySale>("sales");
    const store = await stores.findOne({ storeId: request.params.storeId });
    if (!store) {
      response.status(404).json({ message: "Store or warehouse not found." });
      return;
    }
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        await database.collection<InventoryTransfer>("stockTransfers").deleteMany({
          $or: [{ fromStoreId: store.storeId }, { toStoreId: store.storeId }],
        }, { session });
        await database.collection<InventoryClosingStock>("closingStocks").deleteMany({ storeId: store.storeId }, { session });
        await database.collection<InventoryPurchase>("purchases").deleteMany({ storeId: store.storeId }, { session });
        const affectedImportIds = await sales.distinct("saleImportId", { storeId: store.storeId }, { session });
        await sales.deleteMany({ storeId: store.storeId }, { session });
        for (const saleImportId of affectedImportIds) {
          const [remaining] = await sales.aggregate<{ rowCount: number; totalQuantity: number; totalNetSales: number }>([
            { $match: { saleImportId } },
            { $group: {
              _id: null,
              rowCount: { $sum: 1 },
              totalQuantity: { $sum: { $ifNull: ["$netQuantity", "$quantity"] } },
              totalNetSales: { $sum: "$netSales" },
            } },
          ], { session }).toArray();
          if (!remaining) {
            await database.collection<SalesImportBatch>("salesImports").deleteOne({ saleImportId }, { session });
          } else {
            await database.collection<SalesImportBatch>("salesImports").updateOne({ saleImportId }, {
              $set: { rowCount: remaining.rowCount, totalQuantity: remaining.totalQuantity, totalNetSales: remaining.totalNetSales },
            }, { session });
          }
        }
        await database.collection("users").updateMany({ storeId: store.storeId }, { $unset: { storeId: "" } }, { session });
        await stores.deleteOne({ _id: store._id }, { session });
      });
    } finally {
      await session.endSession();
    }
    response.status(200).json({ message: "Store or warehouse deleted." });
  } catch {
    handleDatabaseError(response);
  }
};

export const createOption: RequestHandler = async (request, response) => {
  const { kind, value } = request.body ?? {};
  if (!(["category", "variation", "unit", "vendor"] as unknown[]).includes(kind) || typeof value !== "string" || value.trim().length < 1 || value.trim().length > 40) {
    response.status(400).json({ message: "Enter a valid option name." });
    return;
  }
  try {
    const context = await authorize(request, response, kind === "vendor" ? ["admin", "store_admin", "store"] : ["admin"]);
    if (!context) return;
    const option: InventoryOption = {
      kind: kind as OptionKind,
      value: value.trim(),
      normalizedValue: value.trim().toLocaleLowerCase(),
      createdAt: new Date(),
    };
    await context.database.collection<InventoryOption>("inventoryOptions").insertOne(option);
    response.status(201).json({ kind: option.kind, value: option.value });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === 11000) {
      response.status(409).json({ message: "That option already exists." });
      return;
    }
    handleDatabaseError(response);
  }
};
