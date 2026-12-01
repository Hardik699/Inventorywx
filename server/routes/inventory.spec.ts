import { describe, expect, it } from "vitest";
import { aggregateVariationRows, appliedClosingStockFilter, calculateDailyVariation, calculateStoreStock, dateKeyInTimeZone, findDuplicateSales, insufficientStockItems, isAppliedClosingStock, parseSalesDateWindow, parseSingleWorkbookDateRange, requiresLowStockConfirmation, salesDuplicateKey, transferIncludedInClosing, transferSummaryMatch } from "./inventory";

describe("location stock transfers", () => {
  it("treats confirmed and legacy closing stock records as applied to live stock", () => {
    expect(isAppliedClosingStock("confirmed")).toBe(true);
    expect(isAppliedClosingStock()).toBe(true);
    expect(isAppliedClosingStock("pending")).toBe(false);
    expect(isAppliedClosingStock("rejected")).toBe(false);
  });

  it("uses only confirmed closings or legacy records as stock baselines", () => {
    expect(appliedClosingStockFilter("store-a")).toEqual({
      storeId: "store-a",
      $or: [{ status: "confirmed" }, { status: { $exists: false } }],
    });
  });

  it("parses the uploaded workbook's one-day date range", () => {
    expect(parseSingleWorkbookDateRange("26 Aug 2026 - 26 Aug 2026")).toBe("2026-08-26");
    expect(parseSingleWorkbookDateRange("26 Aug 2026 - 27 Aug 2026")).toBeNull();
    expect(parseSingleWorkbookDateRange("31 Feb 2026 - 31 Feb 2026")).toBeNull();
  });

  it("creates local date windows for imports and report filtering", () => {
    const range = parseSalesDateWindow("2026-08-26", "2026-08-26", "Asia/Kolkata");
    expect(range?.start.toISOString()).toBe("2026-08-25T18:30:00.000Z");
    expect(range?.end.toISOString()).toBe("2026-08-26T18:30:00.000Z");
    const multiDayRange = parseSalesDateWindow("2026-08-26", "2026-08-28", "Asia/Kolkata");
    expect(multiDayRange?.end.toISOString()).toBe("2026-08-28T18:30:00.000Z");
    expect(parseSalesDateWindow("2026-08-27", "2026-08-26", "Asia/Kolkata")).toBeNull();
    expect(dateKeyInTimeZone(new Date("2026-08-25T18:30:00.000Z"), "Asia/Kolkata")).toBe("2026-08-26");
  });

  it("blocks only duplicate store, product, and calendar-day combinations", () => {
    const existingKeys = new Set([salesDuplicateKey("store-a", "product-a", "2026-08-26")]);
    const candidates = [
      { storeId: "store-a", productId: "product-a", saleDateKey: "2026-08-26", rowNumber: 1 },
      { storeId: "store-a", productId: "product-b", saleDateKey: "2026-08-26", rowNumber: 2 },
      { storeId: "store-a", productId: "product-a", saleDateKey: "2026-08-27", rowNumber: 3 },
      { storeId: "store-b", productId: "product-a", saleDateKey: "2026-08-26", rowNumber: 4 },
    ];
    expect(findDuplicateSales(candidates, existingKeys).map((row) => row.rowNumber)).toEqual([1]);
  });

  it("calculates shortage or excess against the expected daily closing", () => {
    expect(calculateDailyVariation(1000, 0, 96, 0, 900)).toEqual({ expectedClosing: 904, variation: -4 });
    expect(calculateDailyVariation(1000, 20, 96, 10, 920)).toEqual({ expectedClosing: 914, variation: 6 });
    expect(calculateDailyVariation(1000, 20, 96, 10, null)).toEqual({ expectedClosing: 914, variation: null });
  });

  it("aggregates multiple daily movements against the final date closing", () => {
    const row = (openingQuantity: number, receivedQuantity: number, soldQuantity: number, sentQuantity: number, countedClosingQuantity: number | null) => ({
      productId: "product-1",
      name: "Kaju Katli",
      variationName: "500 Gms",
      unit: "Qty",
      weightGrams: 500,
      openingQuantity,
      receivedQuantity,
      soldQuantity,
      sentQuantity,
      expectedClosingQuantity: 0,
      countedClosingQuantity,
      variation: null,
      expectedClosingWeightKg: 0,
      countedClosingWeightKg: null,
      variationWeightKg: null,
    });
    const [aggregated] = aggregateVariationRows([
      { rows: [row(505, 0, 31, 0, null)] },
      { rows: [row(474, 20, 4, 10, 450)] },
    ]);

    expect(aggregated).toMatchObject({
      openingQuantity: 505,
      receivedQuantity: 20,
      soldQuantity: 35,
      sentQuantity: 10,
      expectedClosingQuantity: 480,
      countedClosingQuantity: 450,
      variation: -30,
      expectedClosingWeightKg: 240,
      countedClosingWeightKg: 225,
      variationWeightKg: -15,
    });
  });

  it("scopes inbound and outbound transfer summaries to the assigned store and selected range", () => {
    const start = new Date("2025-03-01T00:00:00.000Z");
    const end = new Date("2025-04-01T00:00:00.000Z");

    expect(transferSummaryMatch("store-a", "inbound", start, end)).toEqual({
      toStoreId: "store-a",
      transferDate: { $gte: start, $lt: end },
    });
    expect(transferSummaryMatch("store-a", "outbound", start, end)).toEqual({
      fromStoreId: "store-a",
      transferDate: { $gte: start, $lt: end },
    });
  });

  const item = (productId: string, totalQuantity: number) => ({ productId, totalQuantity });

  it("applies inbound and outbound movements to the location closing balance", () => {
    const stock = calculateStoreStock("store-a", [item("product-1", 10)], [
      { fromStoreId: "store-a", toStoreId: "store-b", items: [item("product-1", 4)] },
      { fromStoreId: "store-c", toStoreId: "store-a", items: [item("product-1", 2)] },
    ]);

    expect(stock.get("product-1")).toBe(8);
  });

  it("adds confirmed purchases to the warehouse balance", () => {
    const stock = calculateStoreStock("store-a", [item("product-1", 10)], [], [], [
      { items: [item("product-1", 24), item("product-2", 6)] },
    ]);

    expect(stock.get("product-1")).toBe(34);
    expect(stock.get("product-2")).toBe(6);
  });

  it("detects insufficient stock and requires confirmation only before proceeding", () => {
    const stock = new Map([["product-1", 8]]);

    expect(insufficientStockItems([item("product-1", 9)], stock)).toEqual([item("product-1", 9)]);
    expect(requiresLowStockConfirmation([item("product-1", 9)], stock, false)).toBe(true);
    expect(requiresLowStockConfirmation([item("product-1", 9)], stock, true)).toBe(false);
    expect(requiresLowStockConfirmation([item("product-1", 8)], stock, false)).toBe(false);
  });

  it("subtracts imported net quantity from the selected store stock", () => {
    const sales = [
      { storeId: "store-a", productId: "product-1", netQuantity: 32, saleDate: new Date() },
      { storeId: "store-a", productId: "product-1", quantity: 5, saleDate: new Date() },
    ];

    expect(calculateStoreStock("store-a", [item("product-1", 100)], [], sales).get("product-1")).toBe(63);
    expect(calculateStoreStock("store-b", [item("product-1", 50)], [], sales).get("product-1")).toBe(50);
  });

  it("recalculates stock after imported sales rows are removed", () => {
    const closingItems = [item("product-1", 100)];
    const importedSales = [{ storeId: "store-a", productId: "product-1", netQuantity: 32, saleDate: new Date() }];

    expect(calculateStoreStock("store-a", closingItems, [], importedSales).get("product-1")).toBe(68);
    expect(calculateStoreStock("store-a", closingItems, [], []).get("product-1")).toBe(100);
  });

  it("prevents changing transfers already included in a confirmed closing", () => {
    const transferDate = new Date("2025-03-10T10:00:00.000Z");

    expect(transferIncludedInClosing(transferDate, new Date("2025-03-10T11:00:00.000Z"))).toBe(true);
    expect(transferIncludedInClosing(transferDate, new Date("2025-03-09T11:00:00.000Z"))).toBe(false);
    expect(transferIncludedInClosing(transferDate)).toBe(false);
  });

  it("adds later inbound stock to an existing negative balance", () => {
    const transfers = [
      { fromStoreId: "store-a", toStoreId: "store-b", items: [item("product-1", 30)] },
      { fromStoreId: "store-b", toStoreId: "store-a", items: [item("product-1", 100)] },
    ];

    expect(calculateStoreStock("store-a", [item("product-1", 0)], transfers).get("product-1")).toBe(70);
    expect(calculateStoreStock("store-b", [], transfers).get("product-1")).toBe(-70);
  });
});
