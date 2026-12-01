import { randomBytes } from "node:crypto";
import type { RequestHandler } from "express";
import ExcelJS from "exceljs";
import type { Db } from "mongodb";
import { styleExcelBody, styleExcelHeader, styleExcelTable, styleExcelTitle } from "../../shared/excelStyle";
import { authorize } from "./inventory";

const websiteOrderRoles: ("admin" | "co")[] = ["admin", "co"];

type CellValue = string | number | boolean | null;

type WebsiteOrderImport = {
  importId: string;
  fileName: string;
  orderDate: string;
  headers: string[];
  rowCount: number;
  importedBy: string;
  createdAt: Date;
};

type WebsiteOrderRow = {
  importId: string;
  rowNumber: number;
  values: CellValue[];
};

const maxWebsiteOrderBytes = 10 * 1024 * 1024;
const maxWebsiteOrderRows = 20000;
const maxErrors = 100;
const orderDatePattern = /^\d{4}-\d{2}-\d{2}$/;
const addressHeaderPattern = /address|location|store|city|area|warehouse/i;
const qtyHeaderPattern = /^(.*)\|\s*qn?ty\s*$/i;
const deliveryTypePattern = /^delivery\s*type$/i;
const grandTotalPattern = /^grand\s*total$/i;
const productTotalPattern = /^(.*)\|\s*total\s*$/i;
const deliveryDatePattern = /^delivery\s*date$/i;
const bookingDatePattern = /^booking\s*date$/i;
const areaPattern = /^area$/i;
const zonePattern = /^zone$/i;
const addressFilterPattern = /address/i;
const manualDispatchDatePattern = /^manual\s*dispatch\s*date$/i;
const optionColumnPatterns: Record<string, RegExp> = {
  "delivery-type": deliveryTypePattern,
  "delivery-date": deliveryDatePattern,
  area: areaPattern,
  zone: zonePattern,
  address: addressFilterPattern,
  "manual-dispatch-date": manualDispatchDatePattern,
};
const isoDateTimePattern = /^\d{4}-\d{2}-\d{2}T/;
const packWeightPattern = /(\d+(?:\.\d+)?)\s*(kgs?|kilos?|grams?|gms?|g)\b/i;

let websiteOrderIndexes: Promise<unknown> | undefined;

function ensureIndexes(database: Db) {
  websiteOrderIndexes ??= Promise.all([
    database.collection<WebsiteOrderImport>("websiteOrderImports").createIndex({ importId: 1 }, { unique: true }),
    database.collection<WebsiteOrderRow>("websiteOrderRows").createIndex({ importId: 1, rowNumber: 1 }, { unique: true }),
  ]);
  return websiteOrderIndexes;
}

function cellValue(value: ExcelJS.CellValue): CellValue {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value.trim() === "" ? null : value.trim();
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "object") {
    if ("result" in value && value.result !== undefined) return cellValue(value.result as ExcelJS.CellValue);
    if ("richText" in value && Array.isArray(value.richText)) return cellValue(value.richText.map((part) => part.text).join(""));
    if ("text" in value && typeof value.text === "string") return cellValue(value.text);
    if ("error" in value) return String(value.error);
  }
  return String(value);
}

type CachedWebsiteOrderBatch = Pick<WebsiteOrderImport, "importId" | "headers" | "orderDate"> & {
  rows: Pick<WebsiteOrderRow, "values">[];
};

let websiteOrderRevision = 0;
let cachedWebsiteOrderBatches: { revision: number; promise: Promise<CachedWebsiteOrderBatch[]> } | null = null;

function invalidateWebsiteOrderCache() {
  websiteOrderRevision += 1;
  cachedWebsiteOrderBatches = null;
}

async function loadWebsiteOrderBatches(database: Db): Promise<CachedWebsiteOrderBatch[]> {
  if (cachedWebsiteOrderBatches?.revision === websiteOrderRevision) return cachedWebsiteOrderBatches.promise;
  const revision = websiteOrderRevision;
  const promise = (async () => {
    const batches = await database.collection<WebsiteOrderImport>("websiteOrderImports")
      .find({}, { projection: { _id: 0, importId: 1, headers: 1, orderDate: 1 } })
      .toArray();
    return Promise.all(batches.map(async (batch) => ({
      ...batch,
      rows: await database.collection<WebsiteOrderRow>("websiteOrderRows")
        .find({ importId: batch.importId }, { projection: { _id: 0, values: 1 } })
        .toArray(),
    })));
  })();
  cachedWebsiteOrderBatches = { revision, promise };
  promise.catch(() => {
    if (cachedWebsiteOrderBatches?.promise === promise) cachedWebsiteOrderBatches = null;
  });
  return promise;
}

export const importWebsiteOrders: RequestHandler = async (request, response) => {
  const orderDate = typeof request.query.orderDate === "string" ? request.query.orderDate : "";
  const fileNameValue = typeof request.query.fileName === "string" ? request.query.fileName : "";
  if (!orderDatePattern.test(orderDate) || !Buffer.isBuffer(request.body) || request.body.length === 0 || request.body.length > maxWebsiteOrderBytes) {
    response.status(400).json({ message: "Choose an order date and an Excel file under 10 MB." });
    return;
  }
  try {
    const context = await authorize(request, response, websiteOrderRoles);
    if (!context) return;
    await ensureIndexes(context.database);

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(Buffer.from(request.body) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    } catch {
      response.status(400).json({ message: "The uploaded file is not a readable .xlsx workbook." });
      return;
    }
    const worksheet = workbook.worksheets[0];
    if (!worksheet || worksheet.rowCount < 3) {
      response.status(400).json({ message: "The workbook must contain two header rows and at least one data row." });
      return;
    }
    if (worksheet.rowCount - 2 > maxWebsiteOrderRows) {
      response.status(413).json({ message: `The workbook exceeds the ${maxWebsiteOrderRows.toLocaleString()}-row import limit.` });
      return;
    }

    const productRow = worksheet.getRow(1);
    const subHeaderRow = worksheet.getRow(2);
    const headers: string[] = [];
    const headerErrors: string[] = [];
    const seenHeaders = new Set<string>();
    const headerColumns: number[] = [];
    for (let column = 1; column <= worksheet.columnCount; column += 1) {
      const product = cellValue(productRow.getCell(column).value);
      const subHeader = cellValue(subHeaderRow.getCell(column).value);
      if (product === null && subHeader === null) continue;
      const header = product !== null && subHeader !== null ? `${product} | ${subHeader}` : String(product ?? subHeader);
      const key = header.toLowerCase();
      if (seenHeaders.has(key)) {
        headerErrors.push(`Column ${column}: header "${header}" is duplicated.`);
        continue;
      }
      seenHeaders.add(key);
      headers.push(header);
      headerColumns.push(column);
    }
    if (!headers.length) headerErrors.push("The header row is empty.");
    if (headerErrors.length) {
      response.status(422).json({ message: "Fix the header row and upload the file again.", errors: headerErrors });
      return;
    }

    const rows: WebsiteOrderRow[] = [];
    const rowErrors: string[] = [];
    for (let rowNumber = 3; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      const values = headerColumns.map((column) => cellValue(row.getCell(column).value));
      const hasExtraValue = Array.from({ length: worksheet.columnCount }, (_, index) => index + 1)
        .filter((column) => !headerColumns.includes(column))
        .some((column) => cellValue(row.getCell(column).value) !== null);
      if (hasExtraValue) {
        rowErrors.push(`Row ${rowNumber}: has a value in a column with no header.`);
      } else if (values.some((value) => value !== null)) {
        rows.push({ importId: "", rowNumber, values });
      }
      if (rowErrors.length >= maxErrors) break;
    }
    if (rowErrors.length) {
      response.status(422).json({ message: "Fix the workbook rows and upload it again. Nothing was imported.", errors: rowErrors });
      return;
    }
    if (!rows.length) {
      response.status(400).json({ message: "The workbook does not contain any order rows." });
      return;
    }

    const importId = `WOI-${new Date().getUTCFullYear()}-${randomBytes(6).toString("hex").toUpperCase()}`;
    const batch: WebsiteOrderImport = {
      importId,
      fileName: fileNameValue.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 160) || "website-orders.xlsx",
      orderDate,
      headers,
      rowCount: rows.length,
      importedBy: context.user.userId,
      createdAt: new Date(),
    };
    const storedRows = rows.map((row) => ({ ...row, importId }));
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        await context.database.collection<WebsiteOrderImport>("websiteOrderImports").insertOne(batch, { session });
        await context.database.collection<WebsiteOrderRow>("websiteOrderRows").insertMany(storedRows, { session });
      });
    } finally {
      await session.endSession();
    }
    invalidateWebsiteOrderCache();
    response.status(201).json({ ...batch, createdAt: batch.createdAt.toISOString() });
  } catch {
    response.status(503).json({ message: "Inventory is temporarily unavailable. Please try again." });
  }
};

export const listWebsiteOrderImports: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, websiteOrderRoles);
    if (!context) return;
    await ensureIndexes(context.database);
    const batches = await context.database.collection<WebsiteOrderImport>("websiteOrderImports")
      .find({}, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .toArray();
    response.json(batches.map((batch) => ({ ...batch, createdAt: batch.createdAt.toISOString() })));
  } catch {
    response.status(503).json({ message: "Inventory is temporarily unavailable. Please try again." });
  }
};

function packKgPerUnit(product: string): number | null {
  const match = packWeightPattern.exec(product);
  if (!match) return null;
  const amount = Number(match[1]);
  return /^k/i.test(match[2]) ? amount : amount / 1000;
}

function normalizeDate(value: CellValue) {
  if (value === null) return "";
  const text = String(value);
  return isoDateTimePattern.test(text) ? text.slice(0, 10) : text;
}

type LocationSaleFilters = {
  deliveryType: string;
  deliveryDates: string[];
  area: string;
  zone: string;
  manualDispatchDate: string;
  address: string;
};

function queryText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function queryList(value: unknown) {
  const values = Array.isArray(value) ? value : [value];
  return values.map(queryText).filter((item) => item !== "");
}

function locationSaleFilters(request: Parameters<RequestHandler>[0]): LocationSaleFilters {
  return {
    deliveryType: queryText(request.query.deliveryType),
    deliveryDates: queryList(request.query.deliveryDate),
    area: queryText(request.query.area),
    zone: queryText(request.query.zone),
    manualDispatchDate: queryText(request.query.manualDispatchDate),
    address: queryText(request.query.address),
  };
}

type ReportCell = string | number | null;
type ReportColumn = { label: string; product: boolean; kgPerUnit: number | null };
type LocationSaleReport = {
  columns: ReportColumn[];
  rows: ReportCell[][];
  totals: (number | null)[];
  totalKg: (number | null)[];
};

const productKeyPrefix = "product:";
const fieldKeyPrefix = "field:";

function reportCell(value: CellValue): ReportCell {
  if (value === null) return null;
  return typeof value === "number" ? value : normalizeDate(value);
}

const deliveryReportFieldPatterns = [
  /^manual\s*dispatch\s*date$/i,
  /^booking\s*number$/i,
  /^customer\s*name$/i,
  /^booking\s*name$/i,
  /^address$/i,
  /^special\s*requests$/i,
  /^mobile\s*number$/i,
  /^alternate\s*number$/i,
  /^total\s*number\s*of\s*bags?$/i,
  /^admin\s*order\s*notes?$/i,
];

const pickupReportFieldPatterns = [
  /^booking\s*number$/i,
  /^customer\s*name$/i,
  /^booking\s*name$/i,
  /^mobile\s*number$/i,
  /^alternate\s*number$/i,
  /^special\s*requests$/i,
  /^total\s*number\s*of\s*bags?$/i,
  /^admin\s*order\s*notes?$/i,
];

async function buildDeliveryReport(database: Db, filters: LocationSaleFilters, pickupFields = false): Promise<LocationSaleReport> {
  await ensureIndexes(database);
  const { deliveryType, deliveryDates, area, zone, manualDispatchDate, address: addressFilter } = filters;
  const batches = await loadWebsiteOrderBatches(database);
  const keys: string[] = [];
  const deliveryDateKey = `${fieldKeyPrefix}Delivery Date`;
  const reportRows: Map<string, ReportCell>[] = [];
  for (const batch of batches) {
    const addressIndex = batch.headers.findIndex((header) => addressHeaderPattern.test(header));
    const deliveryTypeIndex = batch.headers.findIndex((header) => deliveryTypePattern.test(header));
    const deliveryDateIndex = batch.headers.findIndex((header) => deliveryDatePattern.test(header));
    const areaIndex = batch.headers.findIndex((header) => areaPattern.test(header));
    const zoneIndex = batch.headers.findIndex((header) => zonePattern.test(header));
    const manualDispatchDateIndex = batch.headers.findIndex((header) => manualDispatchDatePattern.test(header));
    const addressFilterIndex = batch.headers.findIndex((header) => addressFilterPattern.test(header.trim()));
    if (addressIndex === -1 || (!pickupFields && !batch.headers.some((header) => qtyHeaderPattern.test(header)))) continue;
    if (deliveryType && deliveryTypeIndex === -1) continue;
    if ((area && areaIndex === -1) || (zone && zoneIndex === -1) || (manualDispatchDate && manualDispatchDateIndex === -1)) continue;
    if (addressFilter && addressFilterIndex === -1) continue;
    const columnIndexes = new Map<string, number>();
    batch.headers.forEach((header, index) => {
      if (deliveryTypePattern.test(header) || deliveryDatePattern.test(header)) {
        if (!pickupFields && deliveryDatePattern.test(header) && !keys.includes(deliveryDateKey)) keys.push(deliveryDateKey);
        return;
      }
      const match = pickupFields ? null : qtyHeaderPattern.exec(header);
      const isAreaOrZone = !pickupFields && !area && (areaPattern.test(header.trim()) || zonePattern.test(header.trim()));
      const fieldPatterns = pickupFields ? pickupReportFieldPatterns : deliveryReportFieldPatterns;
      if (!match && !isAreaOrZone && !fieldPatterns.some((pattern) => pattern.test(header.trim()))) return;
      const key = match ? `${productKeyPrefix}${match[1].trim()}` : `${fieldKeyPrefix}${header.trim()}`;
      if (!columnIndexes.has(key)) columnIndexes.set(key, index);
      if (!keys.includes(key)) keys.push(key);
      if (!pickupFields && manualDispatchDatePattern.test(header.trim()) && !keys.includes(deliveryDateKey)) keys.push(deliveryDateKey);
    });
    for (const row of batch.rows) {
      const address = row.values[addressIndex];
      if (address === null || /^total/i.test(String(address))) continue;
      if (deliveryType && String(row.values[deliveryTypeIndex] ?? "") !== deliveryType) continue;
      const rowDeliveryDate = deliveryDateIndex === -1 ? batch.orderDate : normalizeDate(row.values[deliveryDateIndex]);
      if (deliveryDates.length > 0 && !deliveryDates.includes(rowDeliveryDate)) continue;
      if (area && normalizeDate(row.values[areaIndex]).trim() !== area) continue;
      if (zone && normalizeDate(row.values[zoneIndex]).trim() !== zone) continue;
      if (manualDispatchDate && normalizeDate(row.values[manualDispatchDateIndex]).trim() !== manualDispatchDate) continue;
      if (addressFilter && normalizeDate(row.values[addressFilterIndex]).trim() !== addressFilter) continue;
      const cells = new Map<string, ReportCell>();
      for (const [key, index] of columnIndexes) cells.set(key, reportCell(row.values[index]));
      cells.set(deliveryDateKey, rowDeliveryDate);
      reportRows.push(cells);
    }
  }
  const columns: ReportColumn[] = keys.map((key) => {
    if (key.startsWith(productKeyPrefix)) {
      const label = key.slice(productKeyPrefix.length);
      return { label, product: true, kgPerUnit: packKgPerUnit(label) };
    }
    return { label: key.slice(fieldKeyPrefix.length), product: false, kgPerUnit: null };
  });
  const rows = reportRows.map((cells) => keys.map((key) => cells.get(key) ?? null));
  return finishReport(columns, rows);
}

function finishReport(columns: ReportColumn[], rows: ReportCell[][]): LocationSaleReport {
  const totals = columns.map((column, index) => {
    if (!column.product) return null;
    return rows.reduce((sum, row) => {
      const value = row[index];
      return typeof value === "number" ? sum + value : sum;
    }, 0);
  });
  const totalKg = columns.map((column, index) => {
    const total = totals[index];
    return total === null || column.kgPerUnit === null ? null : total * column.kgPerUnit;
  });
  return { columns, rows, totals, totalKg };
}

async function buildLocationPickupReport(database: Db, filters: LocationSaleFilters): Promise<LocationSaleReport> {
  await ensureIndexes(database);
  const { deliveryType, deliveryDates, address: addressFilter } = filters;
  const batches = await loadWebsiteOrderBatches(database);
  const productNames: string[] = [];
  const addressQuantities = new Map<string, Map<string, number>>();
  for (const batch of batches) {
    const addressIndex = batch.headers.findIndex((header) => addressHeaderPattern.test(header));
    const deliveryTypeIndex = batch.headers.findIndex((header) => deliveryTypePattern.test(header));
    const deliveryDateIndex = batch.headers.findIndex((header) => deliveryDatePattern.test(header));
    const qtyColumns = batch.headers.flatMap((header, index) => {
      const match = qtyHeaderPattern.exec(header);
      return match ? [{ index, product: match[1].trim() }] : [];
    });
    if (addressIndex === -1 || qtyColumns.length === 0) continue;
    if (deliveryType && deliveryTypeIndex === -1) continue;
    const addressFilterIndex = batch.headers.findIndex((header) => addressFilterPattern.test(header.trim()));
    if (addressFilter && addressFilterIndex === -1) continue;
    for (const column of qtyColumns) {
      if (!productNames.includes(column.product)) productNames.push(column.product);
    }
    for (const row of batch.rows) {
      const address = row.values[addressIndex];
      if (address === null || /^total/i.test(String(address))) continue;
      if (deliveryType && String(row.values[deliveryTypeIndex] ?? "") !== deliveryType) continue;
      const rowDeliveryDate = deliveryDateIndex === -1 ? batch.orderDate : normalizeDate(row.values[deliveryDateIndex]);
      if (deliveryDates.length > 0 && !deliveryDates.includes(rowDeliveryDate)) continue;
      if (addressFilter && normalizeDate(row.values[addressFilterIndex]).trim() !== addressFilter) continue;
      const key = String(address);
      const quantities = addressQuantities.get(key) ?? new Map<string, number>();
      for (const column of qtyColumns) {
        const value = Number(row.values[column.index]);
        if (Number.isFinite(value)) quantities.set(column.product, (quantities.get(column.product) ?? 0) + value);
      }
      addressQuantities.set(key, quantities);
    }
  }
  const columns: ReportColumn[] = [
    { label: "Address", product: false, kgPerUnit: null },
    ...productNames.map((label) => ({ label, product: true, kgPerUnit: packKgPerUnit(label) })),
    { label: "Total", product: true, kgPerUnit: null },
  ];
  const rows: ReportCell[][] = Array.from(addressQuantities, ([address, quantities]) => {
    const values = productNames.map((name) => quantities.get(name) ?? 0);
    return [address, ...values, values.reduce((sum, value) => sum + value, 0)];
  }).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return finishReport(columns, rows);
}

type ExportFormat = "delivery" | "pickup" | "location" | "location2";

function exportFormat(request: Parameters<RequestHandler>[0]): ExportFormat {
  const value = queryText(request.query.format);
  return value === "pickup" || value === "location" || value === "location2" ? value : "delivery";
}

export const listWebsiteLocationSaleReport: RequestHandler = async (request, response) => {
  const filters = locationSaleFilters(request);
  try {
    const context = await authorize(request, response, websiteOrderRoles);
    if (!context) return;
    response.json(await buildDeliveryReport(context.database, filters));
  } catch {
    response.status(503).json({ message: "Inventory is temporarily unavailable. Please try again." });
  }
};

export const exportWebsiteLocationSaleReport: RequestHandler = async (request, response) => {
  const filters = locationSaleFilters(request);
  try {
    const context = await authorize(request, response, websiteOrderRoles);
    if (!context) return;
    const format = exportFormat(request);
    const report = format === "location" || format === "location2"
      ? await buildLocationPickupReport(context.database, filters)
      : await buildDeliveryReport(context.database, filters, format === "pickup");
    const workbook = new ExcelJS.Workbook();
    const titles: Record<ExportFormat, string> = { delivery: "Delivery", pickup: "Pickup", location: "Location Pickup", location2: "Location Pickup 2" };
    const title = titles[format];
    const sheet = workbook.addWorksheet(title);
    if (format === "pickup") {
      const labels = report.columns.map((column) => column.label);
      const headerRow = sheet.addRow(labels);
      for (const row of report.rows) sheet.addRow(row);
      styleExcelTable(sheet, headerRow, labels);
      for (let column = 1; column <= report.columns.length; column += 1) sheet.getColumn(column).width = 22;
    } else if (format === "location2") {
      const addresses = report.rows.map((row) => String(row[0]));
      const productIndexes = report.columns.slice(1, -1).map((_, index) => index + 1);
      const columnCount = addresses.length + 3;
      const headerRow = sheet.addRow(["Item Name", ...addresses, "Total", "Total in kg"]);
      const subHeaderRow = sheet.addRow(["", ...addresses.map(() => "qty"), "qty", ""]);
      for (const index of productIndexes) {
        sheet.addRow([report.columns[index].label, ...report.rows.map((row) => row[index]), report.totals[index], report.totalKg[index] ?? "-"]);
      }
      styleExcelHeader(headerRow, columnCount);
      styleExcelHeader(subHeaderRow, columnCount);
      styleExcelBody(sheet, subHeaderRow.number + 1, sheet.rowCount, (column) => (column === columnCount ? "#,##0.000" : column > 1 ? "#,##0" : undefined), columnCount);
      sheet.getColumn(1).width = 30;
      for (let column = 2; column <= addresses.length + 3; column += 1) sheet.getColumn(column).width = 22;
    } else {
      styleExcelTitle(sheet.addRow([title]), report.columns.length);
      const appliedFilters = [
        ["Delivery Type", filters.deliveryType],
        ["Delivery Date", filters.deliveryDates.join(", ")],
        ["Area", filters.area],
        ["Zone", filters.zone],
        ["Manual Dispatch Date", filters.manualDispatchDate],
        ["Address", filters.address],
      ].filter(([, value]) => value !== "");
      for (const [label, value] of appliedFilters) sheet.addRow([`${label}: ${value}`]);
      if (appliedFilters.length > 0) sheet.addRow([]);
      const productRow = sheet.addRow(report.columns.map((column) => (column.product ? column.label : null)));
      const labelRow = sheet.addRow(report.columns.map((column) => (column.product ? "qty" : column.label)));
      const bodyFirstRow = sheet.rowCount + 1;
      for (const row of report.rows) sheet.addRow(row);
      const totalRow = sheet.addRow(report.columns.map((column, index) => (index === 0 ? "Total" : column.product ? report.totals[index] : null)));
      const totalKgRow = sheet.addRow(report.columns.map((column, index) => {
        if (index === 0) return "Total in kg";
        if (!column.product) return null;
        return report.totalKg[index] ?? "-";
      }));
      const columnCount = report.columns.length;
      styleExcelHeader(productRow, columnCount);
      styleExcelHeader(labelRow, columnCount);
      styleExcelBody(sheet, bodyFirstRow, totalRow.number - 1, (column) => (column > 1 ? "#,##0" : undefined), columnCount);
      for (const row of [totalRow, totalKgRow]) {
        row.font = { bold: true, color: { argb: "FF0F172A" } };
        row.eachCell((cell, column) => { if (column > 1) cell.numFmt = row === totalKgRow ? "#,##0.000" : "#,##0"; });
      }
      sheet.getColumn(1).width = 24;
      for (let column = 2; column <= report.columns.length; column += 1) sheet.getColumn(column).width = 22;
    }
    const buffer = await workbook.xlsx.writeBuffer();
    response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    response.setHeader("Content-Disposition", `attachment; filename="${title.toLowerCase().replace(/\s+/g, "-")}-report.xlsx"`);
    response.send(Buffer.from(buffer));
  } catch {
    response.status(503).json({ message: "Inventory is temporarily unavailable. Please try again." });
  }
};

export const listWebsiteColumnValues: RequestHandler = async (request, response) => {
  const column = String(request.params.column);
  const pattern = Object.prototype.hasOwnProperty.call(optionColumnPatterns, column) ? optionColumnPatterns[column] : undefined;
  if (!pattern) {
    response.status(404).json({ message: "Unknown website order column." });
    return;
  }
  try {
    const context = await authorize(request, response, websiteOrderRoles);
    if (!context) return;
    await ensureIndexes(context.database);
    const batches = await loadWebsiteOrderBatches(context.database);
    const values = new Set<string>();
    const area = typeof request.query.area === "string" ? request.query.area.trim().toLowerCase() : "";
    const filterByArea = area !== "" && (column === "zone" || column === "manual-dispatch-date");
    const deliveryType = column === "address" ? queryText(request.query.deliveryType) : "";
    for (const batch of batches) {
      const index = batch.headers.findIndex((header) => pattern.test(header));
      if (index === -1) {
        if (column === "delivery-date") values.add(batch.orderDate);
        continue;
      }
      const areaIndex = filterByArea ? batch.headers.findIndex((header) => areaPattern.test(header)) : -1;
      if (filterByArea && areaIndex === -1) continue;
      const deliveryTypeIndex = deliveryType ? batch.headers.findIndex((header) => deliveryTypePattern.test(header)) : -1;
      if (deliveryType && deliveryTypeIndex === -1) continue;
      for (const row of batch.rows) {
        if (filterByArea && String(row.values[areaIndex] ?? "").trim().toLowerCase() !== area) continue;
        if (deliveryType && String(row.values[deliveryTypeIndex] ?? "") !== deliveryType) continue;
        const value = row.values[index];
        if (value === null) continue;
        values.add(isoDateTimePattern.test(String(value)) ? String(value).slice(0, 10) : String(value));
      }
    }
    response.json(Array.from(values).sort((a, b) => a.localeCompare(b)));
  } catch {
    response.status(503).json({ message: "Inventory is temporarily unavailable. Please try again." });
  }
};

type DashboardBucket = { label: string; rows: number; quantity: number; weightKg: number; saleValue: number };

function addDashboardBucket(buckets: Map<string, DashboardBucket>, label: string, quantity: number, weightKg: number, saleValue: number, rows = 0) {
  const bucket = buckets.get(label) ?? { label, rows: 0, quantity: 0, weightKg: 0, saleValue: 0 };
  bucket.rows += rows;
  bucket.quantity += quantity;
  bucket.weightKg += weightKg;
  bucket.saleValue += saleValue;
  buckets.set(label, bucket);
}

function parseSaleValue(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function sortByQuantity(buckets: DashboardBucket[]) {
  return buckets.sort((a, b) => b.quantity - a.quantity || a.label.localeCompare(b.label));
}

export const getWebsiteOrderDashboard: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, websiteOrderRoles);
    if (!context) return;
    await ensureIndexes(context.database);
    const batches = await loadWebsiteOrderBatches(context.database);
    const daily = new Map<string, DashboardBucket>();
    const bookingDaily = new Map<string, DashboardBucket>();
    const warehouses = new Map<string, DashboardBucket>();
    const deliveryTypes = new Map<string, DashboardBucket>();
    const products = new Map<string, DashboardBucket>();
    const fromDate = typeof request.query.from === "string" && orderDatePattern.test(request.query.from) ? request.query.from : "";
    const toDate = typeof request.query.to === "string" && orderDatePattern.test(request.query.to) ? request.query.to : "";
    const warehouseFilter = new Set(queryList(request.query.warehouse));
    const orderType = queryText(request.query.orderType).toLowerCase();
    const warehouseNames = new Set<string>();
    let saleValueAvailable = false;
    for (const batch of batches) {
      const addressIndex = batch.headers.findIndex((header) => addressHeaderPattern.test(header));
      const deliveryTypeIndex = batch.headers.findIndex((header) => deliveryTypePattern.test(header));
      const deliveryDateIndex = batch.headers.findIndex((header) => deliveryDatePattern.test(header));
      const bookingDateIndex = batch.headers.findIndex((header) => bookingDatePattern.test(header.trim()));
      const grandTotalIndex = batch.headers.findIndex((header) => grandTotalPattern.test(header.trim()));
      if (grandTotalIndex !== -1) saleValueAvailable = true;
      const qtyColumns = batch.headers.flatMap((header, index) => {
        const match = qtyHeaderPattern.exec(header);
        if (!match) return [];
        const product = match[1].trim();
        return [{ index, product, kgPerUnit: packKgPerUnit(product) }];
      });
      const productValueIndexes = new Map<string, number>();
      batch.headers.forEach((header, index) => {
        const match = productTotalPattern.exec(header);
        if (match) productValueIndexes.set(match[1].trim(), index);
      });
      if (addressIndex === -1 || qtyColumns.length === 0) continue;
      for (const row of batch.rows) {
        const address = row.values[addressIndex];
        if (address === null || /^total/i.test(String(address))) continue;
        const warehouse = String(address);
        warehouseNames.add(warehouse);
        const deliveryType = deliveryTypeIndex === -1 ? "" : String(row.values[deliveryTypeIndex] ?? "").trim();
        const deliveryDate = (deliveryDateIndex === -1 ? "" : normalizeDate(row.values[deliveryDateIndex])) || batch.orderDate;
        if ((fromDate && deliveryDate < fromDate) || (toDate && deliveryDate > toDate)) continue;
        if (warehouseFilter.size > 0 && !warehouseFilter.has(warehouse)) continue;
        if (orderType && !deliveryType.toLowerCase().includes(orderType)) continue;
        const bookingDate = (bookingDateIndex === -1 ? "" : normalizeDate(row.values[bookingDateIndex])) || batch.orderDate;
        let rowQuantity = 0;
        let rowWeightKg = 0;
        const saleValue = grandTotalIndex === -1 ? 0 : parseSaleValue(row.values[grandTotalIndex]);
        for (const column of qtyColumns) {
          const value = Number(row.values[column.index]);
          if (!Number.isFinite(value) || value === 0) continue;
          const weightKg = column.kgPerUnit === null ? 0 : value * column.kgPerUnit;
          rowQuantity += value;
          rowWeightKg += weightKg;
          const productValueIndex = productValueIndexes.get(column.product);
          const productSaleValue = productValueIndex === undefined ? 0 : parseSaleValue(row.values[productValueIndex]);
          addDashboardBucket(products, column.product, value, weightKg, productSaleValue);
        }
        addDashboardBucket(daily, deliveryDate, rowQuantity, rowWeightKg, saleValue, 1);
        addDashboardBucket(bookingDaily, bookingDate, rowQuantity, rowWeightKg, saleValue, 1);
        addDashboardBucket(warehouses, warehouse, rowQuantity, rowWeightKg, saleValue, 1);
        addDashboardBucket(deliveryTypes, deliveryType || "Not set", rowQuantity, rowWeightKg, saleValue, 1);
      }
    }
    const warehouseRows = sortByQuantity([...warehouses.values()]);
    const totals = warehouseRows.reduce(
      (sum, bucket) => ({
        rows: sum.rows + bucket.rows,
        quantity: sum.quantity + bucket.quantity,
        weightKg: sum.weightKg + bucket.weightKg,
        saleValue: sum.saleValue + bucket.saleValue,
      }),
      { rows: 0, quantity: 0, weightKg: 0, saleValue: 0 },
    );
    response.json({
      importCount: batches.length,
      saleValueAvailable,
      warehouseOptions: [...warehouseNames].sort((a, b) => a.localeCompare(b)),
      totals: { ...totals, warehouses: warehouses.size, products: products.size },
      daily: [...daily.values()].sort((a, b) => a.label.localeCompare(b.label)),
      bookingDaily: [...bookingDaily.values()].sort((a, b) => a.label.localeCompare(b.label)),
      warehouses: warehouseRows,
      deliveryTypes: sortByQuantity([...deliveryTypes.values()]),
      products: sortByQuantity([...products.values()]),
    });
  } catch {
    response.status(503).json({ message: "Inventory is temporarily unavailable. Please try again." });
  }
};

export const deleteWebsiteOrderImport: RequestHandler = async (request, response) => {
  const importId = request.params.importId;
  try {
    const context = await authorize(request, response, websiteOrderRoles);
    if (!context) return;
    await ensureIndexes(context.database);
    let deleted = false;
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        const result = await context.database.collection<WebsiteOrderImport>("websiteOrderImports").deleteOne({ importId }, { session });
        deleted = result.deletedCount > 0;
        if (deleted) await context.database.collection<WebsiteOrderRow>("websiteOrderRows").deleteMany({ importId }, { session });
      });
    } finally {
      await session.endSession();
    }
    invalidateWebsiteOrderCache();
    if (!deleted) {
      response.status(404).json({ message: "Website order import not found." });
      return;
    }
    response.json({ message: "Website order import deleted." });
  } catch {
    response.status(503).json({ message: "Inventory is temporarily unavailable. Please try again." });
  }
};

export const deleteAllWebsiteOrderImports: RequestHandler = async (request, response) => {
  try {
    const context = await authorize(request, response, websiteOrderRoles);
    if (!context) return;
    await ensureIndexes(context.database);
    const session = context.client.startSession();
    try {
      await session.withTransaction(async () => {
        await context.database.collection<WebsiteOrderImport>("websiteOrderImports").deleteMany({}, { session });
        await context.database.collection<WebsiteOrderRow>("websiteOrderRows").deleteMany({}, { session });
      });
    } finally {
      await session.endSession();
    }
    invalidateWebsiteOrderCache();
    response.json({ message: "All website order imports deleted." });
  } catch {
    response.status(503).json({ message: "Inventory is temporarily unavailable. Please try again." });
  }
};
